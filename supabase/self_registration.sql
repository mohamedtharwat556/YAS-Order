-- Self registration with admin approval
begin;

alter table public.profiles add column if not exists status text not null default 'approved';
alter table public.profiles drop constraint if exists profiles_status_chk;
alter table public.profiles add constraint profiles_status_chk check (status in ('pending','approved','rejected'));
update public.profiles set status = case when active then 'approved' else 'rejected' end where status = 'approved' and not active;

-- a pending or rejected profile can never be active; an active profile is always approved
alter table public.profiles drop constraint if exists profiles_active_status_chk;
alter table public.profiles add constraint profiles_active_status_chk check (active = (status = 'approved'));

-- nobody becomes admin from a client request unless they are already an active admin
create or replace function public.profiles_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare claims text := coalesce(current_setting('request.jwt.claims', true), '');
begin
  if claims <> '' and new.role = 'admin' and (tg_op = 'INSERT' or old.role is distinct from 'admin')
     and public.app_role() is distinct from 'admin' then
    raise exception 'forbidden: admin can only be created by an admin';
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before insert or update on public.profiles for each row execute function public.profiles_guard();

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.app_role() = 'admin' or (public.app_role() = 'sales' and active));
revoke insert, update, delete on public.profiles from anon, authenticated;

-- public signup: sales or driver only, always pending, no access until approved
create or replace function public.register_staff(p_name text, p_phone text, p_password text, p_role text) returns void
language plpgsql security definer set search_path = public, auth, extensions as $$
declare uid uuid := gen_random_uuid(); ph text := btrim(coalesce(p_phone,'')); em text;
begin
  if p_role not in ('sales','driver') then raise exception 'bad role'; end if;
  if char_length(btrim(coalesce(p_name,''))) < 2 or char_length(p_name) > 80 then raise exception 'bad name'; end if;
  if ph !~ '^01[0-9]{9}$' then raise exception 'bad phone'; end if;
  if length(coalesce(p_password,'')) < 8 or length(p_password) > 72 then raise exception 'password too short'; end if;
  if (select count(*) from public.profiles where status = 'pending') >= 40 then raise exception 'too many pending'; end if;
  em := ph || '@yas.local';
  if exists (select 1 from auth.users where email = em) then raise exception 'email exists'; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current,
    phone_change, phone_change_token, reauthentication_token)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em, extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', '', '', '', '', '');
  insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid::text, uid, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', now(), now(), now());
  insert into public.profiles (id, full_name, phone, role, active, status) values (uid, btrim(p_name), ph, p_role, false, 'pending');
end $$;

-- create_staff (admin only) keeps working and creates approved accounts
create or replace function public.create_staff(p_email text, p_password text, p_name text, p_phone text, p_role text) returns uuid
language plpgsql security definer set search_path = public, auth, extensions as $$
declare uid uuid := gen_random_uuid(); em text := lower(btrim(p_email));
begin
  if public.app_role() is distinct from 'admin' then raise exception 'forbidden'; end if;
  if p_role not in ('admin','sales','driver') then raise exception 'bad role'; end if;
  if length(coalesce(p_password,'')) < 8 then raise exception 'password too short'; end if;
  if em !~ '^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$' then raise exception 'bad email'; end if;
  if exists (select 1 from auth.users where email = em) then raise exception 'email exists'; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current,
    phone_change, phone_change_token, reauthentication_token)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em, extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', '', '', '', '', '');
  insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid::text, uid, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', now(), now(), now());
  insert into public.profiles (id, full_name, phone, role, active, status) values (uid, btrim(p_name), nullif(btrim(coalesce(p_phone,'')),''), p_role, true, 'approved');
  return uid;
end $$;

create or replace function public.update_staff(p_id uuid, p_name text, p_phone text, p_role text, p_active boolean) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if public.app_role() is distinct from 'admin' then raise exception 'forbidden'; end if;
  if p_role not in ('admin','sales','driver') then raise exception 'bad role'; end if;
  if p_id = auth.uid() and (p_active is false or p_role <> 'admin') then raise exception 'cannot demote or disable yourself'; end if;
  update public.profiles set full_name = btrim(p_name), phone = nullif(btrim(coalesce(p_phone,'')),''), role = p_role,
    active = p_active, status = case when p_active then 'approved' else 'rejected' end where id = p_id;
  update auth.users set banned_until = case when p_active then null else 'infinity'::timestamptz end where id = p_id;
end $$;

create or replace function public.approve_staff(p_id uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if public.app_role() is distinct from 'admin' then raise exception 'forbidden'; end if;
  update public.profiles set active = true, status = 'approved' where id = p_id;
  update auth.users set banned_until = null where id = p_id;
end $$;

create or replace function public.reject_staff(p_id uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if public.app_role() is distinct from 'admin' then raise exception 'forbidden'; end if;
  if p_id = auth.uid() then raise exception 'cannot demote or disable yourself'; end if;
  update public.profiles set active = false, status = 'rejected' where id = p_id;
  update auth.users set banned_until = 'infinity'::timestamptz where id = p_id;
end $$;

create or replace function public.delete_staff(p_id uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if public.app_role() is distinct from 'admin' then raise exception 'forbidden'; end if;
  if p_id = auth.uid() then raise exception 'cannot demote or disable yourself'; end if;
  delete from auth.users where id = p_id;
end $$;

drop function if exists public.list_staff();
create function public.list_staff() returns table (id uuid, email text, full_name text, phone text, role text, active boolean, last_sign_in_at timestamptz, status text, created_at timestamptz)
language sql stable security definer set search_path = public, auth as $$
  select p.id, u.email::text, p.full_name, p.phone, p.role, p.active, u.last_sign_in_at, p.status, p.created_at
  from public.profiles p join auth.users u on u.id = p.id where public.app_role() = 'admin' order by (p.status = 'pending') desc, p.created_at
$$;

revoke execute on function public.approve_staff(uuid), public.reject_staff(uuid), public.delete_staff(uuid), public.list_staff(), public.update_staff(uuid,text,text,text,boolean), public.create_staff(text,text,text,text,text) from public, anon;
grant execute on function public.approve_staff(uuid), public.reject_staff(uuid), public.delete_staff(uuid), public.list_staff(), public.update_staff(uuid,text,text,text,boolean), public.create_staff(text,text,text,text,text) to authenticated;
revoke execute on function public.register_staff(text,text,text,text) from public;
grant execute on function public.register_staff(text,text,text,text) to anon, authenticated;

create or replace function public.set_staff_password(p_id uuid, p_password text) returns void
language plpgsql security definer set search_path = public, auth, extensions as $$
begin
  if public.app_role() is distinct from 'admin' then raise exception 'forbidden'; end if;
  if length(coalesce(p_password,'')) < 8 then raise exception 'password too short'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now() where id = p_id;
end $$;

commit;
