-- Prerequisites: all four earlier migrations, in order. See docs/knowledge-base.md.
-- Additive upgrade. Does not publish websites or apply any DNS changes.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create table public.kb_websites (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  draft jsonb not null default '{}'::jsonb,
  published jsonb,
  revision bigint not null default 0,
  published_revision bigint,
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  check(jsonb_typeof(draft)='object' and octet_length(draft::text)<=65536)
);
alter table public.kb_websites enable row level security;
revoke all on public.kb_websites from public,anon,authenticated;
grant select on public.kb_websites to authenticated;
create policy kb_admin_read on public.kb_websites for select to authenticated using(cms_private.is_admin(workspace_id));

create function public.kb_save_website(p_workspace_id uuid,p_revision bigint,p_config jsonb,p_action text default 'draft')
returns public.kb_websites language plpgsql security definer set search_path='' as $$
declare site public.kb_websites;
begin
  if not cms_private.is_admin(p_workspace_id) then raise exception 'Administrator access required' using errcode='42501'; end if;
  if p_action not in ('draft','publish','unpublish') or p_action is null then raise exception 'Invalid action'; end if;
  perform 1 from public.workspaces where id=p_workspace_id for update;
  insert into public.kb_websites(workspace_id) values(p_workspace_id) on conflict do nothing;
  select * into site from public.kb_websites where workspace_id=p_workspace_id for update;
  if p_revision is null or p_revision<>site.revision then raise exception 'STALE_EDIT: Website changed. Reload before saving.' using errcode='40001'; end if;
  if p_action<>'unpublish' then
    if p_config is null or jsonb_typeof(p_config)<>'object' or octet_length(p_config::text)>65536
      or coalesce(length(trim(p_config->>'name')),0) not between 1 and 100
      or jsonb_typeof(p_config->'sections') is distinct from 'array' then raise exception 'Invalid website configuration'; end if;
    if jsonb_array_length(p_config->'sections')>30 then raise exception 'Use at most 30 homepage sections'; end if;
    update public.kb_websites set draft=p_config,revision=revision+1,updated_at=clock_timestamp() where workspace_id=p_workspace_id returning * into site;
  else
    update public.kb_websites set revision=revision+1,published=null,published_revision=null,published_at=null,updated_at=clock_timestamp()
      where workspace_id=p_workspace_id returning * into site;
  end if;
  if p_action='publish' then
    update public.kb_websites set published=draft,published_revision=revision,published_at=clock_timestamp() where workspace_id=p_workspace_id returning * into site;
  end if;
  return site;
end $$;
revoke all on function public.kb_save_website(uuid,bigint,jsonb,text) from public,anon;
grant execute on function public.kb_save_website(uuid,bigint,jsonb,text) to authenticated;

-- Category paths use frozen publication names. A short stable suffix prevents
-- collisions (including non-Latin category names) without changing old APIs.
create function cms_private.kb_category_slug(label text) returns text language sql immutable set search_path='' as $$
  select case when label is null then 'uncategorized' else
    coalesce(nullif(trim(both '-' from left(regexp_replace(lower(label),'[^a-z0-9]+','-','g'),80)),''),'category') || '-' || left(md5(label),8) end;
$$;
revoke all on function cms_private.kb_category_slug(text) from public,anon,authenticated;

alter table public.articles add column tags text[] not null default '{}'
  check(cardinality(tags)<=20 and octet_length(tags::text)<=2000);
alter table public.article_publications add column tags text[] not null default '{}';
alter table public.article_publications add column search_document tsvector;
create function cms_private.kb_index_publication() returns trigger language plpgsql set search_path='' as $$
begin
  new.search_document:=setweight(to_tsvector('english',coalesce(new.title,'')),'A') ||
    setweight(to_tsvector('english',coalesce(new.category,'') || ' ' || array_to_string(new.tags,' ')),'B') ||
    setweight(to_tsvector('english',coalesce(new.summary,'')),'B') ||
    setweight(to_tsvector('english',regexp_replace(new.content,'<[^>]*>',' ','g')),'C');
  return new;
end $$;
revoke all on function cms_private.kb_index_publication() from public,anon,authenticated;
create trigger kb_index_publication before insert or update on public.article_publications for each row execute function cms_private.kb_index_publication();
update public.article_publications set tags=tags;
create index kb_publication_search on public.article_publications using gin(search_document);

