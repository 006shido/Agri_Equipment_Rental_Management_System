# AgriRent dashboard

React, TypeScript and Vite dashboard using the Monetra UI skill. Includes overview metrics, interactive revenue chart, equipment filtering, demo rental confirmation, rentals view and a local AgriAssist chat demo.

## Run locally

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. Run `npm run build` for a production bundle and `npm run preview` to preview it.

All records are sample data. Reservations live only in memory and reset on refresh. The chatbot uses local response rules; Supabase, Express, payments, FastAPI, and Flask are not connected yet. No credentials are required for this UI preview.
