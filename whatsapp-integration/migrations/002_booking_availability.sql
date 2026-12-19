-- Optional reservation contract. Coordinate with the owner of the shared schema first.
-- No equipment is seeded. Map existing fleet data into wa_booking.equipment or adapt
-- this function to the shared fleet tables before deployment.
begin;
create schema if not exists wa_booking;
revoke all on schema wa_booking from public, anon, authenticated;
grant usage on schema wa_booking to service_role;

create table if not exists wa_booking.equipment (
  id text primary key,
  equipment_type text not null,
  rate numeric(12,2) not null check (rate >= 0),
  unit text not null check (unit in ('acre','hour','day')),
  status text not null default 'available' check (status in ('available','maintenance','unavailable')),
  issue text
);
create table if not exists wa_booking.reservations (
  id uuid primary key default gen_random_uuid(),
  request_key text unique,
  farmer_ref text,
  equipment_id text not null references wa_booking.equipment(id),
  booking_date date not null,
  kind text not null check (kind in ('booking','maintenance')),
  status text not null check (status in ('confirmed','cancelled')),
  quantity numeric check (quantity > 0),
  amount numeric(14,2),
  reason text,
  created_at timestamptz not null default now(),
  check (kind <> 'booking' or (request_key is not null and farmer_ref is not null and quantity is not null and amount is not null))
);
-- One active booking or maintenance block per machine per day.
create unique index if not exists one_active_equipment_day
  on wa_booking.reservations(equipment_id, booking_date) where status = 'confirmed';
alter table wa_booking.equipment enable row level security;
alter table wa_booking.reservations enable row level security;
revoke all on all tables in schema wa_booking from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema wa_booking to service_role;

create or replace function public.reserve_whatsapp_equipment(
  p_request_key text, p_farmer_ref text, p_type text, p_date date, p_quantity numeric
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, wa_booking
as $$
declare
  m wa_booking.equipment%rowtype;
  prior wa_booking.reservations%rowtype;
  block_kind text;
  block_reason text;
  issues jsonb := '[]'::jsonb;
  result_id uuid;
begin
  if p_request_key is null or btrim(p_request_key) = '' or length(p_request_key) > 200
    or p_farmer_ref is null or btrim(p_farmer_ref) = '' or p_type is null or btrim(p_type) = ''
    or p_date is null or p_date < (now() at time zone 'Asia/Kolkata')::date
    or p_quantity is null or p_quantity <= 0 or p_quantity > 1000
    or p_quantity = 'NaN'::numeric then
    return jsonb_build_object('status','invalid_request');
  end if;
  -- Serialize retries of the same request, then requests for this equipment type.
  perform pg_advisory_xact_lock(hashtextextended('wa-request:' || p_request_key, 0));
  select * into prior from wa_booking.reservations where request_key = p_request_key;
  if found then
    if prior.farmer_ref <> p_farmer_ref or prior.booking_date <> p_date or prior.quantity <> p_quantity
      or not exists (select 1 from wa_booking.equipment e where e.id = prior.equipment_id and e.equipment_type = p_type) then
      return jsonb_build_object('status','request_key_conflict');
    end if;
    if prior.status <> 'confirmed' then return jsonb_build_object('status','cancelled'); end if;
    return jsonb_build_object('status','confirmed','id',prior.id,'equipment_id',prior.equipment_id,
      'date',prior.booking_date,'amount',prior.amount);
  end if;
  perform pg_advisory_xact_lock(hashtextextended('wa-type:' || p_type, 0));
  for m in select * from wa_booking.equipment where equipment_type = p_type order by id for update loop
    if m.status <> 'available' then
      issues := issues || jsonb_build_array(jsonb_build_object('equipment_id',m.id,'reason',m.status,'detail',m.issue));
      continue;
    end if;
    select kind, reason into block_kind, block_reason from wa_booking.reservations
      where equipment_id = m.id and booking_date = p_date and status = 'confirmed';
    if found then
      issues := issues || jsonb_build_array(jsonb_build_object('equipment_id',m.id,
        'reason',case when block_kind = 'maintenance' then 'maintenance' else 'date_conflict' end,
        'date',p_date,'detail',block_reason));
      continue;
    end if;
    -- The unique index also protects against concurrent maintenance inserts.
    insert into wa_booking.reservations(request_key,farmer_ref,equipment_id,booking_date,kind,status,quantity,amount)
      values(p_request_key,p_farmer_ref,m.id,p_date,'booking','confirmed',p_quantity,round(p_quantity * m.rate,2))
      on conflict (equipment_id,booking_date) where status = 'confirmed' do nothing
      returning id into result_id;
    if result_id is null then
      issues := issues || jsonb_build_array(jsonb_build_object('equipment_id',m.id,'reason','date_conflict','date',p_date));
      continue;
    end if;
    return jsonb_build_object('status','confirmed','id',result_id,'equipment_id',m.id,
      'date',p_date,'amount',round(p_quantity * m.rate,2));
  end loop;
  return jsonb_build_object('status','unavailable','date',p_date,'issues',issues);
end;
$$;
revoke all on function public.reserve_whatsapp_equipment(text,text,text,date,numeric) from public, anon, authenticated;
grant execute on function public.reserve_whatsapp_equipment(text,text,text,date,numeric) to service_role;
commit;
