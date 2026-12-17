import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, MapPin, Package, Route, Timer, Truck } from "lucide-react";
import { api, getErrorMessage, unwrap } from "../services/api";
import { formatDate, formatStatus } from "../utils/format";
import { ErrorState, LoadingState, PageHeader, StatusBadge } from "../components/UI";
import { useLive } from "../context/LiveContext";

const progress = ["CREATED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED"];

export default function ShipmentDetailPage() {
  const { id } = useParams();
  const { revision } = useLive();
  const [shipment, setShipment] = useState(null);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [shipmentResponse, eventResponse] = await Promise.all([
        api.get(`/shipments/${id}`),
        api.get(`/shipments/${id}/events`)
      ]);
      setShipment(unwrap(shipmentResponse).shipment);
      setEvents(unwrap(eventResponse).events);
      setError("");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load, revision]);

  if (loading && !shipment) return <div className="page"><LoadingState /></div>;
  if (error || !shipment) return <div className="page"><Link className="back-link" to="/shipments"><ArrowLeft size={16} /> Back to shipments</Link><ErrorState message={error || "Shipment not found"} onRetry={load} /></div>;

  const activeIndex = progress.indexOf(shipment.currentStatus);
  const location = shipment.currentLocation?.coordinates;

  return (
    <div className="page">
      <Link className="back-link" to="/shipments"><ArrowLeft size={16} /> Back to shipments</Link>
      <PageHeader eyebrow="SHIPMENT DETAILS" title={shipment.trackingId} description={`${shipment.orderReference} · ${shipment.productName} · ${shipment.quantity} boxes`} actions={<StatusBadge status={shipment.currentStatus} />} />
      {shipment.trackingHealth === "STALE" && <div className="notice-banner notice-warning"><Timer size={18} /><span><strong>Tracking information is stale.</strong> The last known position is shown; this does not confirm the shipment is lost.</span><Link to="/alerts">Review alert <ArrowUpRight size={15} /></Link></div>}
      <section className="progress-card panel">
        <div className="progress-heading"><div><span className="eyebrow">DELIVERY PROGRESS</span><strong>{formatStatus(shipment.currentStatus)}</strong></div><div className="eta-summary"><span>Expected delivery</span><strong>{formatDate(shipment.expectedDeliveryAt)}</strong></div></div>
        <div className="shipment-progress">
          {progress.map((status, index) => (
            <div className={`progress-step ${index <= activeIndex ? "complete" : ""} ${index === activeIndex ? "current" : ""}`} key={status}>
              <span className="progress-dot">{index < activeIndex ? "✓" : index + 1}</span><span>{formatStatus(status)}</span>
            </div>
          ))}
        </div>
      </section>
      <div className="detail-grid">
        <div className="detail-main">
          <section className="panel detail-info">
            <div className="panel-heading"><div><span className="eyebrow">SHIPMENT OVERVIEW</span><h2>Delivery information</h2></div><Package size={19} /></div>
            <div className="detail-facts">
              <Fact label="Product" value={shipment.productName} sub={`${shipment.productCategory} · ${shipment.quantity} boxes`} />
              <Fact label="Customer" value={shipment.customerId?.name || "—"} sub={shipment.customerId?.deliveryAddress} />
              <Fact label="Supplier" value={shipment.supplierId?.name || "—"} sub={shipment.supplierId?.supplierCode} />
              <Fact label="Origin" value={shipment.originWarehouseId?.name || "—"} sub={shipment.originWarehouseId?.address} />
              <Fact label="Destination" value={shipment.destinationWarehouseId?.name || "—"} sub={shipment.destinationWarehouseId?.address} />
              <Fact label="Assigned driver" value={shipment.assignedDriver?.fullName || "Not assigned"} sub={shipment.assignedVehicle || ""} />
            </div>
          </section>
          <section className="panel timeline-panel">
            <div className="panel-heading"><div><span className="eyebrow">AUDIT TRAIL</span><h2>Shipment timeline</h2></div><span className="event-count">{events.length} events</span></div>
            <div className="timeline">
              {[...events].reverse().map((event) => (
                <div className="timeline-event" key={event._id}>
                  <span className={`timeline-dot timeline-${String(event.newStatus || event.eventType).toLowerCase()}`} />
                  <div className="timeline-content">
                    <div className="timeline-title"><strong>{event.newStatus ? formatStatus(event.newStatus) : event.eventType.replaceAll("_", " ")}</strong><time>{formatDate(event.eventTimestamp)}</time></div>
                    <p>{event.eventDescription}</p>
                    <span className="event-source">{event.eventSource === "SIMULATOR" ? "SIMULATED UPDATE" : event.eventSource}</span>
                  </div>
                </div>
              ))}
              {!events.length && <div className="muted-empty">No shipment events recorded.</div>}
            </div>
          </section>
        </div>
        <aside className="detail-aside">
          <section className="panel location-card">
            <div className="panel-heading"><div><span className="eyebrow">LAST KNOWN POSITION</span><h2>Tracking status</h2></div><MapPin size={19} /></div>
            <div className="location-visual"><MapPin size={24} /><span>SIMULATED GPS</span></div>
            <div className="location-coordinate">{location ? `${location[1].toFixed(4)}° N, ${Math.abs(location[0]).toFixed(4)}° W` : "Position not reported"}</div>
            <div className="location-meta"><span>Last location update</span><strong>{formatDate(shipment.lastLocationUpdate)}</strong></div>
            <Link className="button button-secondary button-full" to="/map"><Route size={16} /> View live map</Link>
          </section>
          <section className="panel mini-summary">
            <h3>Delivery summary</h3>
            <div><Truck size={16} /><span>Tracking source</span><strong>{shipment.trackingSource}</strong></div>
            <div><Timer size={16} /><span>Created</span><strong>{formatDate(shipment.createdAt)}</strong></div>
            <div><Package size={16} /><span>Order reference</span><strong>{shipment.orderReference}</strong></div>
          </section>
        </aside>
      </div>
    </div>
  );
}

function Fact({ label, value, sub }) {
  return <div className="detail-fact"><span>{label}</span><strong>{value}</strong>{sub && <small>{sub}</small>}</div>;
}
