# AgriFleet operational screens

Run npm install and npm run dev in this folder (port 5175). Open the main dashboard on port 5174 and sign in with Supabase; navigate from its sidebar to load these modules.

src/services/remote.js receives the session from the host with an origin-checked message, loads /api/workspace and persists form actions through /api/actions. No database secret is embedded and no token is sent in a URL. The role returned by the backend controls navigation. The query-string role is not trusted.

The old store.js remains for domain calculations, legacy fixture exports and tests, but the screens do not call its localStorage load/save functions. Existing browser records are preserved and not imported automatically. Supabase failures show errors rather than silently loading local fixtures.

Run ../backend/supabase/004_live_operations.sql to install saving after schema/seed setup. All accepted changes reload the persisted database response. Payments, job approval, equipment creation and settings require admin access. Seeded booking requests need configured operator shifts before confirmation. Villages must already be configured before adding a farmer.

Run npm test and npm run build. Tests cover domain calculations; backend tests cover mapping and authorization boundaries. Browser visual/accessibility and live multi-user database acceptance checks remain necessary. Speech, photos, automated messaging and full calendar scheduling are not connected.
