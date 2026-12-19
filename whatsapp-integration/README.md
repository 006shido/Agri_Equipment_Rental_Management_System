# WhatsApp integration — connected to AgriRent

Staff and administrators have a **WhatsApp** tab in the main dashboard. The
guided Hindi conversation and English/Hindi request parser use existing
Supabase farmers, equipment, tariffs and booking requests.

The main login page has a customer WhatsApp card opening `/whatsapp` directly,
without account login. Visitors see only their own conversation, enter their name
and mobile number, and submit a rental inquiry for staff review. No farmer selector,
account lookup, or staff controls are exposed. Contact information is self-reported;
guest requests never modify an existing customer's bookings or identity.

Run `npm run setup:whatsapp` to apply migrations 005, 006 and 007. Staff and admins
see existing and new guest requests in **Bookings → WhatsApp booking requests**.
Choose **Review request**, verify the visitor's contact details, select the correct
farmer, and create a linked New booking. Confirm its schedule through the usual
booking controls. Conversion is transactional and repeated submissions return the
same booking. Guest chat uses a separate random
conversation token, stored in the current browser tab, and expires after 12 hours.

Public endpoints: `POST /api/public/whatsapp/session` starts a conversation;
`GET/POST /api/public/whatsapp/messages` loads/sends messages for that conversation
using the `X-WhatsApp-Session` header. Neither endpoint requires an app account.

## Database

Run `npm run setup:whatsapp` from backend, or execute
`backend/supabase/005_whatsapp_integration.sql` after the custom-auth schema.
It adds private indexed conversation/event tables. It has already been applied
to the currently configured project.

Do not apply the prototype's `migrations/002_booking_availability.sql`: it
creates a separate fleet. The integrated version uses
`agri_apply_action('request', ...)` and existing scheduling rules.

## Dashboard testing

Sign in as staff/admin → WhatsApp → select a farmer → send `hi`, `1`,
a village, acreage, a future date in DD MM YYYY format, then `YES`.

YES creates a real **New** request in Bookings. Staff review and confirm the
schedule. No actual WhatsApp messages are sent from the simulator.
`cancel` clears only the unfinished conversation.

Rates come from current tariffs. Confirmed jobs and equipment status are checked
again at confirmation. Acre-based requests propose 09:00–17:00 IST for review;
hourly requests propose 09:00 IST plus requested hours, maximum 15 per day.
Acreage is never converted into hours.

## Real WhatsApp

Copy `backend/whatsapp.env.example` values into backend secrets:
WA_TOKEN, WA_PHONE_NUMBER_ID, WA_APP_SECRET, WA_VERIFY_TOKEN, WA_GRAPH_VERSION
and WHATSAPP_ACTOR_USER_ID (an active staff/admin app_users.id). Obtain the
supported Graph version and credentials from Meta's WhatsApp API setup.

Configure Meta's callback with your public Express origin:

```text
https://YOUR-EXPRESS-HOST/api/integrations/whatsapp/webhook
```

Use the same verify token and subscribe to messages. The sender's Indian mobile
number must match exactly one existing farmer. Text messages use the same live
booking workflow as the dashboard simulator.

The public customer web chat also supports microphone dictation through local
Whisper (English, Hindi, Hinglish) and rental help through local Ollama. See
[local voice and AI setup](../backend/speech/README.md). Dictation is reviewed in
the message box before sending. This is browser recording, not transcription of
incoming Meta voice-note messages.

The server verifies the original Meta signature and persists conversations.
Repeated message IDs do not create another booking. Failed replies are retried
on webhook redelivery. Audio transcription, a production queue, scheduled retries
and delivery-status callbacks are not implemented.

## Optional Supabase Edge callback

`functions/whatsapp-webhook/index.ts` now forwards the original body, signature
and verification query to Express. Configure its BACKEND_URL secret with your
public backend origin, then deploy with JWT verification disabled for Meta.
The relay needs no Supabase service-role key. Use either this callback or the
direct Express callback.

## Endpoints

- GET /api/integrations/whatsapp/state — staff/admin login.
- POST /api/integrations/whatsapp/simulate — staff/admin login;
  JSON `{id, farmerId, text}`.
- GET/POST /api/integrations/whatsapp/webhook — Meta verification/signature.
- POST /api/integrations/whatsapp/message — optional trusted service;
  bearer WHATSAPP_INTEGRATION_TOKEN, JSON `{id, from, text}`.
- POST /api/integrations/whatsapp/booking — existing protected booking endpoint.
- POST /api/integrations/whatsapp/requests/:id/booking — staff/admin login;
  JSON `{farmerId}` converts a reviewed guest request into a linked New booking.

Use the original WhatsApp message ID for id in message relays. Integration tokens
are never returned to browsers. Customer sessions cannot access staff routes.
The old local-demo server remains a separate synthetic demo; do not run it on
port 3001 alongside Express.
