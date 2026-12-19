-- AgriFleet / Dharti Agri Rentals — Supabase PostgreSQL schema, version 1.
-- Run ONCE in the Supabase SQL editor. No DROP/TRUNCATE or deletion of existing data.
-- All application tables use agri_ prefixes to coexist with older application tables.
-- This is the full application schema. Apply incremental migrations if already installed.
begin;
create extension if not exists btree_gist;

create table public.agri_profiles (
 id uuid primary key references auth.users(id) on delete restrict,
 display_name text not null default '',
 role text not null default 'customer' check(role in ('customer','staff','admin')),
 phone text, created_at timestamptz not null default now()
);
create function public.agri_role() returns text language sql stable security definer set search_path='' as $$
 select role from public.agri_profiles where id=auth.uid()
$$;
revoke all on function public.agri_role() from public;
grant execute on function public.agri_role() to authenticated;
create function public.agri_new_user() returns trigger language plpgsql security definer set search_path='' as $$
begin
 -- Never trust user-supplied role metadata.
 insert into public.agri_profiles(id,display_name,phone,role)
 values(new.id,left(trim(coalesce(new.raw_user_meta_data->>'display_name','')),100),
 case when new.raw_user_meta_data->>'phone' ~ '^[0-9]{10}$' then new.raw_user_meta_data->>'phone' else null end,'customer');
 return new;
end $$;
create trigger agri_auth_user_created after insert on auth.users for each row execute function public.agri_new_user();
revoke all on function public.agri_new_user() from public;
-- Backfill existing Auth users without changing any existing role.
insert into public.agri_profiles(id,display_name) select id,coalesce(raw_user_meta_data->>'display_name','') from auth.users on conflict(id) do nothing;

