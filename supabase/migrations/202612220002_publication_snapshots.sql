-- Run AFTER 202612220001_initial.sql. Read docs/publication-migration.md first.
-- One transaction: preserve all articles/workspaces and backfill existing publications.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.workspaces, public.articles, public.categories in share row exclusive mode;

alter table public.articles add column revision bigint not null default 1 check (revision > 0);
alter table public.articles add column published_revision bigint;
alter table public.articles add constraint articles_workspace_id_id_unique unique(workspace_id,id);
alter table public.articles drop constraint no_private_media_in_publication;

create table public.article_publications (
  article_id uuid primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null, slug text not null, summary text not null,
  category text, content text not null check(content !~* 'cms-private'),
  author text not null, published_at timestamptz not null, updated_at timestamptz not null,
  revision bigint not null,
  unique(workspace_id,slug),
  foreign key(workspace_id,article_id) references public.articles(workspace_id,id) on delete cascade
);
create table public.article_public_slugs (
  workspace_id uuid not null, slug text not null, article_id uuid not null,
  primary key(workspace_id,slug),
  foreign key(workspace_id,article_id) references public.articles(workspace_id,id) on delete cascade
);
create index article_public_slugs_article on public.article_public_slugs(article_id);
create index article_publications_list on public.article_publications(workspace_id,published_at desc,article_id);
alter table public.article_publications enable row level security;
alter table public.article_public_slugs enable row level security;
revoke all on public.article_publications,public.article_public_slugs from public,anon,authenticated;
grant select on public.article_publications,public.article_public_slugs to authenticated;
create policy publication_member_read on public.article_publications for select to authenticated using(cms_private.is_member(workspace_id));
create policy public_slugs_member_read on public.article_public_slugs for select to authenticated using(cms_private.is_member(workspace_id));

insert into public.article_publications(article_id,workspace_id,title,slug,summary,category,content,author,published_at,updated_at,revision)
select a.id,a.workspace_id,a.title,a.slug,a.summary,c.name,a.content,a.author,coalesce(a.published_at,a.updated_at),a.updated_at,a.revision
from public.articles a left join public.categories c on c.id=a.category_id and c.workspace_id=a.workspace_id
where a.status='published';
insert into public.article_public_slugs(workspace_id,slug,article_id)
select workspace_id,slug,article_id from public.article_publications;

-- The old trigger coupled draft writes to publication. All browser mutations now
-- go through checked RPCs; legacy direct writes fail safely instead of going live.
drop trigger stamp_article on public.articles;
update public.articles set published_revision=revision where status='published';
revoke insert,update,delete on public.articles from anon,authenticated;

create function public.save_article_draft(p_workspace_id uuid,p_article_id uuid,p_expected_revision bigint,p_fields jsonb,p_publish boolean default false)
returns setof public.articles language plpgsql security definer set search_path='' as $$
declare a public.articles; category_name text;
begin
  if not cms_private.is_member(p_workspace_id) then raise exception 'Workspace access denied' using errcode='42501'; end if;
  -- Serialize mutations within this workspace, including slug reservations.
  perform 1 from public.workspaces where id=p_workspace_id for update;
  if p_article_id is null then
    if p_expected_revision is not null then raise exception 'New articles must not specify a revision'; end if;
    insert into public.articles(workspace_id,title,slug,summary,category_id,content,author,status)
    values(p_workspace_id,p_fields->>'title',p_fields->>'slug',coalesce(p_fields->>'summary',''),nullif(p_fields->>'category_id','')::uuid,coalesce(p_fields->>'content',''),p_fields->>'author','draft') returning * into a;
  else
    select * into a from public.articles where id=p_article_id and workspace_id=p_workspace_id for update;
    if not found then raise exception 'Article not found or access denied' using errcode='42501'; end if;
    if p_expected_revision is null or a.revision<>p_expected_revision then
      raise exception 'STALE_EDIT: This article changed. Copy your edits, then reopen the latest version.' using errcode='40001';
    end if;
    update public.articles set title=p_fields->>'title',slug=p_fields->>'slug',summary=coalesce(p_fields->>'summary',''),
      category_id=nullif(p_fields->>'category_id','')::uuid,content=coalesce(p_fields->>'content',''),author=p_fields->>'author',
      updated_at=clock_timestamp(),revision=revision+1
      where id=a.id returning * into a;
  end if;
  if exists(select 1 from public.article_public_slugs s where s.workspace_id=p_workspace_id and s.slug=a.slug and s.article_id<>a.id) then
    raise exception 'This slug is reserved by another article publication' using errcode='23505';
  end if;
  if p_publish then
    select name into category_name from public.categories where workspace_id=p_workspace_id and id=a.category_id;
    update public.articles set status='published',published_at=coalesce(published_at,clock_timestamp()),published_revision=revision where id=a.id returning * into a;
    insert into public.article_publications(article_id,workspace_id,title,slug,summary,category,content,author,published_at,updated_at,revision)
    values(a.id,a.workspace_id,a.title,a.slug,a.summary,category_name,a.content,a.author,a.published_at,a.updated_at,a.revision)
    on conflict(article_id) do update set title=excluded.title,slug=excluded.slug,summary=excluded.summary,category=excluded.category,
      content=excluded.content,author=excluded.author,published_at=excluded.published_at,updated_at=excluded.updated_at,revision=excluded.revision;
    insert into public.article_public_slugs(workspace_id,slug,article_id) values(a.workspace_id,a.slug,a.id) on conflict do nothing;
  end if;
  return next a;
