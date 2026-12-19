-- Existing installations: safe login profile repair. Does not change existing roles.
begin;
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
