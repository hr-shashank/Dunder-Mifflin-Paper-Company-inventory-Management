# Database schema

All collections use MongoDB ObjectIds and UTC timestamps where applicable.

| Collection | Purpose | Important indexes |
| --- | --- | --- |
| `users` | Login identity, role, active state, optional customer association | Unique email |
| `suppliers` | Supplier identity and GeoJSON point | Unique supplier code, `2dsphere` location |
| `warehouses` | Branch and distribution-center locations | Unique warehouse code, `2dsphere` location |
| `customers` | Delivery account and point | Unique customer code, `2dsphere` location |
| `shipments` | Latest shipment state, route, references, and tracking health | Unique tracking ID, status, supplier/destination/update, geospatial current point |
| `shipmentevents` | Append-only journey and tracking event history | Unique event ID, shipment and timestamp |
| `notifications` | Deduplicated delay and stale-tracking incidents | Unique deduplication key, recipient and shipment |

Shipment event history is stored in its own collection, not embedded in the shipment record. `currentLocation` and route coordinates use GeoJSON `[longitude, latitude]` ordering.

## Shipment fields

Shipments reference a customer, supplier, origin warehouse, destination warehouse, and optionally an assigned driver. Lifecycle state and tracking health are separate. Demo data is marked with `isDemo`; simulation sessions use `simulationSessionId`.

## Event integrity

`eventId` provides ingestion idempotency. Accepted updates use a database transaction to append an event and update the shipment state together. Older events are rejected before they can replace current state. The transaction requirement means MongoDB must run as a replica set.

## Notifications

Delay alerts use one stable key per shipment. Stale tracking alerts use a key that includes the last location timestamp, which allows a new incident after fresh tracking resumes and subsequently goes stale again. Resolving an alert records `resolvedAt`; the incident is retained.
