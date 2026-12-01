-- Newer Supabase projects no longer give the API roles access to new tables and functions
-- automatically. Grant exactly what the app needs; row level security still decides which
-- rows each user can see or change. Safe to run more than once.

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

grant execute on function
  public.is_group_member(uuid),
  public.shares_group_with(uuid),
  public.create_group(text),
  public.join_group(text),
  public.regenerate_invite_code(uuid),
  public.register_push_token(text, text),
  public.ensure_bar(uuid, jsonb),
  public.create_meetup(uuid, text, jsonb, timestamptz[]),
  public.update_meetup(uuid, jsonb, timestamptz, text),
  public.confirm_option(uuid, uuid)
to authenticated;

grant execute on function
  public.claim_due_reminders(),
  public.ensure_reminder_schedule(text)
to service_role;

-- Accounts created before the schema existed have no profile row. The app calls this when it
-- finds none, and it creates the missing profile from the sign up data.
create or replace function public.ensure_profile()
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.profiles;
begin
  if auth.uid() is null then
    raise exception 'Nicht angemeldet';
  end if;
  select * into p from public.profiles where id = auth.uid();
  if p.id is null then
    insert into public.profiles (id, display_name)
    select u.id,
           left(coalesce(nullif(trim(u.raw_user_meta_data ->> 'display_name'), ''), split_part(u.email, '@', 1), 'Gast'), 40)
      from auth.users u
     where u.id = auth.uid()
    on conflict (id) do nothing;
    select * into p from public.profiles where id = auth.uid();
  end if;
  return p;
end;
$$;

revoke execute on function public.ensure_profile() from public, anon;
grant execute on function public.ensure_profile() to authenticated;

-- Repair existing accounts right away.
insert into public.profiles (id, display_name)
select u.id,
       left(coalesce(nullif(trim(u.raw_user_meta_data ->> 'display_name'), ''), split_part(u.email, '@', 1), 'Gast'), 40)
  from auth.users u
 where not exists (select 1 from public.profiles p where p.id = u.id)
on conflict (id) do nothing;
