# Setup guide

## 1. Configure MongoDB and secrets

Create a MongoDB replica-set database (MongoDB Atlas is suitable), copy `.env.example` to `.env`, and set:

- `MONGODB_URI`
- a unique `JWT_SECRET` of at least 32 characters
- a private `SIMULATOR_API_KEY` of at least 16 characters
- `CLIENT_URL` if the frontend is hosted separately

Do not commit `.env`.

## 2. Install and seed

From the repository root:

```sh
npm install
npm run seed
```

The seed step provisions base accounts, suppliers, warehouses, customers, shipments, and initial timeline events. It uses upserts and only inserts missing shipment records and events.

## 3. Start the services

```sh
npm run dev
```

The client listens on port 5173 and the API on port 4000 by default. Check `http://localhost:4000/health` before signing in at `http://localhost:5173`.

## 4. Demo walkthrough

1. Sign in with the seeded administrator or logistics-manager account.
2. Review shipment metrics and recent activity.
3. Open Shipment Tracker to search, filter, inspect, or create a shipment.
4. Open Live Map and start movement from its manager-only simulation controls.
5. Watch shipment positions and activity update in real time; Simulation Control has the same controls.
6. Review alerts for seeded delayed and stale-tracking scenarios.
7. Reset the simulation to return eligible demo shipments to their initial state. The audit timeline is retained.

## 5. Production notes

Set `NODE_ENV=production`, use strong private secrets, configure CORS to the deployed frontend, use a managed replica-set MongoDB deployment, and change seeded passwords before granting access. The health endpoint is `GET /health`.
