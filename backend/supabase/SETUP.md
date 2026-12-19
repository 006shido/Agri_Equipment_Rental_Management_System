# Supabase setup: full indexed schema

## Live data adapter update

Run `004_live_operations.sql` once after the schema. The dashboard and embedded modules now read `/api/workspace`, which loads the seeded `agri_*` tables with the signed-in user's token. Mutations call `/api/actions` and the transactional `agri_apply_action` RPC. LocalStorage fixtures are no longer read or written by these screens; old local data remains on the device and is not auto-imported. Seed records appear after a real Supabase login. Customer records require linking their Auth UUID to `agri_farmers.user_id`.

The host shares the access token with the embedded module through an origin-checked `postMessage`, never the URL. Directly opened modules require returning to the signed-in host dashboard. Defaults expect ports 5174 and 5175 on 127.0.0.1. Configure `VITE_PARENT_ORIGINS` on the embedded frontend when changing host origins.

Staff cannot approve work, record payments, add equipment or edit workspace settings; these actions are enforced as admin-only in the database even when a form is accessible. Configure operator shifts before confirming bookings. No operator shifts are invented by the data adapter. Failed saves display an error and do not update the displayed records.

## Registration update

For installations created before the login repair, run `003_auth_profile_repair.sql` once. This adds a self-profile repair function used only after Supabase has authenticated the user. It cannot promote roles or change existing profiles. Password/verification errors now display explicit messages instead of a generic database error. No database policy changes are needed merely to resolve an incorrect password or unconfirmed email.

The login screen now has a Register tab for customer signup. New accounts use Supabase Auth and automatically receive an `agri_profiles` customer row with name and phone. Passwords are never written to application tables. Staff/admin roles must still be assigned through SQL Editor.

- Fresh database: run the current `schema.sql`, then `seed.sql`. The registration trigger is included.
- Schema already installed: run only `002_registration.sql`. Do not rerun the full schema or reset seed data.
- Configure Supabase Authentication email confirmation and Site URL/redirect settings for your frontend. The register page asks users to check email and return to Log in; it does not claim verification or auto-login.
- Backend login/profile routes now read `agri_profiles`. The remaining operational routes still need the full-schema adapter migration described below.
- Restart the Express server after code/environment changes. Registration/login require Supabase credentials; the separate demo button continues to provide clearly labeled sample access.

1. Create or choose a Supabase project. Back up any existing database before applying new migrations.
2. Run **schema.sql once** in SQL Editor. It uses `agri_` table prefixes and does not drop existing tables. It is the intended FULL schema; the old minimal equipment/rental API currently still targets the old table names and must be migrated before live data works.
3. Run **seed.sql** to add fictional farmers, saved fields, the 19-machine/tool demo fleet, 10 operators, verified acres, tariffs, booking requests, maintenance, parts and a subsidy example. Inserts use `ON CONFLICT DO NOTHING`; they never reset your records. User-facing data will live in PostgreSQL after the API/frontend adapters are connected.
4. Create accounts in **Authentication → Users** with your chosen emails/passwords. The database trigger creates customer profiles automatically. Passwords stay in Supabase Auth, never application tables or seed files.
5. Promote the intended staff/admin by Auth UUID using SQL Editor:

```sql
update public.agri_profiles set role='admin',display_name='Dharti Admin' where id='YOUR-ADMIN-AUTH-UUID';
update public.agri_profiles set role='staff',display_name='Dharti Staff' where id='YOUR-STAFF-AUTH-UUID';
update public.agri_farmers set user_id='YOUR-CUSTOMER-AUTH-UUID' where id='FR-1021';
```

Do not choose a role in browser metadata. Customers can read only their linked farmer/field/booking/invoice/payment/tool records. Staff can read operational records; finance/subsidy details are admin-only except customers' own invoices/payments. Catalog data is visible to authenticated users. Direct financial and reservation writes are denied: transactional functions enforce roles and prevent duplicate/overlapping writes.

6. Provide the project URL and publishable/anon key locally in `backend/.env`. A service-role key is NOT needed for normal user requests.

## Indexes

Primary keys and UNIQUE constraints automatically create B-tree indexes. Explicit indexes cover farmer phone/village lookup, field ownership, booking history/queue, machine/operator schedules, fuel histories, tool due dates, maintenance, invoices, payments, subsidies and notifications. Partial indexes focus on pending/overdue records. GiST exclusion indexes prevent overlapping active machine and operator reservations. A unique partial index prevents a tool being checked out twice. Not every column is indexed: extra indexes cost storage and write time.

Inspect installed indexes with:

```sql
select tablename,indexname,indexdef from pg_indexes
where schemaname='public' and tablename like 'agri\_%' escape '\'
order by tablename,indexname;
```

## Important integration boundaries

- These files do not migrate browser localStorage or overwrite local data. Export any local records before a later deliberate import.
- The initial backend currently uses `profiles`, `equipment`, `rentals` and `request_rental`. The full schema uses `agri_profiles`, `agri_equipment`, `agri_bookings`, etc. Updating the adapters and replacing demo role selection remain necessary before saying the live app is connected.
- Booking confirmation and payment RPCs are included. Request creation, job approval/invoice issuance, inventory usage, tool settlement and breakdown workflows still require transactional API/RPC adapters. Direct writes are intentionally not granted to these sensitive tables.
- Record operator shifts before confirming assignments. Confirmation includes the chosen travel buffer and checks the entire shift.
- Tax defaults to zero as a configurable demo value, not a legal determination.
- Private storage paths begin with the uploader's Auth UUID, e.g. `USER-UUID/jobs/photo.jpg`. No public farmer documents.
- SQL must be executed against Supabase PostgreSQL to verify extensions, policies and RPC behavior. Local syntax parsing alone does not verify these.
