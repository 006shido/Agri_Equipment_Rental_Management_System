# Forwarded development access

Forward ONLY the main frontend port 5174. Vite proxies same-origin `/api` to the local backend on 3001 and `/operations` to the operational Vite server on 5175. Do not expose PostgreSQL or Ollama ports. Both Vite servers and the backend must be running.

The exact shared URL is configured by REMOTE_TEST_ORIGIN in backend/.env and is also used to constrain Vite allowedHosts. Restart the main Vite server after changing that origin. Browser API calls use relative paths; iframe sessions use same-origin postMessage, not URL tokens.

Shared testing requires REMOTE_TEST_LOGIN_KEY in backend/.env (minimum 16 characters). A private random value has been generated locally. Enter that passcode on the login page, then choose Customer, Staff or Admin. Share it only with trusted testers; it grants access to the dedicated test accounts, including the test admin's database actions. Do not commit or paste the key into public channels.

Test login requires development mode and is disabled by npm start/production mode or DEV_TEST_LOGIN=false. Normal account login does not require this shared test key. No account password is exposed in browser source.

Validation: `node --env-file=.env scripts/smoke-forwarding.js` checks the proxy, allowed origin, missing-key rejection, staff-scoped data and operational asset routing without logging credentials.

Dashboard reads now use one JSON aggregation query inside the same role-scoped PostgreSQL transaction, rather than one network round-trip per collection. Navigation reuses in-memory records; the refresh button or a successful save updates them. No cross-user response cache is used. Embedded screens reuse the authenticated host snapshot and return updated snapshots after saves. Reduced-motion preferences disable entrance and skeleton animations.
