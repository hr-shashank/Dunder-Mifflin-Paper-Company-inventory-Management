import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDownRight, ArrowRight, ArrowUpRight, CircleAlert, Clock3, Package, PackageCheck, Truck } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, getErrorMessage, unwrap } from "../services/api";
import { formatDate, formatStatus } from "../utils/format";
import { ErrorState, LoadingState, PageHeader, SectionTitle, StatusBadge } from "../components/UI";
import { useLive } from "../context/LiveContext";

function MetricCard({ label, value, icon: Icon, tone = "blue", footnote }) {
  return (
    <article className={`metric-card metric-${tone}`}>
      <div className="metric-top"><span>{label}</span><div className="metric-icon"><Icon size={18} /></div></div>
      <strong>{value ?? "—"}</strong>
      {footnote && <span className="metric-footnote">{footnote}</span>}
    </article>
  );
}

export default function DashboardPage() {
  const { revision } = useLive();
  const [summary, setSummary] = useState(null);
  const [shipments, setShipments] = useState([]);
  const [events, setEvents] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [summaryResponse, shipmentResponse, eventsResponse] = await Promise.all([
        api.get("/dashboard/summary"),
        api.get("/shipments", { params: { limit: 6, page: 1 } }),
        api.get("/dashboard/recent-events")
      ]);
      setSummary(unwrap(summaryResponse));
      setShipments(unwrap(shipmentResponse).shipments);
      setEvents(unwrap(eventsResponse).events);
      setError("");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load, revision]);

  const chartData = useMemo(() => {
    const statuses = summary?.statuses || {};
    return [
      { name: "Created", value: statuses.CREATED || 0 },
      { name: "Picked up", value: statuses.PICKED_UP || 0 },
      { name: "In transit", value: statuses.IN_TRANSIT || 0 },
      { name: "Out for delivery", value: statuses.OUT_FOR_DELIVERY || 0 },
      { name: "Delivered", value: statuses.DELIVERED || 0 }
    ];
  }, [summary]);

  if (loading && !summary) return <div className="page"><PageHeader eyebrow="OPERATIONS" title="Executive overview" description="A clear picture of shipment activity across the company." /><LoadingState /></div>;

  return (
    <div className="page">
      <PageHeader eyebrow="OPERATIONS DASHBOARD" title="Executive overview" description="A clear picture of shipment activity across the company." actions={<span className="live-pill"><span /> Live operations</span>} />
      {error && <ErrorState message={error} onRetry={load} />}
      <div className="metric-grid">
        <MetricCard label="Total shipments" value={summary?.total ?? "—"} icon={Package} tone="navy" />
        <MetricCard label="In transit" value={summary?.statuses?.IN_TRANSIT ?? 0} icon={Truck} tone="blue" footnote={`${summary?.statuses?.OUT_FOR_DELIVERY ?? 0} out for delivery`} />
        <MetricCard label="Delivered" value={summary?.statuses?.DELIVERED ?? 0} icon={PackageCheck} tone="green" footnote="Shipment lifecycle complete" />
        <MetricCard label="Delayed" value={summary?.delayed ?? 0} icon={Clock3} tone="amber" footnote="Past expected delivery" />
        <MetricCard label="Stale tracking" value={summary?.staleTracking ?? 0} icon={CircleAlert} tone="red" footnote="Investigation recommended" />
      </div>
      <div className="dashboard-grid">
        <section className="panel chart-panel">
          <SectionTitle title="Shipment status" action={<Link className="text-link" to="/shipments">View all <ArrowRight size={15} /></Link>} />
          <div className="chart-caption">Current distribution across {summary?.total ?? 0} shipments</div>
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 12, right: 12, left: -20, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#edf0f4" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: "#718096", fontSize: 11 }} />
                <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                <Tooltip cursor={{ fill: "#f6f8fb" }} contentStyle={{ borderRadius: 9, border: "1px solid #e8edf3", boxShadow: "0 8px 24px #172b4d12" }} />
                <Bar dataKey="value" fill="#3267d6" radius={[5, 5, 0, 0]} maxBarSize={38} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="panel activity-panel">
          <SectionTitle title="Recent activity" action={<span className="activity-live"><span /> Live</span>} />
          <div className="activity-list">
            {events.length ? events.slice(0, 6).map((event) => (
              <div className="activity-item" key={event._id}>
                <span className={`activity-marker activity-${String(event.newStatus || event.eventType).toLowerCase()}`} />
                <div className="activity-copy"><strong>{event.shipmentId?.trackingId || "Shipment update"}</strong><span>{event.eventDescription}</span><time>{formatDate(event.eventTimestamp)}</time></div>
              </div>
            )) : <div className="muted-empty">No recent shipment activity.</div>}
          </div>
        </section>
      </div>
      <section className="panel table-panel">
        <SectionTitle title="Recently updated shipments" action={<Link className="text-link" to="/shipments">Open shipment tracker <ArrowRight size={15} /></Link>} />
        <ShipmentMiniTable shipments={shipments} />
      </section>
      {summary?.delayed > 0 && <div className="notice-banner"><ArrowUpRight size={18} /><span><strong>{summary.delayed} shipment{summary.delayed === 1 ? "" : "s"} need attention.</strong> Review delayed deliveries and tracking health.</span><Link to="/alerts">Review alerts <ArrowRight size={15} /></Link></div>}
      {summary?.staleTracking === 0 && summary?.delayed === 0 && <div className="notice-banner notice-good"><ArrowDownRight size={18} /><span>Shipment monitoring is up to date.</span><Link to="/map">View live map <ArrowRight size={15} /></Link></div>}
    </div>
  );
}

function ShipmentMiniTable({ shipments }) {
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead><tr><th>Tracking ID</th><th>Product</th><th>Destination</th><th>Status</th><th>ETA</th><th>Last update</th></tr></thead>
        <tbody>
          {shipments.map((shipment) => (
            <tr key={shipment._id}>
              <td><Link className="tracking-link" to={`/shipments/${shipment._id}`}>{shipment.trackingId}</Link></td>
              <td><div className="product-cell"><strong>{shipment.productName}</strong><span>{shipment.quantity} boxes</span></div></td>
              <td>{shipment.destinationWarehouseId?.name || "—"}</td>
              <td><StatusBadge status={shipment.currentStatus} /></td>
              <td>{formatDate(shipment.expectedDeliveryAt)}</td>
              <td>{formatDate(shipment.lastLocationUpdate)}</td>
            </tr>
          ))}
          {!shipments.length && <tr><td colSpan="6" className="table-empty">No shipments found yet.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
