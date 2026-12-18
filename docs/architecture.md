# Architecture

## Runtime flow

```text
Shipment simulator
  -> POST /api/v1/tracking/events
  -> request validation and authorization
  -> MongoDB transaction (ShipmentEvent + Shipment)
  -> authenticated Socket.IO rooms
  -> React dashboard, shipment timeline, and map
```

The simulator calls the same event-ingestion endpoint exposed for user and future carrier events. MongoDB remains the source of truth; clients can recover missed updates by reloading the relevant REST resources.

## Modules

- `routes/` validates requests and returns consistent JSON responses.
- `services/` owns lifecycle rules, access checks, shipment persistence, monitoring, and simulation.
- `models/` defines MongoDB collections, references, timestamps, and indexes.
- `middleware/` handles authentication, role requirements, asynchronous errors, and validation responses.
- `sockets/` verifies JWTs and checks shipment access before joining shipment-specific rooms.
- `client/src/` contains the responsive operations interface and API/socket clients.

## Shipment lifecycle

The lifecycle is `CREATED -> PICKED_UP -> IN_TRANSIT -> OUT_FOR_DELIVERY -> DELIVERED`. The backend rejects invalid transitions. Tracking health is stored separately as `FRESH` or `STALE`, so a quiet GPS feed does not assert that a shipment is physically lost.

Every accepted event is uniquely identified and stored independently from the shipment document. New state is persisted before Socket.IO broadcasts. Transactions require a MongoDB replica set; MongoDB Atlas provides this.

## Access model

- Administrators and logistics managers can see company operations and manage shipment workflows.
- Warehouse managers can read shipment operations.
- Drivers can access shipments assigned to their account.
- Customers can access shipments associated with their customer record.
- Simulator ingestion requires the server-side simulator key.

Socket.IO uses the same visibility rules for shipment-specific subscriptions.

## Demo movement and monitoring

The simulation service advances demo shipments along their stored route points and submits updates to the event API. Seeded demo profiles include a shipment that randomly pauses between updates and one that stops reporting; monitoring flags the latter as stale tracking, not confirmed loss. A single timer per API process prevents duplicate local tick loops. Monitoring creates deduplicated alerts for overdue deliveries and stale tracking reports.

## Deployment

Deploy the Vite frontend and Node API separately, configure the API's `CLIENT_URL`, and set the frontend's `VITE_API_URL`. Use MongoDB Atlas or another replica-set deployment, store secrets in the hosting provider's environment settings, and expose `/health` for service checks.
