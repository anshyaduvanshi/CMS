-- Requires 202612220001_initial.sql, 202612220002_publication_snapshots.sql,
-- and 202612240001_revision_history.sql. See docs/template-migration.md.
-- Apply only with the project owner's approval; this file is not auto-applied.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $$ begin
  if to_regclass('public.article_revisions') is null then
    raise exception 'Apply the publication and revision-history migrations before article templates';
  end if;
end $$;

create table public.article_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 200),
  description text not null default '' check (length(description) <= 500),
  content text not null default '' check (length(content) <= 1000000),
  revision bigint not null default 1 check (revision > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index article_templates_workspace on public.article_templates(workspace_id,name,id);
alter table public.article_templates enable row level security;
revoke all on public.article_templates from public,anon,authenticated;
grant select,delete on public.article_templates to authenticated;
grant insert(workspace_id,name,description,content) on public.article_templates to authenticated;
grant update(name,description,content) on public.article_templates to authenticated;
create policy templates_read on public.article_templates for select to authenticated
  using(cms_private.is_member(workspace_id));
create policy templates_insert on public.article_templates for insert to authenticated
  with check(cms_private.is_member(workspace_id));
create policy templates_update on public.article_templates for update to authenticated
  using(cms_private.is_member(workspace_id)) with check(cms_private.is_member(workspace_id));
create policy templates_delete on public.article_templates for delete to authenticated
  using(cms_private.is_member(workspace_id));

create function cms_private.stamp_template() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.workspace_id<>old.workspace_id or new.id<>old.id then
    raise exception 'Moving templates between workspaces or changing their identity is not supported';
  end if;
  new.created_at:=old.created_at;
  new.updated_at:=clock_timestamp();
  new.revision:=old.revision+1;
  return new;
end $$;
revoke all on function cms_private.stamp_template() from public,anon,authenticated;
create trigger stamp_template before update on public.article_templates
  for each row execute function cms_private.stamp_template();

-- Articles contain their own copied HTML. No foreign key, publication function,
-- existing article, revision, workspace or media policy is changed here.
notify pgrst,'reload schema';
commit;
