-- DISPOSABLE PROJECT ONLY. Run after creating the two confirmed Auth users below.
begin;
do $$
declare a uuid; b uuid;
begin
  select id into a from auth.users where email='cms-isolation-a@example.com';
  select id into b from auth.users where email='cms-isolation-b@example.com';
  if a is null or b is null then raise exception 'Create both confirmed test Auth users first'; end if;
  if exists(select 1 from public.workspace_members where user_id in (a,b)) then
    raise exception 'Test users already have memberships. Do not reuse company accounts.';
  end if;
  insert into public.workspaces(id,name,slug) values
    ('a1100000-0000-4000-8000-000000000001','DISPOSABLE isolation A','cms-isolation-a'),
    ('b2200000-0000-4000-8000-000000000002','DISPOSABLE isolation B','cms-isolation-b');
  insert into public.workspace_members(workspace_id,user_id,role) values
    ('a1100000-0000-4000-8000-000000000001',a,'editor'),
    ('b2200000-0000-4000-8000-000000000002',b,'editor');
end $$;
commit;