create table public.agri_villages (
 id text primary key, name text not null unique, acres_per_bigha numeric(12,6) check(acres_per_bigha>0),
 conversion_verified_at timestamptz, conversion_verified_by uuid references public.agri_profiles(id),
 check ((acres_per_bigha is null and conversion_verified_at is null) or (acres_per_bigha is not null and conversion_verified_at is not null))
);
create table public.agri_farmers (
 id text primary key, user_id uuid unique references public.agri_profiles(id), name text not null,
 phone text not null check(phone ~ '^[0-9]{10}$'), village_id text not null references public.agri_villages(id),
 language text not null default 'Hindi', created_at timestamptz not null default now()
);
-- Phone is indexed but NOT unique: families can share a phone.
create index agri_farmers_phone_idx on public.agri_farmers(phone);
create index agri_farmers_village_name_idx on public.agri_farmers(village_id,name);
create table public.agri_fields (
 id text primary key, farmer_id text not null references public.agri_farmers(id),name text not null,crop text,
 original_area numeric(12,4) not null check(original_area>0),original_unit text not null check(original_unit in ('acres','bigha')),
 verified_acres numeric(12,4) check(verified_acres>0),verified_at timestamptz,landmark text,
 check((verified_acres is null and verified_at is null) or (verified_acres is not null and verified_at is not null)),
 unique(id,farmer_id)
);
create index agri_fields_farmer_idx on public.agri_fields(farmer_id);
create table public.agri_equipment (
 id text primary key,name text not null,type text not null check(type in ('Tractor','Seed Drill','Harvester','Straw Reaper','Small Tools')),
 status text not null default 'Available' check(status in ('Available','Reserved','On assignment','Service due','Under maintenance','Breakdown','Inactive')),
 location text not null default 'Indore',hours numeric(12,2) not null default 0 check(hours>=0),
 next_service_hours numeric(12,2) check(next_service_hours>=0),daily_rate numeric(12,2) check(daily_rate>=0),
 created_at timestamptz not null default now()
);
create index agri_equipment_type_status_idx on public.agri_equipment(type,status);
create index agri_equipment_service_idx on public.agri_equipment(next_service_hours) where status in ('Service due','Under maintenance','Breakdown');
create table public.agri_operators (
 id text primary key,user_id uuid unique references public.agri_profiles(id),name text not null,phone text,active boolean not null default true
);
create table public.agri_shifts (
 id uuid primary key default gen_random_uuid(),operator_id text not null references public.agri_operators(id),
 starts_at timestamptz not null,ends_at timestamptz not null,check(ends_at>starts_at),
 exclude using gist(operator_id with =,tstzrange(starts_at,ends_at,'[)') with &&)
);
create table public.agri_tariffs (
 id text primary key,equipment_type text not null,billing_unit text not null check(billing_unit in ('hour','acre','day')),
 rate numeric(12,2) not null check(rate>=0),deposit numeric(12,2) not null default 0 check(deposit>=0),
 effective_from date not null,unique(equipment_type,effective_from)
);
create table public.agri_bookings (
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
create index agri_bookings_farmer_created_idx on public.agri_bookings(farmer_id,created_at desc);
create index agri_bookings_queue_idx on public.agri_bookings(created_at) where status in ('New','In review','Waitlisted');
create index agri_bookings_equipment_start_idx on public.agri_bookings(equipment_id,scheduled_start);
create index agri_bookings_operator_start_idx on public.agri_bookings(operator_id,scheduled_start);
create index agri_bookings_field_idx on public.agri_bookings(field_id);
create index agri_bookings_tariff_idx on public.agri_bookings(tariff_id);
create table public.agri_reservations (
 id uuid primary key default gen_random_uuid(),booking_id text not null unique references public.agri_bookings(id),
 equipment_id text not null references public.agri_equipment(id),operator_id text references public.agri_operators(id),
 starts_at timestamptz not null,ends_at timestamptz not null,reserved_until timestamptz not null,active boolean not null default true,
 check(ends_at>starts_at),check(reserved_until>=ends_at),
 exclude using gist(equipment_id with =,tstzrange(starts_at,reserved_until,'[)') with &&) where(active),
 exclude using gist(operator_id with =,tstzrange(starts_at,reserved_until,'[)') with &&) where(active and operator_id is not null)
);
create table public.agri_booking_history (
 id bigint generated always as identity primary key,booking_id text not null references public.agri_bookings(id),
 actor_id uuid references public.agri_profiles(id),event text not null,reason text,created_at timestamptz not null default now()
);
create index agri_booking_history_idx on public.agri_booking_history(booking_id,created_at);
create table public.agri_jobs (
 id text primary key,booking_id text not null unique references public.agri_bookings(id),
 status text not null default 'Assigned' check(status in ('Assigned','In progress','Awaiting approval','Disputed','Completed')),
 start_meter numeric(12,2) check(start_meter>=0),end_meter numeric(12,2),actual_acres numeric(12,4) check(actual_acres>=0),
 operating_hours numeric(12,2) generated always as(end_meter-start_meter) stored,
 photo_path text,notes text,farmer_confirmed_at timestamptz,approved_by uuid references public.agri_profiles(id),approved_at timestamptz,
 check(end_meter is null or (start_meter is not null and end_meter>=start_meter)),
 check(status<>'Completed' or (approved_at is not null and approved_by is not null))
);
create index agri_jobs_pending_idx on public.agri_jobs(status) where status<>'Completed';
create table public.agri_fuel (
 id uuid primary key default gen_random_uuid(),equipment_id text not null references public.agri_equipment(id),
 job_id text references public.agri_jobs(id),litres numeric(10,3) not null check(litres>0),price_per_litre numeric(10,2) not null check(price_per_litre>0),
 total numeric(14,2) generated always as(round(litres*price_per_litre,2)) stored,
 filled_by uuid references public.agri_profiles(id),recorded_at timestamptz not null default now(),receipt_path text,notes text
);
create index agri_fuel_equipment_date_idx on public.agri_fuel(equipment_id,recorded_at desc);
create index agri_fuel_job_idx on public.agri_fuel(job_id);
create table public.agri_tool_checkouts (
 id text primary key,equipment_id text not null references public.agri_equipment(id),farmer_id text not null references public.agri_farmers(id),
 checked_out_at timestamptz not null,due_at timestamptz not null,returned_at timestamptz,
 daily_rate numeric(12,2) not null check(daily_rate>=0),deposit_received numeric(12,2) not null check(deposit_received>=0),
 checkout_condition text not null,return_condition text,damage_description text,photo_path text,
 late_fee numeric(12,2) not null default 0 check(late_fee>=0),damage_deduction numeric(12,2) not null default 0 check(damage_deduction>=0),
 refund numeric(12,2) check(refund>=0),status text not null default 'Checked out' check(status in ('Checked out','Review required','Returned','Settled')),
 check(due_at>checked_out_at),check(returned_at is null or returned_at>=checked_out_at),
 check(status<>'Settled' or (refund is not null and returned_at is not null and late_fee+damage_deduction<=deposit_received and refund=deposit_received-late_fee-damage_deduction))
);
create unique index agri_tools_one_checkout_idx on public.agri_tool_checkouts(equipment_id) where status in ('Checked out','Review required');
create index agri_tools_farmer_idx on public.agri_tool_checkouts(farmer_id,checked_out_at desc);
create index agri_tools_due_idx on public.agri_tool_checkouts(due_at) where returned_at is null;
create table public.agri_maintenance (
 id text primary key,equipment_id text not null references public.agri_equipment(id),issue text not null,mechanic text,
 status text not null default 'Due soon' check(status in ('Due soon','Overdue','In progress','Completed')),
 priority text not null default 'Normal' check(priority in ('Normal','High','Breakdown')),
 due_at timestamptz,service_threshold numeric(12,2),estimated_cost numeric(12,2) check(estimated_cost>=0),actual_cost numeric(12,2) check(actual_cost>=0),
 completed_at timestamptz,notes text,created_at timestamptz not null default now()
);
create index agri_maintenance_machine_idx on public.agri_maintenance(equipment_id,created_at desc);
create index agri_maintenance_due_idx on public.agri_maintenance(due_at) where status<>'Completed';
create table public.agri_parts(id text primary key,name text not null,compatible_type text,quantity integer not null default 0 check(quantity>=0),reorder_threshold integer not null default 0 check(reorder_threshold>=0),unit_cost numeric(12,2) not null check(unit_cost>=0));
create table public.agri_part_usage(id uuid primary key default gen_random_uuid(),maintenance_id text not null references public.agri_maintenance(id),part_id text not null references public.agri_parts(id),quantity integer not null check(quantity>0),unit_cost_snapshot numeric(12,2) not null check(unit_cost_snapshot>=0),used_at timestamptz not null default now());
create index agri_part_usage_task_idx on public.agri_part_usage(maintenance_id);
create index agri_part_usage_part_idx on public.agri_part_usage(part_id);
create table public.agri_invoices (
 id text primary key,job_id text unique references public.agri_jobs(id),farmer_id text not null references public.agri_farmers(id),
 units numeric(12,4) not null check(units>0),rate numeric(12,2) not null check(rate>=0),billing_unit text not null check(billing_unit in ('hour','acre','day')),
 tax_amount numeric(12,2) not null default 0 check(tax_amount>=0),subtotal numeric(14,2) generated always as(round(units*rate,2)) stored,
 status text not null default 'Draft' check(status in ('Draft','Issued','Partially paid','Paid','Overdue')),
 due_date date,created_at timestamptz not null default now(),unique(id,farmer_id)
);
create index agri_invoices_farmer_status_idx on public.agri_invoices(farmer_id,status);
create index agri_invoices_due_idx on public.agri_invoices(due_date) where status in ('Issued','Partially paid','Overdue');
create table public.agri_payments (
 id uuid primary key default gen_random_uuid(),invoice_id text not null references public.agri_invoices(id),
 amount numeric(14,2) not null check(amount>0),method text not null check(method in ('Cash','UPI','Bank transfer')),
 reference text,idempotency_key uuid not null unique,recorded_by uuid references public.agri_profiles(id),paid_at timestamptz not null default now()
);
create index agri_payments_invoice_date_idx on public.agri_payments(invoice_id,paid_at);
create table public.agri_subsidies (
 id text primary key,equipment_id text not null references public.agri_equipment(id),scheme text not null,claim_amount numeric(14,2) not null check(claim_amount>0),
 claimed_percentage numeric(5,2) check(claimed_percentage between 0 and 100),submitted_at date,
 status text not null default 'Submitted' check(status in ('Submitted','Under review','Approved','Received','Rejected')),document_path text
);
create index agri_subsidies_equipment_status_idx on public.agri_subsidies(equipment_id,status);
create table public.agri_notifications (
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.agri_profiles(id),category text not null,
 title text not null,message text not null,record_id text,read_at timestamptz,created_at timestamptz not null default now()
);
create index agri_notifications_user_date_idx on public.agri_notifications(user_id,created_at desc);
create index agri_notifications_unread_idx on public.agri_notifications(user_id) where read_at is null;
create table public.agri_settings(id boolean primary key default true check(id),business_name text not null,currency text not null default 'INR',timezone text not null default 'Asia/Kolkata',contact_number text,address text);

-- Ownership helpers keep customer policies short. They cannot change any data.
create function public.agri_owns_farmer(farmer text) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.agri_farmers where id=farmer and user_id=auth.uid())$$;
revoke all on function public.agri_owns_farmer(text) from public;
grant execute on function public.agri_owns_farmer(text) to authenticated;

