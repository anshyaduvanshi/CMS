-- Apply once to a fresh Supabase project. Provision users/workspaces separately.
create schema if not exists cms_private;
revoke all on schema cms_private from public;
grant usage on schema cms_private to authenticated;

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 100),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  created_at timestamptz not null default now()
);
create table public.workspace_members (
  workspace_id uuid not null references public.workspaces on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null check (role in ('admin','editor')),
  primary key (workspace_id,user_id)
);
create index workspace_members_user on public.workspace_members(user_id);
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  unique (workspace_id,name), unique (workspace_id,id)
);
create table public.articles (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces on delete cascade,
  title text not null check (length(trim(title)) between 1 and 200),
  slug text not null check (length(slug) <= 160 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  summary text not null default '' check (length(summary) <= 500),
  category_id uuid,
  content text not null default '' check (length(content) <= 1000000),
  author text not null check (length(trim(author)) between 1 and 120),
  status text not null default 'draft' check (status in ('draft','published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  unique (workspace_id,slug),
  foreign key (workspace_id,category_id) references public.categories(workspace_id,id) on delete restrict,
  constraint no_private_media_in_publication check (status <> 'published' or content !~* 'cms-private')
);
create index articles_workspace_status on public.articles(workspace_id,status,updated_at desc);

create function cms_private.is_member(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.workspace_members where workspace_id=target and user_id=(select auth.uid()));
$$;
create function cms_private.is_admin(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.workspace_members where workspace_id=target and user_id=(select auth.uid()) and role='admin');
$$;
revoke all on function cms_private.is_member(uuid), cms_private.is_admin(uuid) from public;
grant execute on function cms_private.is_member(uuid), cms_private.is_admin(uuid) to authenticated;

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.categories enable row level security;
alter table public.articles enable row level security;
revoke all on public.workspaces, public.workspace_members, public.categories, public.articles from anon, authenticated;
grant select on public.workspaces, public.workspace_members to authenticated;
grant update(name) on public.workspaces to authenticated;
grant select,insert,update,delete on public.categories, public.articles to authenticated;
create policy workspace_read on public.workspaces for select to authenticated using (cms_private.is_member(id));
create policy workspace_admin_update on public.workspaces for update to authenticated using (cms_private.is_admin(id)) with check (cms_private.is_admin(id));
create policy members_read on public.workspace_members for select to authenticated using (cms_private.is_member(workspace_id));
-- Membership creation and role changes are an operator-only SQL task in v1.
create policy categories_read on public.categories for select to authenticated using (cms_private.is_member(workspace_id));
create policy categories_insert on public.categories for insert to authenticated with check (cms_private.is_member(workspace_id));
create policy categories_update on public.categories for update to authenticated using (cms_private.is_member(workspace_id)) with check (cms_private.is_member(workspace_id));
create policy categories_delete on public.categories for delete to authenticated using (cms_private.is_member(workspace_id));
create policy articles_read on public.articles for select to authenticated using (cms_private.is_member(workspace_id));
create policy articles_insert on public.articles for insert to authenticated with check (cms_private.is_member(workspace_id));
create policy articles_update on public.articles for update to authenticated using (cms_private.is_member(workspace_id)) with check (cms_private.is_member(workspace_id));
create policy articles_delete on public.articles for delete to authenticated using (cms_private.is_member(workspace_id));

create function cms_private.stamp_article() returns trigger language plpgsql set search_path = '' as $$
begin
  if TG_OP='UPDATE' and new.workspace_id <> old.workspace_id then raise exception 'Moving content between workspaces is not supported'; end if;
  new.updated_at := now();
  if new.status='draft' then new.published_at := null;
  elsif TG_OP='INSERT' then new.published_at := now();
  elsif old.status='draft' then new.published_at := now();
  else new.published_at := old.published_at;
  end if;
  return new;
end $$;
revoke all on function cms_private.stamp_article() from public;
create trigger stamp_article before insert or update on public.articles for each row execute function cms_private.stamp_article();

-- These deliberately narrow functions are the entire anonymous delivery surface.
-- SECURITY DEFINER bypasses table RLS; explicit workspace + published filters are mandatory.
create function public.list_published_articles(workspace_slug text, page_size integer default 20, page_offset integer default 0)
returns table (id uuid,title text,slug text,summary text,category text,author text,published_at timestamptz,updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.id,a.title,a.slug,a.summary,c.name,a.author,a.published_at,a.updated_at
  from public.articles a join public.workspaces w on w.id=a.workspace_id
  left join public.categories c on c.id=a.category_id and c.workspace_id=a.workspace_id
  where w.slug=workspace_slug and a.status='published'
  order by a.published_at desc,a.id
  limit least(greatest(coalesce(page_size,20),1),100) offset greatest(coalesce(page_offset,0),0);
$$;
create function public.get_published_article(workspace_slug text, article_slug text)
returns table (id uuid,title text,slug text,summary text,category text,content text,author text,published_at timestamptz,updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.id,a.title,a.slug,a.summary,c.name,a.content,a.author,a.published_at,a.updated_at
  from public.articles a join public.workspaces w on w.id=a.workspace_id
  left join public.categories c on c.id=a.category_id and c.workspace_id=a.workspace_id
  where w.slug=workspace_slug and a.slug=article_slug and a.status='published';
$$;
revoke all on function public.list_published_articles(text,integer,integer), public.get_published_article(text,text) from public;
grant execute on function public.list_published_articles(text,integer,integer), public.get_published_article(text,text) to anon,authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types) values
  ('cms-public','cms-public',true,5242880,array['image/jpeg','image/png','image/webp','image/gif']),
  ('cms-private','cms-private',false,5242880,array['image/jpeg','image/png','image/webp','image/gif']);
-- Prefix every object path with a workspace UUID. Compare text to avoid malformed-UUID errors.
create function cms_private.can_access_object(object_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.workspace_members m where m.user_id=(select auth.uid()) and m.workspace_id::text=split_part(object_name,'/',1));
$$;
revoke all on function cms_private.can_access_object(text) from public;
grant execute on function cms_private.can_access_object(text) to authenticated;
-- Supabase enables RLS on storage.objects. Never disable it.
create policy cms_media_select on storage.objects for select to authenticated
  using (bucket_id in ('cms-public','cms-private') and cms_private.can_access_object(name));
create policy cms_media_insert on storage.objects for insert to authenticated
  with check (bucket_id in ('cms-public','cms-private') and cms_private.can_access_object(name));
create policy cms_media_delete on storage.objects for delete to authenticated
  using (bucket_id in ('cms-public','cms-private') and cms_private.can_access_object(name));
-- No update policy: uploads use unique paths and cannot overwrite another asset.