end $$;

create function public.unpublish_article(p_workspace_id uuid,p_article_id uuid,p_expected_revision bigint)
returns setof public.articles language plpgsql security definer set search_path='' as $$
declare a public.articles;
begin
  if not cms_private.is_member(p_workspace_id) then raise exception 'Workspace access denied' using errcode='42501'; end if;
  perform 1 from public.workspaces where id=p_workspace_id for update;
  select * into a from public.articles where workspace_id=p_workspace_id and id=p_article_id for update;
  if not found then raise exception 'Article not found or access denied' using errcode='42501'; end if;
  if p_expected_revision is null or a.revision<>p_expected_revision then raise exception 'STALE_EDIT: Reopen the latest article before unpublishing.' using errcode='40001'; end if;
  delete from public.article_publications where article_id=a.id;
  update public.articles set status='draft',published_at=null,published_revision=null,revision=revision+1,updated_at=clock_timestamp() where id=a.id returning * into a;
  return next a;
end $$;

create function public.delete_article(p_workspace_id uuid,p_article_id uuid,p_expected_revision bigint)
returns void language plpgsql security definer set search_path='' as $$
declare a public.articles;
begin
  if not cms_private.is_member(p_workspace_id) then raise exception 'Workspace access denied' using errcode='42501'; end if;
  perform 1 from public.workspaces where id=p_workspace_id for update;
  select * into a from public.articles where workspace_id=p_workspace_id and id=p_article_id for update;
  if not found then raise exception 'Article not found or access denied' using errcode='42501'; end if;
  if p_expected_revision is null or a.revision<>p_expected_revision then raise exception 'STALE_EDIT: Refresh the article list before deleting.' using errcode='40001'; end if;
  delete from public.articles where id=a.id;
end $$;
revoke all on function public.save_article_draft(uuid,uuid,bigint,jsonb,boolean),public.unpublish_article(uuid,uuid,bigint),public.delete_article(uuid,uuid,bigint) from public,anon;
grant execute on function public.save_article_draft(uuid,uuid,bigint,jsonb,boolean),public.unpublish_article(uuid,uuid,bigint),public.delete_article(uuid,uuid,bigint) to authenticated;

-- Same endpoint names, arguments, columns and article IDs as the initial API.
create or replace function public.list_published_articles(workspace_slug text,page_size integer default 20,page_offset integer default 0)
returns table(id uuid,title text,slug text,summary text,category text,author text,published_at timestamptz,updated_at timestamptz)
language sql stable security definer set search_path='' as $$
  select p.article_id,p.title,p.slug,p.summary,p.category,p.author,p.published_at,p.updated_at
  from public.article_publications p join public.workspaces w on w.id=p.workspace_id where w.slug=workspace_slug
  order by p.published_at desc,p.article_id
  limit least(greatest(coalesce(page_size,20),1),100) offset greatest(coalesce(page_offset,0),0);
$$;
create or replace function public.get_published_article(workspace_slug text,article_slug text)
returns table(id uuid,title text,slug text,summary text,category text,content text,author text,published_at timestamptz,updated_at timestamptz)
language sql stable security definer set search_path='' as $$
  select p.article_id,p.title,p.slug,p.summary,p.category,p.content,p.author,p.published_at,p.updated_at
  from public.article_publications p join public.workspaces w on w.id=p.workspace_id
  join public.article_public_slugs s on s.workspace_id=p.workspace_id and s.article_id=p.article_id
  where w.slug=workspace_slug and s.slug=article_slug;
$$;

-- Public assets are immutable through CMS credentials: replacing/removing a draft
-- image must not mutate an image used by an existing publication. Upload new paths.
drop policy cms_media_delete on storage.objects;
create policy cms_media_delete on storage.objects for delete to authenticated
  using(bucket_id='cms-private' and cms_private.can_access_object(name));

-- Backfill consistency gate: any failure rolls back the ENTIRE upgrade.
do $$ begin
  if (select count(*) from public.articles where status='published')<>(select count(*) from public.article_publications) then
    raise exception 'Publication backfill verification failed';
  end if;
end $$;
notify pgrst,'reload schema';
commit;
