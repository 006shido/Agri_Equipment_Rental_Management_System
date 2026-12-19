create table if not exists public.agri_payment_proofs (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.app_users(id),
 booking_id text not null references public.agri_bookings(id),
 reference text not null check(length(reference) between 6 and 80),
 mime text not null check(mime in ('image/png','image/jpeg')),
 proof bytea not null check(octet_length(proof) between 8 and 2097152),
 status text not null default 'Awaiting verification',
 created_at timestamptz not null default now(),
 unique(user_id,reference)
);
create index if not exists agri_payment_proofs_booking_idx on public.agri_payment_proofs(booking_id);
create index if not exists agri_payment_proofs_user_idx on public.agri_payment_proofs(user_id,created_at desc);
alter table public.agri_payment_proofs enable row level security;
revoke all on public.agri_payment_proofs from public,anon,authenticated,agri_runtime;
