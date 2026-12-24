-- Run in the Supabase SQL Editor AFTER creating a user in Authentication > Users.
-- Replace the email and workspace details. No password or secret key belongs here.
do $$
declare owner_id uuid; company_id uuid;
begin
  select id into owner_id from auth.users where email='replace-with-your-email@example.com';
  if owner_id is null then raise exception 'Create this Auth user first'; end if;
  insert into public.workspaces(name,slug) values ('Your company','your-company') returning id into company_id;
  insert into public.workspace_members(workspace_id,user_id,role) values (company_id,owner_id,'admin');
end $$;

-- To add an Editor: create their Auth user first, then run this with real values.
-- insert into public.workspace_members(workspace_id,user_id,role)
-- select w.id,u.id,'editor' from public.workspaces w cross join auth.users u
-- where w.slug='your-company' and u.email='editor@example.com';
