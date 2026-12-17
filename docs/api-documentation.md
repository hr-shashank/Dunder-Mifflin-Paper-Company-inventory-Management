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

## Simulation

- `GET /simulation/status`
- `POST /simulation/start`
- `POST /simulation/pause`
- `POST /simulation/resume`
- `POST /simulation/reset`

Simulation endpoints require an administrator or logistics manager. Reset affects only demo shipments associated with the selected simulation session and preserves event history.

## Socket.IO

Connect to the API origin with `auth: { token }`. The server emits `shipment.updated`, `shipment.created`, `shipment.alert.created`, `shipment.alert.resolved`, and `simulation.reset`. Clients may request `shipment:subscribe` with a shipment ID; the server verifies access before joining the room.
