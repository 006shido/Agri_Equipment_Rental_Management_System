# Which SQL file to run

For the CURRENT custom database-table login design, use **schema_custom_auth_full.sql** as one complete query. It contains the full schema, indexes, operations and mock seed data. Follow CUSTOM_AUTH_SETUP.md for backend DATABASE_URL configuration and account setup.

schema.sql, seed.sql and migrations 002–004 document the previous Supabase Auth setup. Do not run them after switching to the custom schema: their grants/functions use a different identity model. They are retained as history, not required steps for custom authentication.

Running SQL does not switch the active server mode by itself. Set AUTH_MODE=custom and DATABASE_URL in backend/.env and restart Express. The old Supabase URL/publishable key is insufficient for custom password-table authentication.
