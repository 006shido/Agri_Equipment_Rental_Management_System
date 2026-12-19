-- Test database accounts for custom Express authentication, NOT Supabase Auth.
-- Requires schema_custom_auth_full.sql to have been installed.
-- Bcrypt hashes only; plaintext passwords are not stored here.
-- This transaction intentionally fails rather than overwrite an existing email.
begin;
do $guard$
begin
 if exists(select 1 from public.app_users where lower(trim(email)) in ('customer.demo@agrirent.test','staff.demo@agrirent.test','admin.demo@agrirent.test')) then
 raise exception 'One or more demo emails already exist. No accounts changed. Choose new test emails or deliberately reset the existing test accounts.';
 end if;
end $guard$;
insert into public.app_users(name,email,phone,password_hash,role,is_active)
values
('Demo Customer','customer.demo@agrirent.test','9000000010','$2b$12$xOgu/vH2OXMy2Zf4z1ayfeQeG5KzhmWCAdqoXYfqGxRDNonFV.6Fe','customer',true),
('Demo Staff','staff.demo@agrirent.test','9000000011','$2b$12$G/NDsMsPD2wd1bdgyOuTBuSFhBMYcQcCNcXiAqjKJ87DdT/tHCaqy','staff',true),
('Demo Admin','admin.demo@agrirent.test','9000000012','$2b$12$NEdQP.VBzR2GgQCqx95KI.9uu8dpWnJ1.JMgBi3bowuzhowFfhPP2','admin',true);

-- app_users_profile_sync automatically creates matching agri_profiles.
-- Add a distinct fictional farmer for the customer; never reassign an existing farmer.
insert into public.agri_villages(id,name) values('LOGIN-DEMO-VILLAGE','Login demo village') on conflict do nothing;
insert into public.agri_farmers(id,user_id,name,phone,village_id,language)
select 'FR-'||u.id::text,u.id,u.name,u.phone,'LOGIN-DEMO-VILLAGE','Hindi'
from public.app_users u where lower(email)='customer.demo@agrirent.test';
commit;

-- Confirm roles without showing hashes:
select name,email,role,is_active from public.app_users
where lower(email) in ('customer.demo@agrirent.test','staff.demo@agrirent.test','admin.demo@agrirent.test')
order by role;
