-- Run ONLY this migration if schema.sql has already been installed.
-- Existing profiles, roles, records, and indexes remain unchanged.
begin;
create or replace function public.agri_new_user() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.agri_profiles(id,display_name,phone,role)
 values(new.id,left(trim(coalesce(new.raw_user_meta_data->>'display_name','')),100),
 case when new.raw_user_meta_data->>'phone' ~ '^[0-9]{10}$' then new.raw_user_meta_data->>'phone' else null end,'customer');
 return new;
end $$;
revoke all on function public.agri_new_user() from public;
commit;
