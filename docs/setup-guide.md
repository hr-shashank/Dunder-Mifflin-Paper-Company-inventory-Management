# Setup guide

## 1. Configure MongoDB and secrets

Create a MongoDB replica-set database (MongoDB Atlas is suitable), copy `.env.example` to `.env`, and set:

- `MONGODB_URI`
- a unique `JWT_SECRET` of at least 32 characters
- a private `SIMULATOR_API_KEY` of at least 16 characters
- `CLIENT_URL` if the frontend is hosted separately
- optional private `OSRM_BASE_URL` for road-route alternatives; without it the map shows a non-navigable local reference
- optional `ROUTE_COST_PER_KM` for a configured distance-based cost estimate

Do not commit `.env`.

## 2. Install and seed

From the repository root:

```sh
npm install
npm run seed
```

The seed step provisions base accounts, suppliers, warehouses, customers, shipments, and initial timeline events. It uses upserts and only inserts missing shipment records and events. Demo map data includes fresh in-transit shipments and an overdue in-transit shipment; delayed is derived from its past expected delivery time, not a separate shipment status.

## 3. Start the services

```sh
npm run dev
```

The client listens on port 5173 and the API on port 4000 by default. Check `http://localhost:4000/health` before signing in at `http://localhost:5173`.

## 4. Optional Oscar WhatsApp channel

The server loads the repository-root `.env` (not `server/.env`). Set `OSCAR_WHATSAPP_NUMBER` and `MICHAEL_SCOTT_WHATSAPP` there using digits only, including the country code. Keep the real numbers in `.env`; the tracked `.env.example` intentionally contains blanks. `WHATSAPP_DAILY_CRON` defaults to 9:00 and uses `WHATSAPP_TIMEZONE` (default `Asia/Kolkata`).

Start `npm run dev`, sign in as an administrator, then use the WhatsApp panel on the dashboard. Scan its QR with the sender phone through WhatsApp → Linked devices → Link a device. Confirm the sender account matches the configured Oscar number, then use **Send test update**. Only the configured Michael number is accepted for incoming commands and receives outgoing messages. On the first inbound message after the server starts, Oscar greets Michael with a numbered operations menu; `hi`, `help`, or `0` shows it again. Reply with `1` for status, `2` for risk, `3` for inventory, `4` for supplier performance, `5` for a fastest-route preview, `6` for the lowest-cost route preview, or `7` for isolated demo recovery options. Natural-language questions are also supported. Critical operational alerts and the scheduled daily briefing remain enabled.

The WhatsApp Web client is an unofficial integration and can disconnect or be restricted by WhatsApp. For production, use the official WhatsApp Business Platform, an opted-in recipient, and approved message templates where required. Session files are local credentials and must never be committed.

## 5. Demo walkthrough

1. Sign in with the seeded administrator or logistics-manager account.
2. Review shipment metrics and recent activity.
3. Open Suppliers to compare delivery completion and on-time reliability; metrics are limited to recorded shipment outcomes.
4. Open Shipment Tracker to search, filter, inspect, or create a shipment.
5. Open Simulation Control to set an optional driver launch delay, drive time before a break, and break duration; each simulation tick represents 15 simulated minutes. Start the session there, or use the manager-only controls on Live Map with the default schedule.
6. Watch shipment positions and activity update in real time; Simulation Control has the same controls.
7. Review alerts for seeded delayed and stale-tracking scenarios.
8. Open Recovery Center and start the isolated urgent 1,000-box order scenario. Simulate supplier failure/delay, a missing shipment, warehouse shortage, vehicle breakdown, demand surge, or road closure. Compare the inventory-transfer and alternative-supplier options, select one as an administrator, then approve and execute it. These actions change only digital-twin records; cost/capacity/inventory inputs are synthetic and do not alter live shipments or inventory.
9. Ask Oscar about inventory, recorded supplier reliability, or a route preview. Route comparisons are proposals; local straight-line estimates are not road directions. Oscar can also investigate a missing or delayed shipment and prepare a pending isolated demo plan; approval and execution remain in Recovery Center.
10. Open Live Map, select an active shipment, and compare routes under fastest, lowest-cost, or balanced objectives. Proposed routes are previews only and never replace the saved route or ETA. Configure a trusted private OSRM endpoint for drivable road alternatives.
11. Review Inventory Predictor for automatically refreshed stockout and reorder forecasts.
12. Reset the shipment simulation to return eligible demo shipments to their initial state. The audit timeline is retained.

## 6. Production notes

Set `NODE_ENV=production`, use strong private secrets, configure CORS to the deployed frontend, use a managed replica-set MongoDB deployment, and change seeded passwords before granting access. The health endpoint is `GET /health`.
