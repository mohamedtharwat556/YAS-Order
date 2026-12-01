-- YAS Order: real auth + role based security
begin;

-- 1) profiles (one row per staff member)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(full_name) between 2 and 80),
  phone text check (phone is null or phone ~ '^01[0-9]{9}$'),
  role text not null check (role in ('admin','sales','driver')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create or replace function public.app_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and active
$$;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.app_role() in ('admin','sales'));

-- 2) orders: extra columns
alter table public.orders
  add column if not exists driver_id uuid references public.profiles(id) on delete set null,
  add column if not exists items jsonb not null default '[]'::jsonb,
  add column if not exists failure_reason text,
  add column if not exists feedback_at timestamptz,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists created_by uuid default auth.uid();

create sequence if not exists public.order_seq;
select setval('public.order_seq', greatest(coalesce((select max(nullif(regexp_replace(id,'[^0-9]','','g'),'')::bigint) from public.orders),0),0) + 1, false);

alter table public.orders alter column id set default ('YAS-' || nextval('public.order_seq'));
alter table public.orders alter column driver drop not null;
alter table public.orders alter column receivedat set default now();

alter table public.orders drop constraint if exists orders_status_chk;
alter table public.orders add constraint orders_status_chk check (status in ('تم طلبه','تم الشحن','خرج للتوصيل','تم التوصيل','تعذر التسليم'));
alter table public.orders drop constraint if exists orders_len_chk;
alter table public.orders add constraint orders_len_chk check (
  char_length(customer) <= 120 and char_length(address) <= 500 and char_length(coalesce(notes,'')) <= 1000
  and char_length(coalesce(customernotes,'')) <= 1000 and char_length(coalesce(failure_reason,'')) <= 300
  and quantity between 1 and 1000);
alter table public.orders drop constraint if exists orders_rating_chk;
alter table public.orders add constraint orders_rating_chk check (
  (driver_rating is null or driver_rating between 1 and 5) and (product_rating is null or product_rating between 1 and 5)
  and (service_rating is null or service_rating between 1 and 5));

create or replace function public.orders_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := public.app_role(); allowed text[] := array['status','history','location','deliveryphoto','signature','failure_reason','paymentstatus','updated_at'];
begin
  if tg_op = 'UPDATE' and auth.uid() is not null and r = 'driver' then
    if (to_jsonb(new) - allowed) <> (to_jsonb(old) - allowed) then
      raise exception 'not allowed to change these fields';
    end if;
    if new.status not in ('خرج للتوصيل','تم التوصيل','تعذر التسليم') and new.status <> old.status then
      raise exception 'status not allowed for driver';
    end if;
  end if;
  if new.driver_id is not null and (tg_op = 'INSERT' or new.driver_id is distinct from old.driver_id) then
    select full_name, coalesce(phone, new.driverphone) into new.driver, new.driverphone from public.profiles where id = new.driver_id and role = 'driver';
    if new.driver is null then raise exception 'driver not found'; end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists orders_before_write on public.orders;
create trigger orders_before_write before insert or update on public.orders for each row execute function public.orders_before_write();

-- 3) orders RLS: remove the open policies
drop policy if exists "Public read access" on public.orders;
drop policy if exists "Public insert access" on public.orders;
drop policy if exists "Public update access" on public.orders;
drop policy if exists "Public delete access" on public.orders;
alter table public.orders enable row level security;
create policy orders_select on public.orders for select to authenticated
  using (public.app_role() in ('admin','sales') or (public.app_role() = 'driver' and driver_id = auth.uid()));
create policy orders_insert on public.orders for insert to authenticated
  with check (public.app_role() in ('admin','sales'));
create policy orders_update on public.orders for update to authenticated
  using (public.app_role() in ('admin','sales') or (public.app_role() = 'driver' and driver_id = auth.uid()))
  with check (public.app_role() in ('admin','sales') or (public.app_role() = 'driver' and driver_id = auth.uid()));
create policy orders_delete on public.orders for delete to authenticated
  using (public.app_role() = 'admin');
revoke all on public.orders from anon;
revoke all on public.profiles from anon;

