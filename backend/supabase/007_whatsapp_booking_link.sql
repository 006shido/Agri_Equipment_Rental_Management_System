begin;
alter table public.agri_whatsapp_guest_requests add column if not exists booking_id text references public.agri_bookings(id);
create unique index if not exists agri_wa_guest_booking_link_idx on public.agri_whatsapp_guest_requests(booking_id) where booking_id is not null;
commit;
