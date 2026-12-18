# Dunder Mifflin Shipment Tracker

A real-time paper-shipment operations dashboard built with React, Express, MongoDB, and Socket.IO. Shipment locations in the demo are simulated and clearly identified as such.

## Features

- Shipment creation, search, filters, pagination, detail pages, and append-only event timelines.
- Role-aware API access for administrators, logistics managers, warehouse managers, drivers, and customers.
- Shipment event ingestion with status-transition validation, event deduplication, and event ordering checks.
- Live dashboard and shipment updates through authenticated Socket.IO connections.
- Leaflet map with configured routes, shipment positions, warehouses, suppliers, and simulated-location labels.
- Monitoring alerts for late deliveries and stale location reports. Stale tracking is an investigation signal, not proof that a shipment is lost.
- Manager-only start, pause, resume, and reset controls for demo shipment movement on both Simulation Control and Live Map.
- The simulator includes a randomly delayed shipment and a reporting-outage scenario that monitoring identifies as stale tracking.
- Role-restricted Inventory Predictor workspace with searchable shortage forecasts, status filters, and suggested reorder quantities.
- Page-wide Oscar inventory assistant with seeded forecasts, contextual suggested questions, and reorder recommendations for operations staff.
- Idempotent demo data for at least 10 documents in every application collection, including users, suppliers, warehouses, customers, inventory, shipments, shipment events, and notifications.

## Inventory assistant

The assistant is available throughout authenticated operations pages. It estimates days of stock from on-hand quantity and seeded average daily demand, flags items at or below lead-time demand plus safety stock, and suggests an order quantity targeting 14 days of coverage after supplier lead time. These are transparent rule-based estimates, not an external AI prediction; verify stock counts and supplier details before ordering.

The Inventory Predictor workspace presents the same forecast data with critical, reorder, and healthy counts, searchable item details, and filters. Both the workspace and assistant use the shared `GET /api/v1/assistant/insights` forecast endpoint; the assistant also accepts inventory questions through `POST /api/v1/assistant/chat`. Access is limited to administrators, logistics managers, and warehouse managers.

## Requirements

- Node.js 20 or newer.
- npm 10 or newer.
- MongoDB running as a replica set, or a MongoDB Atlas connection string. Replica-set support is required for atomic event and shipment writes.

## Run locally

1. Copy `.env.example` to `.env`.
2. Set `MONGODB_URI` to your MongoDB replica-set or Atlas connection string. Replace `JWT_SECRET` and `SIMULATOR_API_KEY` with private random values.
3. Install dependencies:

   ```sh
   npm install
   ```

4. Create the demo data:

   ```sh
   npm run seed
   ```

5. Start the API and frontend:

   ```sh
   npm run dev
   ```

6. Open [http://localhost:5173](http://localhost:5173). The API health check is at [http://localhost:4000/health](http://localhost:4000/health).

The seed command is safe to rerun: it creates missing demo records and does not replace existing records.

## Demo accounts

| Role | Email | Password |
| --- | --- | --- |
| Administrator | Value of `SEED_ADMIN_EMAIL` | Value of `SEED_ADMIN_PASSWORD` |
| Logistics manager | `dwight@dundermifflin.local` | `Logistics123!` |
| Driver | `driver@dundermifflin.local` | `Driver12345!` |
| Customer | `customer@dundermifflin.local` | `Customer12345!` |

Change demo passwords and secrets before deploying. Public registration creates customer-role accounts only; it does not grant access to existing customer shipments.

## Impact story

- **SDG 12 — Responsible Consumption and Production:** Shipment visibility helps teams investigate delays and missing reports before paper goods are wasted or reordered unnecessarily.
- **SDG 13 — Climate Action:** Better route and delivery visibility supports more efficient dispatch decisions and can reduce avoidable trips.
- **SDG 9 — Industry, Innovation and Infrastructure:** A validated event-ingestion pipeline and live operational view provide a foundation for integrating carrier feeds and future logistics analytics.

## Environment

See `.env.example` for API port, frontend origin, MongoDB, JWT, simulator, monitoring, and seed administrator settings. The frontend can target a separately hosted API with `VITE_API_URL`.

## API outline

All application APIs are versioned under `/api/v1`.

- `POST /auth/register`, `POST /auth/login`, `GET /auth/me`
- `GET /shipments`, `POST /shipments`, `GET /shipments/:id`, `PATCH /shipments/:id`
- `GET /shipments/:id/events`, `GET /tracking/:trackingId`, `POST /tracking/events`
- `GET /dashboard/summary`, `GET /dashboard/alerts`, `GET /dashboard/recent-events`
- `GET /suppliers`, `GET /warehouses`, `GET /customers`, `GET /drivers`
- `GET /notifications`, `PATCH /notifications/:id/read`
- `GET /assistant/insights`, `POST /assistant/chat`
- `GET /simulation/status`, `POST /simulation/start|pause|resume|reset`

Authenticated clients send `Authorization: Bearer <token>`. The simulator uses the private `x-simulator-key` header for the tracking ingestion endpoint.

## Project layout

- `client/` — React and Vite application.
- `server/src/models/` — Mongoose collections and indexes.
- `server/src/routes/` — REST endpoints.
- `server/src/services/` — shipment, event, monitoring, simulation, and access-control logic.
- `server/src/sockets/` — authenticated Socket.IO connections and authorized shipment subscriptions.
- `server/src/seed/` — repeatable demo data setup.
- `docs/` — architecture, data model, API, and setup details.

## Tests and build

```sh
npm test
npm run build
```

The backend tests include lifecycle transition checks. Database integration checks require the configured MongoDB replica set.
