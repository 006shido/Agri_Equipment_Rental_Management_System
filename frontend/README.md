# AgriFleet AI frontend

Run `npm install`, then `npm run dev` in this folder. The default URL is http://127.0.0.1:5175. Run `npm test` and `npm run build` for checks.

React 19 / JSX frontend for Dharti Agri Rentals. The original root dashboard remains available independently.

Implemented local workflows: farmer and verified-acre field creation; four-step requests; machine/operator availability checks with a fixed one-hour travel buffer; booking confirmation and job creation; actual-work approval and draft invoicing; partial/full payments; equipment and fuel records; tool checkout and reviewed settlement; maintenance tasks; breakdown notifications; invoice CSV export; workspace naming; Hindi text request review.

`src/services/store.js` owns business transitions and browser persistence under `agrifleet-v1`. Replace these functions with authenticated Express calls when integrating. Frontend checks are not authorization or transactional guarantees. No credentials are required or embedded.

Limitations: no live speech transcription, automated Hindi extraction, map/travel calculation, backend authentication, upload storage, messaging delivery, subsidy workflow, full schedule timeline, priority overrides, tariff editing, or comprehensive reporting period filters. Tool deposits are demo assumptions; they are not payment-provider transactions. The overview chart is explicitly illustrative. Records start empty so operational totals derive from saved actions. Bigha conversions are deliberately blocked until verified. Work approval is a local manager action, not a captured farmer signature. Attachments are not implemented. Keep this demo on a trusted device; localStorage is not private storage.

Automated service tests cover machine/operator overlaps, travel buffer, maintenance availability, negative meter rejection, linked job/invoice creation, partial/final payments, overpayment rejection and deposit review. Production build checks JSX bundling. Browser acceptance and responsive visual testing still required.
