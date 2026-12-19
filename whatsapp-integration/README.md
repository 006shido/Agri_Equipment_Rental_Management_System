# WhatsApp integration

Local preparation for the shared Supabase project. Coordinate the schema with the dashboard/backend owner before applying the migration.

## Scope

The webhook verifies Meta requests, records incoming messages, and sends a Hindi acknowledgement for text messages. It stores audio metadata for later processing. It does not yet transcribe audio, create bookings, or create Supabase Auth sessions.

## Setup when ready

1. Create a Meta developer app with WhatsApp and use its test number. Add your test recipient in API Setup.
2. Obtain the phone number ID, access token and app secret. Choose a random webhook verify token.
3. In the shared Supabase project, review and run the SQL migration. Copy the function into the project's `supabase/functions/whatsapp-webhook/` directory.
4. Set `WA_TOKEN`, `WA_PHONE_NUMBER_ID`, `WA_APP_SECRET` and `WA_VERIFY_TOKEN` as Edge Function secrets. Keep them out of Git and frontend code.
5. Link the CLI to the shared project and deploy with `supabase functions deploy whatsapp-webhook --no-verify-jwt`.
6. Configure Meta's webhook callback to `https://<project-ref>.supabase.co/functions/v1/whatsapp-webhook`, using the same verify token. Subscribe to the messages field and ensure the app is subscribed to the WhatsApp business account.
7. Send a text from the test recipient and check the message log and Hindi reply.

## Integration boundary

The WhatsApp sender number is a channel identifier. Link it to the shared farmer record after a suitable enrollment process. The frontend team should own farmer login and authorization. Do not grant browser access to the WhatsApp message table by default.

Before production, add a durable processing queue with retries, delivery status tracking, rate limits, consent and retention rules, and audio download/transcription. The demo handler acknowledges duplicate incoming messages without resending replies. A failed outbound reply requires manual retry.

Additional required secret: WA_GRAPH_VERSION. Set it to a supported Graph API version shown in your Meta API setup, including the leading v (for example, vXX.X).
