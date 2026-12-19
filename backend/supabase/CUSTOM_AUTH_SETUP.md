# Complete custom login SQL

Run all of **schema_custom_auth_full.sql** as one query in Supabase SQL Editor. It includes account/session tables, all business tables, indexes, permissions, business operations and mock seed data. Do not run the old schema.sql or migrations 002–004 afterward.

The script preserves existing agri_* records. Existing profile IDs are retained as disabled app_users entries with migration-placeholder emails and no passwords. No auth.users records are deleted. It removes our previous signup hook and changes the profile foreign key from auth.users to app_users. Existing accounts are not automatically granted custom passwords or activated.

Then add to backend/.env:

```env
AUTH_MODE=custom
DATABASE_URL=YOUR_PRIVATE_SUPABASE_POSTGRES_CONNECTION_STRING
```

Get the server connection string from Supabase Connect (use a pooler reachable by your laptop). Never put it or its password in frontend code/chat. Use normal TLS certificate verification; set DATABASE_SSL_CA to trusted PEM if necessary. The publishable/anon key cannot access password hashes and is not used for custom authentication.

Restart Express, register your own account, then promote that exact account via SQL Editor:

```sql
update public.app_users set role='admin',updated_at=now()
where lower(email)=lower('YOUR-REGISTERED-EMAIL');
```

Staff accounts are also registered as customers first, then promoted with role='staff'. Sign out/in after role changes. To link customer history:

```sql
update public.agri_farmers
set user_id=(select id from public.app_users where lower(email)=lower('CUSTOMER-EMAIL'))
where id='FR-1021';
```

Passwords are hashed with bcrypt by Express, never stored as plaintext or hardcoded in SQL. Login creates a random expiring opaque session; only the SHA-256 digest is stored. Logout revokes it. The server verifies sessions, then runs business transactions as the NOLOGIN agri_runtime role with a transaction-local user context. Row policies and functions enforce permissions. Browser roles cannot read credentials or issue sessions.

This mode does not use Supabase Auth verification emails, so there is no Auth email quota dependency. Email ownership verification and password recovery are not implemented. Existing disabled identities need deliberate owner-assisted credential provisioning; public signup must not take them over. Old role assignments and linked data remain preserved until explicitly migrated.

Syntax parsing and mocked backend tests are available; live testing requires running the SQL and configuring DATABASE_URL. No remote migration is performed automatically.
