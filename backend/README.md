# AgriRent backend

Express API for Supabase and local Ollama (qwen2.5-coder:7b). Requires Node 22+.

## Run

In backend/, run npm install, configure .env from .env.example, then npm run dev. API: http://127.0.0.1:3001. Do not commit .env. Uses a Supabase publishable/anon key with the signed-in user's token; no service-role key is needed.

## Database setup

Existing installation: apply supabase/004_live_operations.sql once to enable form saves. Apply 002_registration.sql and 003_auth_profile_repair.sql if those earlier migrations were not applied. Do not rerun schema.sql over existing tables.

Fresh installation: run schema.sql, seed.sql, then 004_live_operations.sql. Seed data is fictional and does not create passwords or privileged accounts. Register users via the app; assign staff/admin roles through SQL Editor. Link each customer Auth UUID to agri_farmers.user_id.

## API

- POST /api/auth/register, /api/auth/login, /api/auth/logout and GET /api/auth/me use Supabase Auth/agri_profiles.
- GET /api/workspace maps normalized agri_* records into the frontend's existing shapes. Every request validates the token and reads the current database role. Staff never receive financial collections. Customer reads remain row-policy scoped. Queries paginate instead of silently stopping at 1,000 records.
- GET /api/equipment and /api/rentals read agri_equipment and agri_bookings; both require authentication.
- POST /api/actions accepts a named operation and payload, invoking agri_apply_action in a database transaction. Database code derives owners/tariffs, enforces permissions, uses reservation exclusions and locks invoice payments.
- POST /api/integrations/whatsapp/booking is a protected server-to-server route for the WhatsApp teammate. It accepts a matched farmer ID and submits a `request` action through `agri_apply_action`. Configure `WHATSAPP_INTEGRATION_TOKEN` (32+ random characters) and `WHATSAPP_ACTOR_USER_ID` (an active staff/admin `app_users.id`) in backend/.env. Send `Authorization: Bearer <WHATSAPP_INTEGRATION_TOKEN>`.
- POST /api/chat calls local Ollama. Signed-in requests can use equipment catalog context. The chatbot is read-only and receives no private farmer/payment data.
- GET /api/health reports configuration presence and Ollama reachability, not a successful database login.

## Frontends

The main dashboard runs on port 5174. Operational modules run in frontend/ on port 5175 and receive an access token through origin-checked postMessage. No token is placed in URLs. Both read from this API; old localStorage records remain untouched and are no longer a data source. Directly opened operational modules ask users to return to the signed-in main dashboard.

## Checks and limits

Run npm test here and build both frontends. Tests mock Supabase/Ollama; production builds do not substitute for authenticated live acceptance testing. Operational writes require migration 004 and operator shifts before confirmation. User-uploaded photos, speech transcription, WhatsApp, and role-aware AI tools remain unconnected. Tokens expire and require sign-in again; refresh-token rotation is not implemented. The default API binds to loopback for local development.
