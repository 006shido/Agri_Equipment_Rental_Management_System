-- Apply once AFTER schema.sql. Adds atomic adapters; never resets seeded records.
begin;
create or replace function public.agri_apply_action(operation text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();r text:=public.agri_role();key text;village text;f text;t public.agri_tariffs;b public.agri_bookings;j public.agri_jobs;e public.agri_equipment;tool public.agri_tool_checkouts;units numeric;deductions numeric;late_days integer;amount numeric;start_time timestamptz;end_time timestamptz;begin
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
grant execute on function public.agri_apply_action(text,jsonb) to authenticated;
commit;
