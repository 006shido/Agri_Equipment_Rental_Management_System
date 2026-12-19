# AgriRent / AgriFleet

Agricultural equipment rental dashboard for Dharti Agri Rentals, with Supabase authentication/data and a local Ollama chatbot.

Start these development services in separate terminals:

- Root: npm install, then npm run dev -- --port 5174
- backend/: npm install, configure .env, then npm run dev (port 3001)
- frontend/: npm install, then npm run dev (port 5175, embedded operational screens)

Open http://127.0.0.1:5174 and log in. The live dashboard loads seeded agri_* records from Supabase. Customer records are scoped by database policies; staff/admin permissions are checked in the backend and SQL functions. Browser-only demo role access is no longer offered.

See backend/supabase/SETUP.md for schema/seed setup. Existing databases require 004_live_operations.sql to enable form saves; do not reset the schema. Old local demo data is preserved on the device but is not loaded by the live screens.

AgriAssist uses local Ollama qwen2.5-coder:7b. It is read-only, not an autonomous booking or payment agent. Staff and administrators can use the WhatsApp tab for guided conversations that create shared booking requests. See [WhatsApp setup](whatsapp-integration/README.md) for Meta credentials, webhook deployment, and the additive database migration. Speech and private photo upload UI remain unconnected.

Verification: npm run build, npm --prefix frontend run build, npm --prefix frontend test, npm --prefix backend test. No remote database migration runs automatically when starting the server.
