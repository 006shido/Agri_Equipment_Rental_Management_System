begin;
alter table public.agri_payment_proofs add column if not exists verified_by uuid references public.app_users(id);
alter table public.agri_payment_proofs add column if not exists verified_at timestamptz;
alter table public.agri_payment_proofs add column if not exists verified_amount numeric(14,2) check(verified_amount>0);
alter table public.agri_payment_proofs add column if not exists verification_note text;
create unique index if not exists agri_verified_upi_reference_idx on public.agri_payment_proofs(lower(trim(reference))) where status='Verified';
commit;
