# API reference

Base path: `/api/v1`. Successful responses use `{ "success": true, "data": ... }`; errors use `{ "success": false, "error": { "code": "...", "message": "..." } }`.

## Authentication

| Method | Path | Access |
| --- | --- | --- |
| POST | `/auth/register` | Public; creates a customer-role account |
| POST | `/auth/login` | Public |
| GET | `/auth/me` | Authenticated |

## Shipments and tracking

| Method | Path | Access |
| --- | --- | --- |
| GET | `/shipments` | Authenticated; role-scoped, searchable, filterable, sortable, paginated |
| POST | `/shipments` | Administrator or logistics manager |
| GET | `/shipments/:id` | Authorized shipment viewer |
| PATCH | `/shipments/:id` | Administrator or logistics manager; assignment and ETA fields |
| GET | `/shipments/:id/events` | Authorized shipment viewer |
| GET | `/tracking/:trackingId` | Authorized shipment viewer |
| POST | `/tracking/events` | Authorized user or simulator key |

Event payload fields include `eventId`, `trackingId`, `eventType`, `source`, `timestamp`, `description`, and optional `status`, `location`, and `metadata`. Location coordinates are submitted as latitude/longitude and stored as GeoJSON. Duplicate event IDs return the previously stored event without emitting another update.

## Operations data

- `GET /dashboard/summary`
- `GET /dashboard/alerts`
- `PATCH /dashboard/alerts/:id/resolve` (administrator or logistics manager)
- `GET /dashboard/recent-events`
- `GET /suppliers`, `GET /suppliers/:id`
- `GET /warehouses`, `GET /warehouses/:id`
- `GET /customers`, `GET /drivers`
- `GET /notifications`
- `PATCH /notifications/:id/read`
- `GET /users`, `PATCH /users/:id` (administrator)

## Route optimization

`GET /routes/shipments/:id/optimize?objective=FASTEST|LOWEST_COST|BALANCED` is available to administrators and logistics managers. It compares available road-route alternatives for an active shipment and returns route geometry for map preview. Results are proposals only; the shipment route and ETA are not changed. Set the server-only `OSRM_BASE_URL` to a trusted, private OSRM-compatible service to enable road-route alternatives. Without it, the API returns the recorded route and a clearly marked straight-line reference, not a navigable route. `ROUTE_COST_PER_KM` optionally enables transparent distance-based transport-cost estimates; vehicle capacity and fleet availability are not modeled.

## Simulation

- `GET /simulation/status`
- `POST /simulation/start`
- `POST /simulation/pause`
- `POST /simulation/resume`
- `POST /simulation/reset`

Simulation endpoints require an administrator or logistics manager. Reset affects only demo shipments associated with the selected simulation session and preserves event history.

## Shipment risk and recovery

| Method | Path | Access |
| --- | --- | --- |
| GET | `/risk/shipments` | Administrator, logistics manager, or warehouse manager |
| POST | `/digital-twin/urgent-order` | Administrator, logistics manager, or warehouse manager |
| GET | `/digital-twin/scenarios/:id` | Administrator, logistics manager, or warehouse manager |
| POST | `/digital-twin/scenarios/:id/disruptions` | Administrator or logistics manager; validated what-if event type and impact |
| POST | `/recovery/plans` | Administrator, logistics manager, or warehouse manager; body `{ "simulationId": "..." }` |
| GET | `/recovery/plans` | Administrator, logistics manager, or warehouse manager; optional `status` and `simulationId` filters |
| POST | `/recovery/plans/:id/approve` | Administrator; body `{ "strategyId": "..." }` |
| POST | `/recovery/plans/:id/execute` | Administrator; plan must be approved and its scenario revision unchanged |
| GET | `/recovery/scenarios/:id/audit` | Administrator or logistics manager |
| GET | `/recovery/audit` | Administrator or logistics manager |

The urgent-order scenario is stored separately from operational shipments and inventory. Its inventory, supplier costs, capacities, and lead times are synthetic. Disruption events are applied to the twin snapshot and invalidate any pending/approved plan for the previous scenario revision. Scenario changes and plan creation/approval/execution serialize transactionally against a scenario workflow version. Executing a plan updates only the simulation snapshot, simulated notification entries, recovery plan, and audit log. Route durations are local coordinate-based estimates, not live routing-service results.

## Oscar WhatsApp channel

These endpoints are administrator-only and always send to the configured recipient; clients cannot choose a destination.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/whatsapp/status` | Connection state, pending QR data URL, configured numbers, and recent logs |
| POST | `/whatsapp/test` | Send a test update to the configured recipient |
| POST | `/whatsapp/send` | Send an administrator-entered message to the configured recipient; body `{ "message": "..." }` |

Set `OSCAR_WHATSAPP_NUMBER`, `MICHAEL_SCOTT_WHATSAPP`, and `WHATSAPP_DAILY_CRON` in the repository-root `.env`. The bot accepts incoming chats only from the configured recipient. Outgoing alert keys are deduplicated and message logs expire after 90 days. The WhatsApp Web client is unofficial; production deployments should prefer the official WhatsApp Business Platform.

## Socket.IO

Connect to the API origin with `auth: { token }`. The server emits `shipment.updated`, `shipment.created`, `shipment.alert.created`, `shipment.alert.resolved`, `simulation.reset`, `simulation.updated`, `recovery.plan.created`, `recovery.plan.approved`, and `recovery.plan.executed`. Clients may request `shipment:subscribe` with a shipment ID; the server verifies access before joining the room.

Administrator sockets additionally join the `admin` room and receive `whatsapp:qr`, `whatsapp:status`, and `whatsapp:message`.