-- Deny anonymous access by default, enable RLS on EVERY app table, grant staff/admin
-- operations only where intended. Sensitive derived/financial writes use RPCs below.
do $$declare t text;begin
 foreach t in array array['profiles','villages','farmers','fields','equipment','operators','shifts','tariffs','bookings','reservations','booking_history','jobs','fuel','tool_checkouts','maintenance','parts','part_usage','invoices','payments','subsidies','notifications','settings'] loop
 execute format('alter table public.agri_%I enable row level security',t);
 execute format('revoke all on public.agri_%I from anon,authenticated',t);
 execute format('grant select on public.agri_%I to authenticated',t);
 end loop;
 foreach t in array array['villages','equipment','tariffs','settings'] loop
 execute format('create policy catalog_read on public.agri_%I for select to authenticated using (true)',t);
 end loop;
 foreach t in array array['farmers','fields','operators','shifts','bookings','reservations','booking_history','jobs','fuel','tool_checkouts','maintenance','parts','part_usage'] loop
 execute format('create policy team_read on public.agri_%I for select to authenticated using (public.agri_role() in (''staff'',''admin''))',t);
 end loop;
 foreach t in array array['invoices','payments','subsidies'] loop
 execute format('create policy admin_read on public.agri_%I for select to authenticated using (public.agri_role() = ''admin'')',t);
 end loop;
 foreach t in array array['villages','equipment','operators','shifts','tariffs','parts','settings','subsidies'] loop
 execute format('grant insert,update on public.agri_%I to authenticated',t);
 execute format('create policy admin_write on public.agri_%I for all to authenticated using (public.agri_role()=''admin'') with check (public.agri_role()=''admin'')',t);
 end loop;
 foreach t in array array['farmers','fields','fuel','maintenance'] loop
 execute format('grant insert,update on public.agri_%I to authenticated',t);
 execute format('create policy team_write on public.agri_%I for all to authenticated using (public.agri_role() in (''staff'',''admin'')) with check (public.agri_role() in (''staff'',''admin''))',t);
 end loop;
