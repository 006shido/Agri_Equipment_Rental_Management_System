# Local role testing

`npm run dev` uses dev.js to enable local test-login controls in development. `npm start` does not enable them. Production mode always denies the shortcut. Set DEV_TEST_LOGIN=false to disable the development feature too.

Provision dedicated database identities with `npm run setup:test-users` after configuring the custom schema and DATABASE_URL. The script creates `test-customer@agrirent.invalid`, `test-staff@agrirent.invalid`, and `test-admin@agrirent.invalid`, marks them as test-only, and gives them generated password hashes. It does not print passwords, reset existing accounts, or promote normal users. The customer is linked to a separate fictional TEST-FARMER record, never another person's existing history.

The three buttons call a loopback-only endpoint. It looks up exactly the reserved test account and issues a real expiring session with the database role. Origins, Host, local peer address and development configuration are checked; a requested arbitrary user ID is ignored. Test admin actions affect this connected database, so use them only against a test project.

`node scripts/smoke-local.js --chat` checks all three roles and one real Ollama answer, then revokes the temporary sessions. It prints only counts and the chatbot response, never session tokens.

`node --env-file=.env scripts/check-connections.js` diagnoses configuration without printing credentials. The chatbot now receives authorized equipment, tariff units and booking summaries. PostgreSQL Date objects are normalized by the mapper to avoid the prior workspace crash. Browser chat supports stopping/retrying requests.