alter table public.orders add column if not exists dest_lat double precision, add column if not exists dest_lng double precision;
alter table public.orders drop constraint if exists orders_dest_chk;
alter table public.orders add constraint orders_dest_chk check ((dest_lat is null or dest_lat between -90 and 90) and (dest_lng is null or dest_lng between -180 and 180));

-- 4) driver locations: one live row per driver
drop table if exists public.driver_locations;
create table public.driver_locations (
  driver_id uuid primary key references public.profiles(id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  accuracy real, heading real, speed real,
  updated_at timestamptz not null default now()
);
alter table public.driver_locations enable row level security;
create policy dl_select on public.driver_locations for select to authenticated
  using (driver_id = auth.uid() or public.app_role() in ('admin','sales'));
create policy dl_insert on public.driver_locations for insert to authenticated
  with check (driver_id = auth.uid() and public.app_role() = 'driver');
create policy dl_update on public.driver_locations for update to authenticated
  using (driver_id = auth.uid() and public.app_role() = 'driver')
  with check (driver_id = auth.uid() and public.app_role() = 'driver');
revoke all on public.driver_locations from anon;

-- 5) public tracking (order number + phone), limited fields only
create table if not exists public.track_attempts (order_id text not null, at timestamptz not null default now());
create index if not exists track_attempts_idx on public.track_attempts(order_id, at);
alter table public.track_attempts enable row level security;
revoke all on public.track_attempts from anon, authenticated;

create or replace function public.norm_phone(p text) returns text language sql immutable as $$
  select case when d like '20%' and length(d) = 12 then '0' || substr(d,3) when length(d) = 10 and d like '1%' then '0' || d else d end
  from (select regexp_replace(coalesce(p,''), '[^0-9]', '', 'g') as d) s
$$;

create or replace function public.track_order(p_id text, p_phone text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.orders; loc public.driver_locations; fails int; hist jsonb; res jsonb;
begin
  p_id := upper(btrim(coalesce(p_id,'')));
  if p_id !~ '^YAS-[0-9]{1,9}$' then return jsonb_build_object('found', false); end if;
  select count(*) into fails from public.track_attempts where order_id = p_id and at > now() - interval '10 minutes';
  if fails >= 8 then raise exception 'too_many_attempts'; end if;
  select * into o from public.orders where id = p_id and public.norm_phone(phone) = public.norm_phone(p_phone);
  if not found then
    insert into public.track_attempts(order_id) values (p_id);
    delete from public.track_attempts where at < now() - interval '1 day';
    return jsonb_build_object('found', false);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('status', h->>'status', 'at', h->>'at') order by h->>'at'), '[]'::jsonb)
    into hist from jsonb_array_elements(coalesce(o.history,'[]'::jsonb)) h;
  if o.status = 'خرج للتوصيل' and o.driver_id is not null then
    select * into loc from public.driver_locations where driver_id = o.driver_id and updated_at > now() - interval '15 minutes';
  end if;
  res := jsonb_build_object('found', true, 'id', o.id, 'customer', split_part(o.customer,' ',1), 'status', o.status,
    'devices', o.devicetype, 'quantity', o.quantity, 'amount', o.amount, 'payment_status', o.paymentstatus, 'payment_method', o.paymentmethod,
    'received_at', o.receivedat, 'history', hist, 'driver_name', o.driver, 'driver_phone', o.driverphone,
    'failure_reason', case when o.status = 'تعذر التسليم' then o.failure_reason end,
    'rated', o.feedback_at is not null,
    'dest', case when o.dest_lat is not null and o.status = 'خرج للتوصيل' then jsonb_build_object('lat', o.dest_lat, 'lng', o.dest_lng) end,
    'driver_rating', o.driver_rating, 'product_rating', o.product_rating, 'service_rating', o.service_rating, 'customer_notes', o.customernotes);
  if loc.driver_id is not null then
    res := res || jsonb_build_object('location', jsonb_build_object('lat', loc.lat, 'lng', loc.lng, 'at', loc.updated_at));
  end if;
  return res;
end $$;