end $$;
create policy profile_self on public.agri_profiles for select to authenticated using(id=auth.uid());
-- No INSERT/role UPDATE grant: only SQL editor/service-side administration can promote users.
grant update(display_name,phone) on public.agri_profiles to authenticated;
create policy profile_edit_self on public.agri_profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
create policy farmer_self on public.agri_farmers for select to authenticated using(user_id=auth.uid());
create policy fields_self on public.agri_fields for select to authenticated using(public.agri_owns_farmer(farmer_id));
create policy bookings_self on public.agri_bookings for select to authenticated using(public.agri_owns_farmer(farmer_id));
create policy invoices_self on public.agri_invoices for select to authenticated using(public.agri_owns_farmer(farmer_id));
create policy payments_self on public.agri_payments for select to authenticated using(exists(select 1 from public.agri_invoices i where i.id=invoice_id and public.agri_owns_farmer(i.farmer_id)));
create policy tools_self on public.agri_tool_checkouts for select to authenticated using(public.agri_owns_farmer(farmer_id));
create policy notices_self on public.agri_notifications for select to authenticated using(user_id=auth.uid());
grant update(read_at) on public.agri_notifications to authenticated;
create policy notices_mark_read on public.agri_notifications for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());

-- Confirm a queued booking atomically. GiST exclusions protect machines/operators
-- across concurrent transactions. Include a configurable nonnegative travel buffer.
create function public.agri_confirm_booking(booking_key text,machine_key text,operator_key text,start_time timestamptz,end_time timestamptz,travel_minutes integer default 60)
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
 insert into public.agri_booking_history(booking_id,actor_id,event) values(booking_key,auth.uid(),'Confirmed');return b;
