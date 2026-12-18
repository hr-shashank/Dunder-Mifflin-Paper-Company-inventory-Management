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

The simulation service advances demo shipments along their stored route points and submits updates to the event API. Manager-configured launch delays and drive/break intervals gate movement for assigned drivers; during a scheduled wait or break, stationary location updates keep tracking fresh. Each simulator tick represents 15 accelerated simulation minutes, and schedule progress is tracked per driver for the active session. Seeded demo shipments include fresh in-transit examples and an overdue in-transit example; overdue is derived from the expected delivery time, not stored as a shipment status. Other seeded profiles include a shipment that randomly pauses between updates and one that stops reporting; monitoring flags the latter as stale tracking, not confirmed loss. A single timer per API process prevents duplicate local tick loops. Monitoring creates deduplicated alerts for overdue deliveries and stale tracking reports.

## Supplier scorecards

The manager-only supplier scorecard groups shipments by active supplier. Completion rate uses delivered shipments divided by all shipments; on-time reliability uses only delivered shipments with recorded actual delivery times. Average lateness is calculated from late deliveries only, and suppliers without delivery history remain unrated. Reliability samples with fewer than five dated deliveries are marked as limited evidence; the sample threshold does not alter the observed rate.

## Predictive shipment risk

`GET /api/v1/risk/shipments` combines explicit operational rules (overdue ETA, stale GPS, missing location, and route deviation) with an optional Python late-delivery model. The model uses only recorded delivery labels, requires enough examples from both classes, and withholds predictions when cross-validation is inadequate. A missing model prediction never suppresses rule-based alert evidence.

## Warehouse monitoring and route proposals

Inventory forecasts reuse `InventoryItem` on-hand quantities, daily-demand assumptions, supplier lead times, and safety stock. The Inventory Predictor and dashboard refresh automatically every 60 seconds; they do not write inventory. Active-shipment route options are calculated on request. A trusted private OSRM-compatible endpoint can provide real road geometry and travel times; without it, the UI labels straight-line distance as a non-navigable reference. Route options are proposals and never modify a shipment route or ETA. Transport cost is shown only when `ROUTE_COST_PER_KM` is configured; the current schema has no fleet capacity or availability records, so vehicle assignment is not inferred.

## Recovery planning and digital twin

The Recovery Center persists isolated scenario snapshots in `Simulation`, strategy comparisons and approvals in `RecoveryPlan`, and append-only change records in `AuditLog`. The digital twin can model supplier failure/delay, missing shipments, warehouse shortages, vehicle breakdowns, demand surges, and road closures. The demo snapshot references existing supplier/warehouse identities and coordinates, but its box counts, supplier capacity, costs, and lead times are explicitly synthetic. Local route estimates use coordinate distance and an uncertainty allowance; they are not live traffic or road-network calculations.

Recovery plan creation, approval, disruption updates, and execution serialize through a versioned scenario document inside MongoDB transactions, preventing a concurrent what-if change from leaving an actionable stale plan. Recovery execution is administrator-only and transactional. It verifies the plan approval and scenario revision, updates the simulation inventory and shipment-assignment snapshots, records simulated driver/customer notifications, and writes an audit entry before emitting Socket.IO events. Scenario audit history includes creation, disruption, invalidation, approval, and execution records. These operations do not update production `Shipment` or `InventoryItem` documents or send operational notifications. Oscar calls the same risk and recovery services for investigations, but cannot approve or execute a plan.

## Deployment

Deploy the Vite frontend and Node API separately, configure the API's `CLIENT_URL`, and set the frontend's `VITE_API_URL`. Use MongoDB Atlas or another replica-set deployment, store secrets in the hosting provider's environment settings, and expose `/health` for service checks.
