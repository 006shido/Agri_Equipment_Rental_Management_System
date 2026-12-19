-- AGRIFLEET COMPLETE CUSTOM-AUTH SCHEMA + INDEXES + OPERATIONS + DEMO SEED
-- Run as ONE query in Supabase SQL Editor (postgres owner).
-- Replaces Supabase Auth for this app; existing auth.users are NOT deleted.
-- Requires the custom Express backend with DATABASE_URL, not a browser anon key.
-- Existing agri_* records are retained. Old users are migrated DISABLED with no
-- password; provision their credentials using the backend owner/admin script.
-- No default account/password is embedded. Do not put plaintext passwords in SQL.
begin;
create extension if not exists btree_gist;
-- Custom application authentication. Passwords are hashed by Express with bcrypt.
-- No public/client key can read these credentials or issue sessions.
create table if not exists public.app_users (
 id uuid primary key default gen_random_uuid(),
 name text not null check(length(trim(name)) between 2 and 100),
 email text not null check(length(email)<=254 and position('@' in email)>1),
 phone text check(phone ~ '^[0-9]{10}$'),
 password_hash text check(password_hash is null or password_hash ~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$'),
 role text not null default 'customer' check(role in ('customer','staff','admin')),
 is_active boolean not null default true,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 check(not is_active or password_hash is not null)
);
create unique index if not exists app_users_email_unique_idx on public.app_users(lower(trim(email)));
create index if not exists app_users_role_active_idx on public.app_users(role) where is_active;
create table if not exists public.app_sessions (
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.app_users(id) on delete cascade,
 token_hash text not null unique check(token_hash ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default now(),expires_at timestamptz not null,revoked_at timestamptz,
 check(expires_at>created_at)
);
create index if not exists app_sessions_user_active_idx on public.app_sessions(user_id) where revoked_at is null;
create index if not exists app_sessions_expiry_idx on public.app_sessions(expires_at);
alter table public.app_users enable row level security;
alter table public.app_sessions enable row level security;
revoke all on public.app_users,public.app_sessions from public,anon,authenticated;

-- Profiles remain as safe, non-secret references used by all existing business records.
create table if not exists public.agri_profiles (
 id uuid primary key,display_name text not null default '',
 role text not null default 'customer' check(role in ('customer','staff','admin')),
 phone text,created_at timestamptz not null default now()
);
-- Preserve old profile IDs and their linked business records. Do not copy passwords
-- or silently enable old accounts. An administrator must provision credentials.
insert into public.app_users(id,name,email,phone,password_hash,role,is_active,created_at)
select id,case when length(trim(display_name))>=2 then left(trim(display_name),100) else 'Migrated account' end,
 'legacy-'||id::text||'@migration.invalid',case when phone ~ '^[0-9]{10}$' then phone else null end,null,role,false,created_at
from public.agri_profiles on conflict(id) do nothing;
do $$declare c record;begin
 for c in select conname from pg_constraint where conrelid='public.agri_profiles'::regclass and contype='f' and confrelid='auth.users'::regclass loop
 execute format('alter table public.agri_profiles drop constraint %I',c.conname);
 end loop;
 if not exists(select 1 from pg_constraint where conrelid='public.agri_profiles'::regclass and conname='agri_profiles_app_user_fk') then
 alter table public.agri_profiles add constraint agri_profiles_app_user_fk foreign key(id) references public.app_users(id) on delete restrict;
 end if;
end $$;
-- Remove only our previous Auth integration hook; existing auth.users are untouched.
drop trigger if exists agri_auth_user_created on auth.users;
create or replace function public.app_sync_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.agri_profiles(id,display_name,role,phone) values(new.id,new.name,new.role,new.phone)
 on conflict(id) do update set display_name=excluded.display_name,role=excluded.role,phone=excluded.phone;
 return new;
end $$;
revoke all on function public.app_sync_profile() from public,anon,authenticated;
drop trigger if exists app_users_profile_sync on public.app_users;
create trigger app_users_profile_sync after insert or update of name,role,phone on public.app_users for each row execute function public.app_sync_profile();

-- This role cannot log in. Express connects using DATABASE_URL and SET LOCAL ROLE
-- after validating the opaque session. Never grant membership to anon/authenticated.
do $$begin
 if not exists(select 1 from pg_roles where rolname='agri_runtime') then create role agri_runtime nologin noinherit;end if;
end $$;
grant agri_runtime to postgres;
grant usage on schema public to agri_runtime;
revoke all on public.app_users,public.app_sessions from agri_runtime;
create or replace function public.agri_current_user() returns uuid language sql stable set search_path='' as $$
 select nullif(current_setting('app.user_id',true),'')::uuid
$$;
create or replace function public.agri_role() returns text language sql stable security definer set search_path='' as $$
 select role from public.app_users where id=public.agri_current_user() and is_active
$$;
revoke all on function public.agri_current_user(),public.agri_role() from public,anon,authenticated;
grant execute on function public.agri_current_user(),public.agri_role() to agri_runtime;


create table if not exists public.agri_villages (
 id text primary key, name text not null unique, acres_per_bigha numeric(12,6) check(acres_per_bigha>0),
 conversion_verified_at timestamptz, conversion_verified_by uuid references public.agri_profiles(id),
 check ((acres_per_bigha is null and conversion_verified_at is null) or (acres_per_bigha is not null and conversion_verified_at is not null))
);
create table if not exists public.agri_farmers (
 id text primary key, user_id uuid unique references public.agri_profiles(id), name text not null,
 phone text not null check(phone ~ '^[0-9]{10}$'), village_id text not null references public.agri_villages(id),
 language text not null default 'Hindi', created_at timestamptz not null default now()
);
-- Phone is indexed but NOT unique: families can share a phone.
create index if not exists agri_farmers_phone_idx on public.agri_farmers(phone);
create index if not exists agri_farmers_village_name_idx on public.agri_farmers(village_id,name);
create table if not exists public.agri_fields (
 id text primary key, farmer_id text not null references public.agri_farmers(id),name text not null,crop text,
 original_area numeric(12,4) not null check(original_area>0),original_unit text not null check(original_unit in ('acres','bigha')),
 verified_acres numeric(12,4) check(verified_acres>0),verified_at timestamptz,landmark text,
 check((verified_acres is null and verified_at is null) or (verified_acres is not null and verified_at is not null)),
 unique(id,farmer_id)
);
create index if not exists agri_fields_farmer_idx on public.agri_fields(farmer_id);
create table if not exists public.agri_equipment (
 id text primary key,name text not null,type text not null check(type in ('Tractor','Seed Drill','Harvester','Straw Reaper','Small Tools')),
 status text not null default 'Available' check(status in ('Available','Reserved','On assignment','Service due','Under maintenance','Breakdown','Inactive')),
 location text not null default 'Indore',hours numeric(12,2) not null default 0 check(hours>=0),
 next_service_hours numeric(12,2) check(next_service_hours>=0),daily_rate numeric(12,2) check(daily_rate>=0),
 created_at timestamptz not null default now()
);
create index if not exists agri_equipment_type_status_idx on public.agri_equipment(type,status);
create index if not exists agri_equipment_service_idx on public.agri_equipment(next_service_hours) where status in ('Service due','Under maintenance','Breakdown');
create table if not exists public.agri_operators (
 id text primary key,user_id uuid unique references public.agri_profiles(id),name text not null,phone text,active boolean not null default true
);
create table if not exists public.agri_shifts (
 id uuid primary key default gen_random_uuid(),operator_id text not null references public.agri_operators(id),
 starts_at timestamptz not null,ends_at timestamptz not null,check(ends_at>starts_at),
 exclude using gist(operator_id with =,tstzrange(starts_at,ends_at,'[)') with &&)
);
create table if not exists public.agri_tariffs (
 id text primary key,equipment_type text not null,billing_unit text not null check(billing_unit in ('hour','acre','day')),
 rate numeric(12,2) not null check(rate>=0),deposit numeric(12,2) not null default 0 check(deposit>=0),
 effective_from date not null,unique(equipment_type,effective_from)
);
create table if not exists public.agri_bookings (
 id text primary key,farmer_id text not null references public.agri_farmers(id),field_id text,
 equipment_type text not null,equipment_id text references public.agri_equipment(id),operator_id text references public.agri_operators(id),
 requested_start timestamptz not null,requested_end timestamptz not null,
 scheduled_start timestamptz,scheduled_end timestamptz,
 estimated_units numeric(12,4) not null check(estimated_units>0),tariff_id text not null references public.agri_tariffs(id),
 rate_snapshot numeric(12,2) not null check(rate_snapshot>=0),billing_unit text not null check(billing_unit in ('hour','acre','day')),
 status text not null default 'New' check(status in ('New','In review','Confirmed','Waitlisted','In progress','Completed','Cancelled')),
 priority_reason text,group_name text,notes text,created_by uuid references public.agri_profiles(id),created_at timestamptz not null default now(),
 foreign key(field_id,farmer_id) references public.agri_fields(id,farmer_id),
 check(requested_end>requested_start),check((scheduled_start is null and scheduled_end is null) or scheduled_end>scheduled_start)
);
create index if not exists agri_bookings_farmer_created_idx on public.agri_bookings(farmer_id,created_at desc);
create index if not exists agri_bookings_queue_idx on public.agri_bookings(created_at) where status in ('New','In review','Waitlisted');
create index if not exists agri_bookings_equipment_start_idx on public.agri_bookings(equipment_id,scheduled_start);
create index if not exists agri_bookings_operator_start_idx on public.agri_bookings(operator_id,scheduled_start);
create index if not exists agri_bookings_field_idx on public.agri_bookings(field_id);
create index if not exists agri_bookings_tariff_idx on public.agri_bookings(tariff_id);
create table if not exists public.agri_reservations (
 id uuid primary key default gen_random_uuid(),booking_id text not null unique references public.agri_bookings(id),
 equipment_id text not null references public.agri_equipment(id),operator_id text references public.agri_operators(id),
 starts_at timestamptz not null,ends_at timestamptz not null,reserved_until timestamptz not null,active boolean not null default true,
 check(ends_at>starts_at),check(reserved_until>=ends_at),
 exclude using gist(equipment_id with =,tstzrange(starts_at,reserved_until,'[)') with &&) where(active),
 exclude using gist(operator_id with =,tstzrange(starts_at,reserved_until,'[)') with &&) where(active and operator_id is not null)
);
create table if not exists public.agri_booking_history (
 id bigint generated always as identity primary key,booking_id text not null references public.agri_bookings(id),
 actor_id uuid references public.agri_profiles(id),event text not null,reason text,created_at timestamptz not null default now()
);
create index if not exists agri_booking_history_idx on public.agri_booking_history(booking_id,created_at);
create table if not exists public.agri_jobs (
 id text primary key,booking_id text not null unique references public.agri_bookings(id),
 status text not null default 'Assigned' check(status in ('Assigned','In progress','Awaiting approval','Disputed','Completed')),
 start_meter numeric(12,2) check(start_meter>=0),end_meter numeric(12,2),actual_acres numeric(12,4) check(actual_acres>=0),
 operating_hours numeric(12,2) generated always as(end_meter-start_meter) stored,
 photo_path text,notes text,farmer_confirmed_at timestamptz,approved_by uuid references public.agri_profiles(id),approved_at timestamptz,
 check(end_meter is null or (start_meter is not null and end_meter>=start_meter)),
 check(status<>'Completed' or (approved_at is not null and approved_by is not null))
);
create index if not exists agri_jobs_pending_idx on public.agri_jobs(status) where status<>'Completed';
create table if not exists public.agri_fuel (
 id uuid primary key default gen_random_uuid(),equipment_id text not null references public.agri_equipment(id),
 job_id text references public.agri_jobs(id),litres numeric(10,3) not null check(litres>0),price_per_litre numeric(10,2) not null check(price_per_litre>0),
 total numeric(14,2) generated always as(round(litres*price_per_litre,2)) stored,
 filled_by uuid references public.agri_profiles(id),recorded_at timestamptz not null default now(),receipt_path text,notes text
);
create index if not exists agri_fuel_equipment_date_idx on public.agri_fuel(equipment_id,recorded_at desc);
create index if not exists agri_fuel_job_idx on public.agri_fuel(job_id);
create table if not exists public.agri_tool_checkouts (
 id text primary key,equipment_id text not null references public.agri_equipment(id),farmer_id text not null references public.agri_farmers(id),
 checked_out_at timestamptz not null,due_at timestamptz not null,returned_at timestamptz,
 daily_rate numeric(12,2) not null check(daily_rate>=0),deposit_received numeric(12,2) not null check(deposit_received>=0),
 checkout_condition text not null,return_condition text,damage_description text,photo_path text,
 late_fee numeric(12,2) not null default 0 check(late_fee>=0),damage_deduction numeric(12,2) not null default 0 check(damage_deduction>=0),
 refund numeric(12,2) check(refund>=0),status text not null default 'Checked out' check(status in ('Checked out','Review required','Returned','Settled')),
 check(due_at>checked_out_at),check(returned_at is null or returned_at>=checked_out_at),
 check(status<>'Settled' or (refund is not null and returned_at is not null and late_fee+damage_deduction<=deposit_received and refund=deposit_received-late_fee-damage_deduction))
);
create unique index if not exists agri_tools_one_checkout_idx on public.agri_tool_checkouts(equipment_id) where status in ('Checked out','Review required');
create index if not exists agri_tools_farmer_idx on public.agri_tool_checkouts(farmer_id,checked_out_at desc);
create index if not exists agri_tools_due_idx on public.agri_tool_checkouts(due_at) where returned_at is null;
create table if not exists public.agri_maintenance (
 id text primary key,equipment_id text not null references public.agri_equipment(id),issue text not null,mechanic text,
 status text not null default 'Due soon' check(status in ('Due soon','Overdue','In progress','Completed')),
 priority text not null default 'Normal' check(priority in ('Normal','High','Breakdown')),
 due_at timestamptz,service_threshold numeric(12,2),estimated_cost numeric(12,2) check(estimated_cost>=0),actual_cost numeric(12,2) check(actual_cost>=0),
 completed_at timestamptz,notes text,created_at timestamptz not null default now()
);
create index if not exists agri_maintenance_machine_idx on public.agri_maintenance(equipment_id,created_at desc);
create index if not exists agri_maintenance_due_idx on public.agri_maintenance(due_at) where status<>'Completed';
create table if not exists public.agri_parts(id text primary key,name text not null,compatible_type text,quantity integer not null default 0 check(quantity>=0),reorder_threshold integer not null default 0 check(reorder_threshold>=0),unit_cost numeric(12,2) not null check(unit_cost>=0));
create table if not exists public.agri_part_usage(id uuid primary key default gen_random_uuid(),maintenance_id text not null references public.agri_maintenance(id),part_id text not null references public.agri_parts(id),quantity integer not null check(quantity>0),unit_cost_snapshot numeric(12,2) not null check(unit_cost_snapshot>=0),used_at timestamptz not null default now());
create index if not exists agri_part_usage_task_idx on public.agri_part_usage(maintenance_id);
create index if not exists agri_part_usage_part_idx on public.agri_part_usage(part_id);
create table if not exists public.agri_invoices (
 id text primary key,job_id text unique references public.agri_jobs(id),farmer_id text not null references public.agri_farmers(id),
 units numeric(12,4) not null check(units>0),rate numeric(12,2) not null check(rate>=0),billing_unit text not null check(billing_unit in ('hour','acre','day')),
 tax_amount numeric(12,2) not null default 0 check(tax_amount>=0),subtotal numeric(14,2) generated always as(round(units*rate,2)) stored,
 status text not null default 'Draft' check(status in ('Draft','Issued','Partially paid','Paid','Overdue')),
 due_date date,created_at timestamptz not null default now(),unique(id,farmer_id)
);
create index if not exists agri_invoices_farmer_status_idx on public.agri_invoices(farmer_id,status);
create index if not exists agri_invoices_due_idx on public.agri_invoices(due_date) where status in ('Issued','Partially paid','Overdue');
create table if not exists public.agri_payments (
 id uuid primary key default gen_random_uuid(),invoice_id text not null references public.agri_invoices(id),
 amount numeric(14,2) not null check(amount>0),method text not null check(method in ('Cash','UPI','Bank transfer')),
 reference text,idempotency_key uuid not null unique,recorded_by uuid references public.agri_profiles(id),paid_at timestamptz not null default now()
);
create index if not exists agri_payments_invoice_date_idx on public.agri_payments(invoice_id,paid_at);
create table if not exists public.agri_subsidies (
 id text primary key,equipment_id text not null references public.agri_equipment(id),scheme text not null,claim_amount numeric(14,2) not null check(claim_amount>0),
 claimed_percentage numeric(5,2) check(claimed_percentage between 0 and 100),submitted_at date,
 status text not null default 'Submitted' check(status in ('Submitted','Under review','Approved','Received','Rejected')),document_path text
);
create index if not exists agri_subsidies_equipment_status_idx on public.agri_subsidies(equipment_id,status);
create table if not exists public.agri_notifications (
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.agri_profiles(id),category text not null,
 title text not null,message text not null,record_id text,read_at timestamptz,created_at timestamptz not null default now()
);
create index if not exists agri_notifications_user_date_idx on public.agri_notifications(user_id,created_at desc);
create index if not exists agri_notifications_unread_idx on public.agri_notifications(user_id) where read_at is null;
create table if not exists public.agri_settings(id boolean primary key default true check(id),business_name text not null,currency text not null default 'INR',timezone text not null default 'Asia/Kolkata',contact_number text,address text);



create or replace function public.agri_owns_farmer(farmer text) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.agri_farmers where id=farmer and user_id=public.agri_current_user())$$;
revoke all on function public.agri_owns_farmer(text) from public,anon,authenticated;
grant execute on function public.agri_owns_farmer(text) to agri_runtime;
do $$declare t text;expr text;begin
 foreach t in array array['profiles','villages','farmers','fields','equipment','operators','shifts','tariffs','bookings','reservations','booking_history','jobs','fuel','tool_checkouts','maintenance','parts','part_usage','invoices','payments','subsidies','notifications','settings'] loop
 execute format('alter table public.agri_%I enable row level security',t);
 execute format('revoke all on public.agri_%I from public,anon,authenticated,agri_runtime',t);
 execute format('grant select on public.agri_%I to agri_runtime',t);
 expr:=case
 when t='profiles' then 'id=public.agri_current_user()'
 when t in ('villages','equipment','tariffs','settings') then 'public.agri_role() is not null'
 when t='farmers' then 'public.agri_role() in (''staff'',''admin'') or user_id=public.agri_current_user()'
 when t in ('fields','bookings','tool_checkouts') then 'public.agri_role() in (''staff'',''admin'') or public.agri_owns_farmer(farmer_id)'
 when t='invoices' then 'public.agri_role()=''admin'' or public.agri_owns_farmer(farmer_id)'
 when t='payments' then 'public.agri_role()=''admin'' or exists(select 1 from public.agri_invoices i where i.id=invoice_id and public.agri_owns_farmer(i.farmer_id))'
 when t='subsidies' then 'public.agri_role()=''admin'''
 when t='notifications' then 'user_id=public.agri_current_user()'
 else 'public.agri_role() in (''staff'',''admin'')' end;
 execute format('drop policy if exists custom_runtime_read on public.agri_%I',t);
 execute format('create policy custom_runtime_read on public.agri_%I for select to agri_runtime using (%s)',t,expr);
 end loop;
end $$;

create or replace function public.agri_confirm_booking(booking_key text,machine_key text,operator_key text,start_time timestamptz,end_time timestamptz,travel_minutes integer default 60)
returns public.agri_bookings language plpgsql security definer set search_path='' as $$
declare b public.agri_bookings;m public.agri_equipment;begin
 if public.agri_role() not in ('staff','admin') or public.agri_role() is null then raise exception 'Staff access required';end if;
 if end_time<=start_time or start_time is null or end_time is null or travel_minutes is null or travel_minutes<0 then raise exception 'Invalid schedule';end if;
 select * into b from public.agri_bookings where id=booking_key for update;
 if not found or b.status not in ('New','In review','Waitlisted') then raise exception 'Booking cannot be confirmed';end if;
 select * into m from public.agri_equipment where id=machine_key for update;
 if not found or m.status not in ('Available','Reserved') or m.type<>b.equipment_type then raise exception 'Machine unavailable or incompatible';end if;
 if m.type<>'Small Tools' and not exists(select 1 from public.agri_operators where id=operator_key and active) then raise exception 'Assign an active operator';end if;
 if operator_key is not null and not exists(select 1 from public.agri_shifts where operator_id=operator_key and starts_at<=start_time and ends_at>=end_time+make_interval(mins=>travel_minutes)) then raise exception 'Operator shift does not cover work and travel';end if;
 insert into public.agri_reservations(booking_id,equipment_id,operator_id,starts_at,ends_at,reserved_until) values(booking_key,machine_key,operator_key,start_time,end_time,end_time+make_interval(mins=>travel_minutes));
 update public.agri_bookings set equipment_id=machine_key,operator_id=operator_key,scheduled_start=start_time,scheduled_end=end_time,status='Confirmed' where id=booking_key returning * into b;
 insert into public.agri_booking_history(booking_id,actor_id,event) values(booking_key,public.agri_current_user(),'Confirmed');return b;
end $$;
revoke all on function public.agri_confirm_booking(text,text,text,timestamptz,timestamptz,integer) from public,anon;
grant execute on function public.agri_confirm_booking(text,text,text,timestamptz,timestamptz,integer) to agri_runtime;

-- Invoice locking prevents concurrent overpayment; retry keys avoid duplicate receipts.
create or replace function public.agri_record_payment(invoice_key text,payment_amount numeric,payment_method text,retry_key uuid)
returns public.agri_payments language plpgsql security definer set search_path='' as $$
declare i public.agri_invoices;p public.agri_payments;balance numeric;begin
 if public.agri_role()<>'admin' or public.agri_role() is null then raise exception 'Admin access required';end if;
 select * into i from public.agri_invoices where id=invoice_key for update;
 if not found or i.status='Draft' then raise exception 'Issued invoice required';end if;
 select * into p from public.agri_payments where idempotency_key=retry_key;
 if found then
 if p.invoice_id<>invoice_key or p.amount<>payment_amount or p.method<>payment_method then raise exception 'Retry key already used for another payment';end if;return p;end if;
 select i.subtotal+i.tax_amount-coalesce(sum(amount),0) into balance from public.agri_payments where invoice_id=invoice_key;
 if payment_amount is null or payment_amount<=0 or payment_amount>balance then raise exception 'Invalid payment or overpayment';end if;
 insert into public.agri_payments(invoice_id,amount,method,idempotency_key,recorded_by) values(invoice_key,payment_amount,payment_method,retry_key,public.agri_current_user()) returning * into p;
 update public.agri_invoices set status=case when payment_amount=balance then 'Paid' else 'Partially paid' end where id=invoice_key;return p;
end $$;
revoke all on function public.agri_record_payment(text,numeric,text,uuid) from public,anon;
grant execute on function public.agri_record_payment(text,numeric,text,uuid) to agri_runtime;


create or replace function public.agri_apply_action(operation text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.agri_current_user();r text:=public.agri_role();key text;village text;f text;t public.agri_tariffs;b public.agri_bookings;j public.agri_jobs;e public.agri_equipment;tool public.agri_tool_checkouts;units numeric;deductions numeric;late_days integer;amount numeric;start_time timestamptz;end_time timestamptz;begin
 if actor is null or r is null then raise exception 'Authentication required';end if;
 if r='customer' and operation<>'request' and operation<>'read-notifications' then raise exception 'This operation requires staff access';end if;
 if operation in ('equipment','payment','approve-job','settings') and r<>'admin' then raise exception 'Administrator access required';end if;
 key:=coalesce(nullif(payload->>'id',''),gen_random_uuid()::text);
 if operation='request' then
 f:=payload->>'farmerId';
 if r='customer' then select id into f from public.agri_farmers where user_id=actor;if f is null then raise exception 'Your account must be linked to a farmer record by staff before booking';end if;end if;
 if not exists(select 1 from public.agri_farmers where id=f) then raise exception 'Farmer not found';end if;
 select * into e from public.agri_equipment where id=payload->>'equipmentId';if not found then raise exception 'Choose valid equipment';end if;
 select * into t from public.agri_tariffs where equipment_type=e.type and effective_from<=current_date order by effective_from desc limit 1;if not found then raise exception 'No configured tariff for this machine';end if;
 start_time:=(payload->>'start')::timestamptz;end_time:=(payload->>'end')::timestamptz;
 insert into public.agri_bookings(id,farmer_id,equipment_type,equipment_id,operator_id,requested_start,requested_end,estimated_units,tariff_id,rate_snapshot,billing_unit,created_by)
 values('AF-'||gen_random_uuid()::text,f,e.type,e.id,case when r='customer' then null else payload->>'operatorId' end,start_time,end_time,(payload->>'units')::numeric,t.id,t.rate,t.billing_unit,actor);
 elsif operation='booking-status' then
 select * into b from public.agri_bookings where id=key for update;if not found then raise exception 'Booking not found';end if;
 if payload->>'status'='Confirmed' then perform public.agri_confirm_booking(key,payload->>'equipmentId',payload->>'operatorId',(payload->>'start')::timestamptz,(payload->>'end')::timestamptz,60);
 elsif payload->>'status'='Cancelled' and b.status in ('New','In review','Waitlisted','Confirmed') then update public.agri_bookings set status='Cancelled' where id=key;update public.agri_reservations set active=false where booking_id=key;
 else raise exception 'Invalid booking transition';end if;
 elsif operation='start' then
 select * into b from public.agri_bookings where id=payload->>'bookingId' for update;if not found or b.status<>'Confirmed' then raise exception 'Confirmed booking required';end if;
 select * into e from public.agri_equipment where id=b.equipment_id;if e.status in ('Breakdown','Under maintenance','Inactive') then raise exception 'Machine is unavailable';end if;
 update public.agri_bookings set status='In progress' where id=b.id;
 insert into public.agri_jobs(id,booking_id,status) values('JOB-'||gen_random_uuid()::text,b.id,'In progress');
 elsif operation='approve-job' then
 select * into j from public.agri_jobs where id=key for update;if not found or j.status='Completed' then raise exception 'Job unavailable or already approved';end if;
 select * into b from public.agri_bookings where id=j.booking_id for update;
 units:=case when b.billing_unit='hour' then (payload->>'endMeter')::numeric-(payload->>'startMeter')::numeric else (payload->>'acres')::numeric end;
 if units is null or units<=0 then raise exception 'Positive actual work measurements required';end if;
 update public.agri_jobs set start_meter=(payload->>'startMeter')::numeric,end_meter=(payload->>'endMeter')::numeric,actual_acres=(payload->>'acres')::numeric,notes=payload->>'notes',status='Completed',approved_at=now(),approved_by=actor where id=key;
 update public.agri_bookings set status='Completed' where id=b.id;update public.agri_reservations set active=false where booking_id=b.id;
 insert into public.agri_invoices(id,job_id,farmer_id,units,rate,billing_unit,status) values('INV-'||gen_random_uuid()::text,j.id,b.farmer_id,units,b.rate_snapshot,b.billing_unit,'Draft');
 elsif operation='payment' then
 -- Recording payment explicitly issues the draft invoice within the transaction.
 update public.agri_invoices set status='Issued' where id=payload->>'invoiceId' and status='Draft';
 perform public.agri_record_payment(payload->>'invoiceId',(payload->>'amount')::numeric,payload->>'method',coalesce((payload->>'retryKey')::uuid,gen_random_uuid()));
 elsif operation='farmer' then
 select id into village from public.agri_villages where name=payload->>'village';if village is null then raise exception 'Choose a village already configured in Settings';end if;
 insert into public.agri_farmers(id,name,phone,village_id,language) values('FR-'||gen_random_uuid()::text,trim(payload->>'name'),payload->>'phone',village,coalesce(payload->>'language','Hindi'));
 elsif operation='field' then
 insert into public.agri_fields(id,farmer_id,name,crop,original_area,original_unit,verified_acres,verified_at) values('FL-'||gen_random_uuid()::text,payload->>'farmerId',payload->>'name',payload->>'crop',(payload->>'acres')::numeric,'acres',(payload->>'acres')::numeric,now());
 elsif operation='equipment' then
 insert into public.agri_equipment(id,name,type,location) values('EQ-'||gen_random_uuid()::text,payload->>'name',payload->>'type',coalesce(payload->>'location','Indore'));
 elsif operation='fuel' then
 insert into public.agri_fuel(equipment_id,litres,price_per_litre,recorded_at,filled_by) values(payload->>'equipmentId',(payload->>'litres')::numeric,(payload->>'price')::numeric,(payload->>'date')::timestamptz,actor);
 elsif operation='maintenance' then
 perform 1 from public.agri_equipment where id=payload->>'equipmentId' for update;
 insert into public.agri_maintenance(id,equipment_id,issue,mechanic,status) values('MT-'||gen_random_uuid()::text,payload->>'equipmentId',payload->>'issue',payload->>'mechanic','In progress');update public.agri_equipment set status='Under maintenance' where id=payload->>'equipmentId';
 elsif operation='complete-maintenance' then
 update public.agri_maintenance set status='Completed',completed_at=now() where id=key returning equipment_id into village;
 if not found then raise exception 'Service task not found';end if;
 if not exists(select 1 from public.agri_maintenance where equipment_id=village and status<>'Completed') then update public.agri_equipment set status='Available' where id=village;end if;
 elsif operation='breakdown' then
 update public.agri_equipment set status='Breakdown' where id=key;if not found then raise exception 'Machine not found';end if;
 insert into public.agri_notifications(user_id,category,title,message,record_id) select id,'Breakdown','Machine breakdown', 'Machine '||key||' is unavailable. Review affected bookings.',key from public.agri_profiles where role in ('staff','admin');
 elsif operation='tool' then
 select * into e from public.agri_equipment where id=payload->>'equipmentId' for update;if not found or e.type<>'Small Tools' or e.status<>'Available' then raise exception 'Tool is unavailable';end if;
 select * into t from public.agri_tariffs where equipment_type='Small Tools' and effective_from<=current_date order by effective_from desc limit 1;if not found then raise exception 'Tool tariff missing';end if;
 insert into public.agri_tool_checkouts(id,equipment_id,farmer_id,checked_out_at,due_at,daily_rate,deposit_received,checkout_condition) values('TOOL-'||gen_random_uuid()::text,e.id,payload->>'farmerId',(payload->>'start')::timestamptz,(payload->>'due')::timestamptz,t.rate,t.deposit,'Condition reviewed at checkout');
 elsif operation='return-tool' then
 select * into tool from public.agri_tool_checkouts where id=key for update;if not found or tool.status<>'Checked out' then raise exception 'Tool already returned or unavailable';end if;
 end_time:=(payload->>'actual')::timestamptz;if end_time<tool.checked_out_at then raise exception 'Invalid return date';end if;
 late_days:=greatest(0,ceil(extract(epoch from(end_time-tool.due_at))/86400)::integer);
 if (payload->>'lateRate')::numeric<0 or (payload->>'damage')::numeric<0 then raise exception 'Nonnegative fees required';end if;
 deductions:=late_days*(payload->>'lateRate')::numeric+(payload->>'damage')::numeric;
 if deductions is null or deductions>tool.deposit_received then raise exception 'Deductions require manager review';end if;
 update public.agri_tool_checkouts set returned_at=end_time,return_condition='Return inspected',late_fee=late_days*(payload->>'lateRate')::numeric,damage_deduction=(payload->>'damage')::numeric,refund=deposit_received-deductions,status='Settled' where id=key;
 elsif operation='settings' then update public.agri_settings set business_name=payload->>'name' where id=true;
 elsif operation='read-notifications' then update public.agri_notifications set read_at=now() where user_id=actor and read_at is null;
 else raise exception 'Unsupported operation';end if;
 return jsonb_build_object('saved',true);
end $$;
revoke all on function public.agri_apply_action(text,jsonb) from public,anon;
grant execute on function public.agri_apply_action(text,jsonb) to agri_runtime;


-- Retire execution rights from the previous Supabase Auth implementation.
do $$declare f record;begin
 for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('agri_confirm_booking','agri_record_payment','agri_apply_action','agri_new_user','agri_ensure_profile','agri_role','agri_owns_farmer','agri_current_user') loop
 execute format('revoke all on function %s from public,anon,authenticated',f.signature);
 end loop;
end $$;

-- Fictional demo data only. Run AFTER schema.sql. Re-running does not overwrite rows.
-- No login passwords or privileged users are created here.
insert into public.agri_settings(id,business_name,currency,timezone,address) values(true,'Dharti Agri Rentals','INR','Asia/Kolkata','Near Indore, Madhya Pradesh') on conflict do nothing;
insert into public.agri_villages(id,name) values('V-01','Rau'),('V-02','Mhow'),('V-03','Sanwer'),('V-04','Depalpur') on conflict do nothing;
-- No bigha factor is invented. Only verified measurements in acres are seeded.
insert into public.agri_farmers(id,name,phone,village_id,language) values
('FR-1021','Ramesh Patidar','9876501001','V-01','Hindi'),('FR-1022','Sunita Verma','9876501002','V-02','Hindi'),('FR-1023','Kailash Chauhan','9876501003','V-03','Hindi') on conflict do nothing;
insert into public.agri_fields(id,farmer_id,name,crop,original_area,original_unit,verified_acres,verified_at,landmark) values
('FL-01','FR-1021','North field','Wheat',4,'acres',4,now(),'Near the village well'),('FL-02','FR-1022','Canal field','Soybean',3,'acres',3,now(),'Beside the canal'),('FL-03','FR-1023','East field','Wheat',6,'acres',6,now(),'East of the main road') on conflict do nothing;
insert into public.agri_equipment(id,name,type,status,location,hours,next_service_hours) select 'EQ-T-'||n,'Mahindra Tractor '||n,'Tractor','Available','Indore',420,500 from generate_series(1,8) n on conflict do nothing;
insert into public.agri_equipment(id,name,type,status,location,hours,next_service_hours) select 'EQ-S-'||n,'Seed Drill '||n,'Seed Drill','Available','Indore',180,250 from generate_series(1,5) n on conflict do nothing;
insert into public.agri_equipment(id,name,type,status,location,hours,next_service_hours) select 'EQ-H-'||n,'Combine Harvester '||n,'Harvester','Available','Indore',640,700 from generate_series(1,2) n on conflict do nothing;
insert into public.agri_equipment(id,name,type,status,location,hours,next_service_hours) select 'EQ-R-'||n,'Straw Reaper '||n,'Straw Reaper','Available','Indore',210,300 from generate_series(1,2) n on conflict do nothing;
insert into public.agri_equipment(id,name,type,daily_rate) values('EQ-P-01','Battery Sprayer','Small Tools',300),('EQ-W-01','Water Pump','Small Tools',300) on conflict do nothing;
insert into public.agri_operators(id,name) select 'OP-'||n,(array['Mohan','Arjun','Deepak','Vijay','Ravi','Suresh','Amit','Raj','Kamal','Hari'])[n] from generate_series(1,10) n on conflict do nothing;
insert into public.agri_tariffs(id,equipment_type,billing_unit,rate,deposit,effective_from) values
('TR-01','Tractor','hour',1000,0,'2026-01-01'),('TR-02','Seed Drill','acre',900,0,'2026-01-01'),('TR-03','Harvester','acre',2000,0,'2026-01-01'),('TR-04','Small Tools','day',300,1000,'2026-01-01') on conflict do nothing;
-- Straw reaper rate must be set by the business; the problem statement does not specify it.
insert into public.agri_bookings(id,farmer_id,field_id,equipment_type,requested_start,requested_end,estimated_units,tariff_id,rate_snapshot,billing_unit,status) values
('AF-1048','FR-1021','FL-01','Tractor',((current_date+1)+time '09:00') at time zone 'Asia/Kolkata',((current_date+1)+time '11:00') at time zone 'Asia/Kolkata',2,'TR-01',1000,'hour','New'),
('AF-1049','FR-1022','FL-02','Seed Drill',((current_date+2)+time '08:00') at time zone 'Asia/Kolkata',((current_date+2)+time '12:00') at time zone 'Asia/Kolkata',3,'TR-02',900,'acre','In review'),
('AF-1050','FR-1023','FL-03','Harvester',((current_date+3)+time '09:00') at time zone 'Asia/Kolkata',((current_date+3)+time '15:00') at time zone 'Asia/Kolkata',6,'TR-03',2000,'acre','Waitlisted') on conflict do nothing;
insert into public.agri_parts(id,name,compatible_type,quantity,reorder_threshold,unit_cost) values('PART-01','Oil filter','Tractor',8,3,450),('PART-02','Drive belt','Harvester',2,2,1800),('PART-03','Sprayer seal kit','Small Tools',6,2,150) on conflict do nothing;
insert into public.agri_maintenance(id,equipment_id,issue,mechanic,status,due_at,service_threshold,estimated_cost) values('MT-01','EQ-T-1','Routine oil and filter service','Ravi Mechanic','Due soon',now()+interval '7 days',500,1500) on conflict do nothing;
insert into public.agri_subsidies(id,equipment_id,scheme,claim_amount,claimed_percentage,submitted_at,status) values('SUB-01','EQ-H-2','Demo agricultural mechanisation scheme',400000,40,current_date,'Under review') on conflict do nothing;

commit;

-- Accounts appear in Table Editor -> app_users. Password hashes are written only by Express.
-- First register through the custom backend, then promote by exact email in SQL Editor:
-- UPDATE public.app_users SET role='admin',updated_at=now() WHERE lower(email)=lower('YOUR-EMAIL');
-- UPDATE public.app_users SET role='staff',updated_at=now() WHERE lower(email)=lower('STAFF-EMAIL');
-- Link a customer explicitly:
-- UPDATE public.agri_farmers SET user_id=(SELECT id FROM public.app_users WHERE lower(email)=lower('CUSTOMER-EMAIL')) WHERE id='FR-1021';
-- The new backend validates sessions before SET LOCAL ROLE agri_runtime and setting app.user_id.
-- All app_user/session tables are inaccessible to browser roles.
