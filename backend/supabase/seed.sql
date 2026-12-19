-- Fictional demo data only. Run AFTER schema.sql. Re-running does not overwrite rows.
-- No login passwords or privileged users are created here.
begin;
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