end $$;
revoke all on function public.agri_confirm_booking(text,text,text,timestamptz,timestamptz,integer) from public,anon;
grant execute on function public.agri_confirm_booking(text,text,text,timestamptz,timestamptz,integer) to authenticated;

-- Invoice locking prevents concurrent overpayment; retry keys avoid duplicate receipts.
create function public.agri_record_payment(invoice_key text,payment_amount numeric,payment_method text,retry_key uuid)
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
 insert into public.agri_payments(invoice_id,amount,method,idempotency_key,recorded_by) values(invoice_key,payment_amount,payment_method,retry_key,auth.uid()) returning * into p;
 update public.agri_invoices set status=case when payment_amount=balance then 'Paid' else 'Partially paid' end where id=invoice_key;return p;
end $$;
revoke all on function public.agri_record_payment(text,numeric,text,uuid) from public,anon;
grant execute on function public.agri_record_payment(text,numeric,text,uuid) to authenticated;

-- Private bucket. Folder rule: uploads/{Auth user UUID}/... . Staff access can be
-- expanded later through explicit policies; no public URLs for farmer documents.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('agri-private','agri-private',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf']) on conflict(id) do nothing;
create policy agri_files_own_read on storage.objects for select to authenticated using(bucket_id='agri-private' and (storage.foldername(name))[1]=auth.uid()::text);
create policy agri_files_own_insert on storage.objects for insert to authenticated with check(bucket_id='agri-private' and (storage.foldername(name))[1]=auth.uid()::text);
-- Safe self-profile repair for Auth accounts created before the registration trigger.
create or replace function public.agri_ensure_profile()
returns public.agri_profiles language plpgsql security definer set search_path='' as $$
declare p public.agri_profiles;
begin
 if auth.uid() is null then raise exception 'Authentication required';end if;
 insert into public.agri_profiles(id,display_name,phone,role)
 select id,left(trim(coalesce(raw_user_meta_data->>'display_name','')),100),
 case when raw_user_meta_data->>'phone' ~ '^[0-9]{10}$' then raw_user_meta_data->>'phone' else null end,'customer'
 from auth.users where id=auth.uid() on conflict(id) do nothing;
 select * into p from public.agri_profiles where id=auth.uid();return p;
end $$;
revoke all on function public.agri_ensure_profile() from public,anon;
grant execute on function public.agri_ensure_profile() to authenticated;
commit;

-- After creating accounts through Supabase Auth, assign staff/admin via SQL editor:
-- update public.agri_profiles set role='admin' where id='AUTH-USER-UUID';
-- Link a customer to their farmer record:
-- update public.agri_farmers set user_id='AUTH-USER-UUID' where id='FR-1021';
