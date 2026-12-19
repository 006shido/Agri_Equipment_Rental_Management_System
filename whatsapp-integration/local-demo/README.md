# Local WhatsApp booking demo

Requires Node.js 20 or newer. No Meta token, Supabase project or package installation is needed.

From this directory run:

    node server.mjs

Open http://127.0.0.1:3001. Send `hi`, `1`, a village name, an acreage, a future date in DD MM YYYY format (for example, 25 12 2026), then `YES`. The bot confirms the booking in chat. Switch demo farmers to test separate conversations. Type `cancel` to cancel an unfinished conversation.

Run tests with:

    node --test engine.test.mjs server.test.mjs

The server binds to localhost. State is stored in `.demo-state.json`, which is ignored by Git. Reset demo clears local demo messages and bookings after confirmation.

This is a simulation using synthetic farmer IDs and guided Hindi responses. It does not send real WhatsApp messages, authenticate users, transcribe voice notes, or connect to Supabase. Scheduling reserves a whole day per machine for demonstration. The production webhook remains in the parent directory and can be connected to the shared backend later.


The chat posts a synthetic WhatsApp message envelope to the local /webhook endpoint. The HTTP test exercises this endpoint and checks duplicate handling.


Open Bot setup to edit the bot name, welcome message and machine menu. Settings persist locally and apply when a new conversation starts. The choices 1, 2 and 3 correspond to seed drill, tractor and combine harvester respectively.
