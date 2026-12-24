-- Apply after both 20261222 migrations. Existing content and delivery APIs are unchanged.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
lock table public.articles in share row exclusive mode;

create table public.article_revisions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  article_id uuid not null,
  revision bigint not null,
  snapshot jsonb not null,
  saved_at timestamptz not null default clock_timestamp(),
  saved_by uuid references auth.users(id) on delete set null,
  action text not null check (action in ('draft', 'publish', 'unpublish')),
  unique(article_id, revision),
  foreign key(workspace_id,article_id) references public.articles(workspace_id,id) on delete cascade
);
create index article_revisions_workspace on public.article_revisions(workspace_id,article_id,revision desc);
alter table public.article_revisions enable row level security;
revoke all on public.article_revisions from public,anon,authenticated;
grant select on public.article_revisions to authenticated;
create policy revisions_member_read on public.article_revisions for select to authenticated
  using(cms_private.is_member(workspace_id));

create function cms_private.capture_article_revision() returns trigger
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
      'content',new.content,'category_id',new.category_id,'author',new.author),auth.uid(),operation)
  on conflict(article_id,revision) do update set snapshot=excluded.snapshot,action=excluded.action;
  return new;
end $$;
revoke all on function cms_private.capture_article_revision() from public,anon,authenticated;
create trigger capture_article_revision after insert or update on public.articles
  for each row execute function cms_private.capture_article_revision();

insert into public.article_revisions(workspace_id,article_id,revision,snapshot,saved_at,action)
select workspace_id,id,revision,
  jsonb_build_object('title',title,'slug',slug,'summary',summary,'content',content,'category_id',category_id,'author',author),
  updated_at,case when revision=published_revision then 'publish' else 'draft' end
from public.articles;

create function public.restore_article_revision(p_workspace_id uuid,p_article_id uuid,p_revision bigint,p_expected_revision bigint)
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
  return query select * from public.save_article_draft(p_workspace_id,p_article_id,p_expected_revision,fields,false);
end $$;
revoke all on function public.restore_article_revision(uuid,uuid,bigint,bigint) from public,anon;
grant execute on function public.restore_article_revision(uuid,uuid,bigint,bigint) to authenticated;
notify pgrst,'reload schema';
commit;
