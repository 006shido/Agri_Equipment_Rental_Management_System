# WhatsApp booking integration

The guided conversation is now integrated with the dashboard's staff/admin WhatsApp
tab and the shared custom-auth backend. See [complete setup](../whatsapp-integration/README.md)
for the simulator, signed Meta webhook, optional Edge relay, and migration 005.
The direct booking endpoint below remains available for trusted services.

The protected endpoint is:

```text
POST http://127.0.0.1:3001/api/integrations/whatsapp/booking
```

For a remote deployment, replace the host with the public URL of the Express server. The frontend tunnel URL is not automatically the backend URL.

Configure these values only in `backend/.env`:

```env
WHATSAPP_INTEGRATION_TOKEN=generate-a-random-token-at-least-32-characters
WHATSAPP_ACTOR_USER_ID=<active-staff-or-admin-app_users-id>
```

The WhatsApp service must send:

```http
Authorization: Bearer <WHATSAPP_INTEGRATION_TOKEN>
Content-Type: application/json
```

Example body:

```json
{
  "farmerId": "FR-...",
  "equipmentId": "EQ-...",
  "start": "2026-12-20T09:00:00+05:30",
  "end": "2026-12-20T11:00:00+05:30",
  "units": 2
}
```

On success, the route returns HTTP `201` and calls `agri_apply_action('request', payload)` in the same transaction path as the dashboard. The database validates that the farmer exists, the equipment exists, the tariff is active, the units are positive, and the actor has staff/admin access. It does not confirm a reservation automatically; it creates a new request for staff review.

Never put the integration token in React, a WhatsApp message, a public URL, or Git. Rotate it if it is exposed.