create or replace function public.submit_feedback(p_id text, p_phone text, p_driver int, p_product int, p_service int, p_notes text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  p_id := upper(btrim(coalesce(p_id,'')));
  select * into o from public.orders where id = p_id and public.norm_phone(phone) = public.norm_phone(p_phone);
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if o.status <> 'تم التوصيل' then return jsonb_build_object('ok', false, 'error', 'not_delivered'); end if;
  if o.feedback_at is not null then return jsonb_build_object('ok', false, 'error', 'already_sent'); end if;
  if p_driver not between 1 and 5 or p_product not between 1 and 5 or p_service not between 1 and 5 then
    return jsonb_build_object('ok', false, 'error', 'bad_rating');
  end if;
  update public.orders set driver_rating = p_driver, product_rating = p_product, service_rating = p_service,
    customernotes = nullif(left(btrim(coalesce(p_notes,'')), 1000), ''), feedback_at = now() where id = o.id;
  return jsonb_build_object('ok', true);
end $$;

revoke execute on function public.track_order(text,text), public.submit_feedback(text,text,int,int,int,text) from public;
grant execute on function public.track_order(text,text), public.submit_feedback(text,text,int,int,int,text) to anon, authenticated;

-- 6) staff management (admin only)
create or replace function public.create_staff(p_email text, p_password text, p_name text, p_phone text, p_role text) returns uuid
language plpgsql security definer set search_path = public, auth, extensions as $$
declare uid uuid := gen_random_uuid(); em text := lower(btrim(p_email));
begin
  if public.app_role() <> 'admin' then raise exception 'forbidden'; end if;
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
  insert into public.profiles (id, full_name, phone, role) values (uid, btrim(p_name), nullif(btrim(coalesce(p_phone,'')),''), p_role);
  return uid;
end $$;

create or replace function public.update_staff(p_id uuid, p_name text, p_phone text, p_role text, p_active boolean) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if public.app_role() <> 'admin' then raise exception 'forbidden'; end if;
  if p_id = auth.uid() and (p_active is false or p_role <> 'admin') then raise exception 'cannot demote or disable yourself'; end if;
  update public.profiles set full_name = btrim(p_name), phone = nullif(btrim(coalesce(p_phone,'')),''), role = p_role, active = p_active where id = p_id;
  update auth.users set banned_until = case when p_active then null else 'infinity'::timestamptz end where id = p_id;
end $$;

create or replace function public.set_staff_password(p_id uuid, p_password text) returns void
language plpgsql security definer set search_path = public, auth, extensions as $$
begin
  if public.app_role() <> 'admin' then raise exception 'forbidden'; end if;
  if length(coalesce(p_password,'')) < 8 then raise exception 'password too short'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now() where id = p_id;
end $$;

create or replace function public.list_staff() returns table (id uuid, email text, full_name text, phone text, role text, active boolean, last_sign_in_at timestamptz)
language sql stable security definer set search_path = public, auth as $$
  select p.id, u.email::text, p.full_name, p.phone, p.role, p.active, u.last_sign_in_at
  from public.profiles p join auth.users u on u.id = p.id where public.app_role() = 'admin' order by p.created_at
$$;

revoke execute on function public.app_role(), public.create_staff(text,text,text,text,text), public.update_staff(uuid,text,text,text,boolean),
  public.set_staff_password(uuid,text), public.list_staff() from public, anon;
grant execute on function public.app_role(), public.create_staff(text,text,text,text,text), public.update_staff(uuid,text,text,text,boolean),
  public.set_staff_password(uuid,text), public.list_staff() to authenticated;

-- 7) private storage for delivery proof
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('proofs', 'proofs', false, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 3145728, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists proofs_staff_read on storage.objects;
drop policy if exists proofs_driver_read on storage.objects;
drop policy if exists proofs_driver_write on storage.objects;
create policy proofs_staff_read on storage.objects for select to authenticated
  using (bucket_id = 'proofs' and public.app_role() in ('admin','sales'));
create policy proofs_driver_read on storage.objects for select to authenticated
  using (bucket_id = 'proofs' and public.app_role() = 'driver' and exists (select 1 from public.orders o where o.id = (storage.foldername(name))[1] and o.driver_id = auth.uid()));
create policy proofs_driver_write on storage.objects for insert to authenticated
  with check (bucket_id = 'proofs' and public.app_role() = 'driver' and exists (select 1 from public.orders o where o.id = (storage.foldername(name))[1] and o.driver_id = auth.uid()));

commit;