create table public.kb_domains (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  hostname text not null unique check(length(hostname)<=253 and hostname=lower(hostname) and hostname ~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$'),
  status text not null default 'pending' check(status in ('pending','verified')),
  verification_token uuid not null default gen_random_uuid(),
  verified_at timestamptz,
  check((status='verified')=(verified_at is not null))
);
alter table public.kb_domains enable row level security;
revoke all on public.kb_domains from public,anon,authenticated;
grant select on public.kb_domains to authenticated;
create policy kb_domain_admin on public.kb_domains for select to authenticated using(cms_private.is_admin(workspace_id));
create function public.kb_request_domain(p_workspace_id uuid,p_hostname text) returns public.kb_domains
language plpgsql security definer set search_path='' as $$
declare result public.kb_domains;
begin
  if not cms_private.is_admin(p_workspace_id) then raise exception 'Administrator access required' using errcode='42501'; end if;
  perform 1 from public.workspaces where id=p_workspace_id for update;
  if trim(coalesce(p_hostname,''))='' then delete from public.kb_domains where workspace_id=p_workspace_id; return null; end if;
  insert into public.kb_domains(workspace_id,hostname) values(p_workspace_id,lower(trim(p_hostname)))
  on conflict(workspace_id) do update set hostname=excluded.hostname,status='pending',verified_at=null,verification_token=gen_random_uuid() returning * into result;
  return result;
end $$;
revoke all on function public.kb_request_domain(uuid,text) from public,anon;
grant execute on function public.kb_request_domain(uuid,text) to authenticated;
create function public.kb_resolve_domain(p_hostname text) returns text language sql stable security definer set search_path='' as $$
  select w.slug from public.kb_domains d join public.workspaces w on w.id=d.workspace_id
  join public.kb_websites s on s.workspace_id=w.id where d.hostname=lower(p_hostname) and d.status='verified' and s.published is not null;
$$;

-- Aggregates only: no IP, user ID, user agent or cross-site visitor identifiers.
create table public.kb_daily_metrics (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  day date not null default current_date,
  kind text not null check(kind in ('view','helpful','unhelpful','search','empty_search')),
  dimension text not null,
  count integer not null default 1,
  primary key(workspace_id,day,kind,dimension)
);
create table cms_private.kb_event_limits (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  day date not null,
  bucket text not null,
  count integer not null default 0,
  primary key(workspace_id,day,bucket)
);
alter table public.kb_daily_metrics enable row level security;
revoke all on public.kb_daily_metrics from public,anon,authenticated;
grant select on public.kb_daily_metrics to authenticated;
create policy kb_metrics_admin on public.kb_daily_metrics for select to authenticated using(cms_private.is_admin(workspace_id));
create index kb_metrics_ranking on public.kb_daily_metrics(workspace_id,kind,dimension);
revoke all on cms_private.kb_event_limits from public,anon,authenticated;

create function public.kb_get_site(p_slug text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('config',s.published,'slug',w.slug,'categories',coalesce((
   select jsonb_agg(c) from (select cms_private.kb_category_slug(p.category) slug,coalesce(p.category,'Uncategorized') name,count(*) count
   from public.article_publications p where p.workspace_id=w.id group by p.category order by p.category) c),'[]'::jsonb))
 from public.kb_websites s join public.workspaces w on w.id=s.workspace_id where w.slug=p_slug and s.published is not null;
$$;

create function public.kb_list_articles(p_slug text,p_query text default '',p_category text default '',p_sort text default 'recent',p_limit integer default 12,p_offset integer default 0)
returns jsonb language sql stable security definer set search_path='' as $$
 with eligible as (
   select p.*,cms_private.kb_category_slug(p.category) category_slug,
     (select coalesce(sum(m.count),0) from public.kb_daily_metrics m where m.workspace_id=p.workspace_id and m.dimension=p.article_id::text and m.kind=case when p_sort='helpful' then 'helpful' else 'view' end) popularity
   from public.article_publications p join public.workspaces w on w.id=p.workspace_id join public.kb_websites s on s.workspace_id=w.id
   where w.slug=p_slug and s.published is not null
     and (coalesce(p_category,'')='' or cms_private.kb_category_slug(p.category)=p_category)
     and (coalesce(trim(p_query),'')='' or p.search_document @@ websearch_to_tsquery('english',left(p_query,100)))
 ), page as (
   select article_id id,title,slug,summary,category,category_slug,author,published_at,updated_at,tags from eligible
   where p_sort not in ('popular','helpful') or popularity>0
   order by case when trim(coalesce(p_query,''))<>'' then ts_rank(search_document,websearch_to_tsquery('english',left(p_query,100))) else 0 end desc,
     case when p_sort in ('popular','helpful') then popularity else 0 end desc,published_at desc,article_id
   limit least(greatest(coalesce(p_limit,12),1),50) offset least(greatest(coalesce(p_offset,0),0),100000)
 ) select jsonb_build_object('items',coalesce((select jsonb_agg(page) from page),'[]'::jsonb),'total',(select count(*) from eligible where p_sort not in ('popular','helpful') or popularity>0));
$$;

create function public.kb_get_article(p_slug text,p_article_slug text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',p.article_id,'title',p.title,'slug',p.slug,'summary',p.summary,'category',p.category,
   'category_slug',cms_private.kb_category_slug(p.category),'content',p.content,'author',p.author,'published_at',p.published_at,'updated_at',p.updated_at,'tags',p.tags,
   'previous',(select jsonb_build_object('slug',n.slug,'title',n.title) from public.article_publications n where n.workspace_id=p.workspace_id and (n.published_at,n.article_id)>(p.published_at,p.article_id) order by n.published_at,n.article_id limit 1),
   'next',(select jsonb_build_object('slug',n.slug,'title',n.title) from public.article_publications n where n.workspace_id=p.workspace_id and (n.published_at,n.article_id)<(p.published_at,p.article_id) order by n.published_at desc,n.article_id desc limit 1))
 from public.article_publications p join public.workspaces w on w.id=p.workspace_id
 join public.kb_websites s on s.workspace_id=w.id join public.article_public_slugs a on a.workspace_id=w.id and a.article_id=p.article_id
 where w.slug=p_slug and a.slug=p_article_slug and s.published is not null;
$$;

create function public.kb_record_event(p_slug text,p_session uuid,p_kind text,p_article_id uuid default null,p_query text default '') returns boolean
language plpgsql security definer set search_path='' as $$
declare wid uuid; dim text; event_kind text:=p_kind; n integer; receipt text; session_bucket text;
begin
  if p_session is null or p_kind is null or p_kind not in ('view','helpful','unhelpful','search') then return false; end if;
  select w.id into wid from public.workspaces w join public.kb_websites s on s.workspace_id=w.id where w.slug=p_slug and s.published is not null;
  if wid is null then return false; end if;
  if p_kind='search' then
    -- Redact numbers/email-like terms; never store a raw user-entered query.
    dim:=trim(regexp_replace(regexp_replace(lower(left(coalesce(p_query,''),100)),'[^ ]*@[^ ]*','[redacted]','g'),'[0-9]+','#','g'));
    if dim='' then return false; end if;
    if not exists(select 1 from public.article_publications p where p.workspace_id=wid and p.search_document @@ websearch_to_tsquery('english',left(p_query,100))) then event_kind:='empty_search'; end if;
  else
    if not exists(select 1 from public.article_publications where workspace_id=wid and article_id=p_article_id) then return false; end if;
    dim:=p_article_id::text;
  end if;
  -- An unforgeable visitor identity is not assumed. Workspace caps also apply to
  -- clients rotating their session UUID; all counters are serialized atomically.
  insert into cms_private.kb_event_limits values(wid,current_date,'all',0) on conflict do nothing;
  select count into n from cms_private.kb_event_limits where workspace_id=wid and day=current_date and bucket='all' for update;
  if n>=20000 then return false; end if;
  session_bucket:='session:' || md5(p_session::text || current_date::text);
  if coalesce((select count from cms_private.kb_event_limits where workspace_id=wid and day=current_date and bucket=session_bucket),0)>=120 then return false; end if;
  if coalesce((select count from cms_private.kb_event_limits where workspace_id=wid and day=current_date and bucket='minute:' || to_char(clock_timestamp(),'HH24MI')),0)>=300 then return false; end if;
  receipt:='event:' || md5(session_bucket || case when p_kind in ('helpful','unhelpful') then 'vote' else p_kind end || dim);
  if exists(select 1 from cms_private.kb_event_limits where workspace_id=wid and day=current_date and bucket=receipt) then return false; end if;
  if p_kind='search' and (select count(*) from public.kb_daily_metrics where workspace_id=wid and day=current_date and kind in ('search','empty_search'))>=100 then dim:='[other searches]'; end if;
  insert into cms_private.kb_event_limits values(wid,current_date,receipt,1);
  insert into cms_private.kb_event_limits values(wid,current_date,session_bucket,1),(wid,current_date,'minute:' || to_char(clock_timestamp(),'HH24MI'),1)
    on conflict(workspace_id,day,bucket) do update set count=kb_event_limits.count+1;
  update cms_private.kb_event_limits set count=count+1 where workspace_id=wid and day=current_date and bucket='all';
  insert into public.kb_daily_metrics values(wid,current_date,event_kind,dim,1) on conflict(workspace_id,day,kind,dimension) do update set count=kb_daily_metrics.count+1;
  delete from cms_private.kb_event_limits where workspace_id=wid and day<current_date;
  delete from public.kb_daily_metrics where workspace_id=wid and day<current_date-400;
  return true;
end $$;

create function public.kb_analytics(p_workspace_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not cms_private.is_admin(p_workspace_id) then raise exception 'Administrator access required' using errcode='42501'; end if;
 select coalesce(jsonb_agg(r),'[]'::jsonb) into result from (
   select day,kind,dimension,count,p.title from public.kb_daily_metrics m left join public.article_publications p on p.workspace_id=m.workspace_id and p.article_id::text=m.dimension
   where m.workspace_id=p_workspace_id and m.day>=current_date-400 order by day desc,kind,dimension
 ) r;
 return result;
end $$;
revoke all on function public.kb_analytics(uuid) from public,anon;
grant execute on function public.kb_analytics(uuid) to authenticated;
revoke all on function public.kb_resolve_domain(text),public.kb_get_site(text),public.kb_list_articles(text,text,text,text,integer,integer),public.kb_get_article(text,text),public.kb_record_event(text,uuid,text,uuid,text) from public;
grant execute on function public.kb_resolve_domain(text),public.kb_get_site(text),public.kb_list_articles(text,text,text,text,integer,integer),public.kb_get_article(text,text),public.kb_record_event(text,uuid,text,uuid,text) to anon,authenticated;

-- Article function updates are appended below before COMMIT.

create or replace function public.save_article_draft(p_workspace_id uuid,p_article_id uuid,p_expected_revision bigint,p_fields jsonb,p_publish boolean default false)
returns setof public.articles language plpgsql security definer set search_path='' as $$
declare a public.articles; category_name text; article_tags text[];
begin
  if not cms_private.is_member(p_workspace_id) then raise exception 'Workspace access denied' using errcode='42501'; end if;
  -- Serialize mutations within this workspace, including slug reservations.
  perform 1 from public.workspaces where id=p_workspace_id for update;
  if p_fields ? 'tags' and jsonb_typeof(p_fields->'tags')<>'array' then raise exception 'Tags must be an array'; end if;
  if jsonb_array_length(coalesce(p_fields->'tags','[]'::jsonb))>20 or exists(
    select 1 from jsonb_array_elements(coalesce(p_fields->'tags','[]'::jsonb)) tag where jsonb_typeof(tag)<>'string'
  ) then raise exception 'Use at most 20 text tags'; end if;
  select coalesce(array_agg(trim(value)),array[]::text[]) into article_tags from jsonb_array_elements_text(coalesce(p_fields->'tags','[]'::jsonb));
  if exists(select 1 from unnest(article_tags) t where length(t) not between 1 and 60) then raise exception 'Tags must contain 1 to 60 characters'; end if;
  if p_article_id is null then
    if p_expected_revision is not null then raise exception 'New articles must not specify a revision'; end if;
    insert into public.articles(workspace_id,title,slug,summary,category_id,content,author,status,tags)
    values(p_workspace_id,p_fields->>'title',p_fields->>'slug',coalesce(p_fields->>'summary',''),nullif(p_fields->>'category_id','')::uuid,coalesce(p_fields->>'content',''),p_fields->>'author','draft',article_tags) returning * into a;
  else
    select * into a from public.articles where id=p_article_id and workspace_id=p_workspace_id for update;
    if not found then raise exception 'Article not found or access denied' using errcode='42501'; end if;
    if p_expected_revision is null or a.revision<>p_expected_revision then
      raise exception 'STALE_EDIT: This article changed. Copy your edits, then reopen the latest version.' using errcode='40001';
    end if;
    -- Older clients do not submit tags. Preserve them rather than clearing them.
    if not (p_fields ? 'tags') then article_tags:=a.tags; end if;
    update public.articles set title=p_fields->>'title',slug=p_fields->>'slug',summary=coalesce(p_fields->>'summary',''),
      category_id=nullif(p_fields->>'category_id','')::uuid,content=coalesce(p_fields->>'content',''),author=p_fields->>'author',
      tags=article_tags,updated_at=clock_timestamp(),revision=revision+1
      where id=a.id returning * into a;
  end if;
  if exists(select 1 from public.article_public_slugs s where s.workspace_id=p_workspace_id and s.slug=a.slug and s.article_id<>a.id) then
    raise exception 'This slug is reserved by another article publication' using errcode='23505';
  end if;
  if p_publish then
    select name into category_name from public.categories where workspace_id=p_workspace_id and id=a.category_id;
    update public.articles set status='published',published_at=coalesce(published_at,clock_timestamp()),published_revision=revision where id=a.id returning * into a;
    insert into public.article_publications(article_id,workspace_id,title,slug,summary,category,content,author,published_at,updated_at,revision,tags)
    values(a.id,a.workspace_id,a.title,a.slug,a.summary,category_name,a.content,a.author,a.published_at,a.updated_at,a.revision,a.tags)
    on conflict(article_id) do update set title=excluded.title,slug=excluded.slug,summary=excluded.summary,category=excluded.category,
      content=excluded.content,author=excluded.author,published_at=excluded.published_at,updated_at=excluded.updated_at,revision=excluded.revision,tags=excluded.tags;
    insert into public.article_public_slugs(workspace_id,slug,article_id) values(a.workspace_id,a.slug,a.id) on conflict do nothing;
  end if;
  return next a;
end $$;


create or replace function cms_private.capture_article_revision() returns trigger
language plpgsql security definer set search_path='' as $$
declare operation text := 'draft';
begin
  if new.status='published' and new.revision=new.published_revision then operation:='publish';
  elsif TG_OP='UPDATE' then
    if old.status='published' and new.status='draft' then operation:='unpublish'; end if;
  end if;
  insert into public.article_revisions(workspace_id,article_id,revision,snapshot,saved_by,action)
  values(new.workspace_id,new.id,new.revision,
    jsonb_build_object('title',new.title,'slug',new.slug,'summary',new.summary,
      'content',new.content,'category_id',new.category_id,'author',new.author,'tags',to_jsonb(new.tags)),auth.uid(),operation)
  on conflict(article_id,revision) do update set snapshot=excluded.snapshot,action=excluded.action;
  return new;
end $$;

create or replace function public.restore_article_revision(p_workspace_id uuid,p_article_id uuid,p_revision bigint,p_expected_revision bigint)
returns setof public.articles language plpgsql security definer set search_path='' as $$
declare fields jsonb;
begin
  if not cms_private.is_member(p_workspace_id) then raise exception 'Workspace access denied' using errcode='42501'; end if;
  -- Same lock order as the existing save, publish, and delete functions.
  perform 1 from public.workspaces where id=p_workspace_id for update;
  select snapshot into fields from public.article_revisions
    where workspace_id=p_workspace_id and article_id=p_article_id and revision=p_revision;
  if not found then raise exception 'Revision not found or access denied' using errcode='42501'; end if;
  -- A historical category may have been removed since this revision was saved.
  if not exists(select 1 from public.categories where workspace_id=p_workspace_id and id=(fields->>'category_id')::uuid) then
    fields:=jsonb_set(fields,'{category_id}','null'::jsonb);
  end if;
  fields:=jsonb_set(fields,'{tags}',coalesce(fields->'tags','[]'::jsonb));
  return query select * from public.save_article_draft(p_workspace_id,p_article_id,p_expected_revision,fields,false);
end $$;

notify pgrst,'reload schema';
commit;
