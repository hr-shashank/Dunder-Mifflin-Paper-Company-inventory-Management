import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDownRight, ArrowRight, ArrowUpRight, CircleAlert, Clock3, Package, PackageCheck, Truck } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { api, getErrorMessage, unwrap } from "../services/api";
import { formatDate, formatStatus } from "../utils/format";
import { ErrorState, LoadingState, OverviewMetrics, PageHeader, SectionTitle, StatusBadge } from "../components/UI";
import { useLive } from "../context/LiveContext";
import { useAuth } from "../context/AuthContext";
import LiveTrackingPreview from "../components/LiveTrackingPreview";
import RiskRadar from "../components/RiskRadar";
import RecoveryApprovalQueue from "../components/RecoveryApprovalQueue";
import CommandCenterInsights from "../components/CommandCenterInsights";
import WhatsAppBotPanel from "../components/WhatsAppBotPanel";

export default function DashboardPage() {
  const { revision } = useLive();
  const { user } = useAuth();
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
        api.get("/shipments", { params: { limit: 21, page: 1 } }),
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
      { name: "Created", value: statuses.CREATED || 0, fill: "#94a3b8" },
      { name: "Picked up", value: statuses.PICKED_UP || 0, fill: "#8a63f5" },
      { name: "In transit", value: statuses.IN_TRANSIT || 0, fill: "#3978e8" },
      { name: "Out for delivery", value: statuses.OUT_FOR_DELIVERY || 0, fill: "#e5a323" },
      { name: "Delivered", value: statuses.DELIVERED || 0, fill: "#2c9b6b" }
    ];
  }, [summary]);
  const statusTotal = chartData.reduce((total, item) => total + item.value, 0);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
  const firstName = user?.fullName?.split(" ")[0] || "team";
  const canViewRisk = ["ADMIN", "LOGISTICS_MANAGER", "WAREHOUSE_MANAGER"].includes(user?.role);
  const darkMode = document.documentElement.dataset.theme === "dark";
  const inProgressCount = (summary?.statuses?.PICKED_UP || 0)
    + (summary?.statuses?.IN_TRANSIT || 0)
    + (summary?.statuses?.OUT_FOR_DELIVERY || 0);

  if (loading && !summary) {
    return (
      <div className="page executive-dashboard">
        <PageHeader eyebrow="OPERATIONS DASHBOARD" title={`Good ${greeting}, ${firstName}!`} description="Here’s what’s happening with your operations today." />
        <LoadingState />
      </div>
    );
  }

  return (
    <div className="page executive-dashboard">
      <PageHeader eyebrow="OPERATIONS DASHBOARD" title={`Good ${greeting}, ${firstName}!`} description="Here’s what’s happening with your operations today." actions={<span className="live-pill"><span /> Live operations</span>} />
      {error && <ErrorState message={error} onRetry={load} />}
      <OverviewMetrics
        className="dashboard-overview-metrics"
        items={[
          { label: "Total shipments", value: summary?.total, detail: "Across your network", icon: Package, tone: "blue" },
          { label: "Delivered", value: summary?.statuses?.DELIVERED ?? 0, detail: "Shipment lifecycle complete", icon: PackageCheck, tone: "teal" },
          { label: "In progress", value: inProgressCount, detail: `${summary?.statuses?.OUT_FOR_DELIVERY ?? 0} out for delivery`, icon: Truck, tone: "amber" },
          { label: "Delayed", value: summary?.delayed ?? 0, detail: "Past expected delivery", icon: Clock3, tone: "purple" },
          { label: "Stale tracking", value: summary?.staleTracking ?? 0, detail: "Investigation recommended", icon: CircleAlert, tone: "pink" }
        ]}
      />
      {canViewRisk && <RiskRadar />}
      {canViewRisk && <RecoveryApprovalQueue />}
      {canViewRisk && <CommandCenterInsights />}
      {user?.role === "ADMIN" && <WhatsAppBotPanel />}
      <div className="dashboard-grid">
        <section className="panel chart-panel">
          <SectionTitle title="Shipment status" action={<Link className="text-link" to="/shipments">View all <ArrowRight size={15} /></Link>} />
          <div className="chart-caption">Current distribution across {summary?.total ?? 0} shipments</div>
          <div className="shipment-status-layout">
            <div className="shipment-status-pie" role="img" aria-label="Shipment status distribution pie chart">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={chartData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius="49%"
                    outerRadius="76%"
                    paddingAngle={2}
                    stroke={darkMode ? "#151f2e" : "#fff"}
                    strokeWidth={2}
                  >
                    {chartData.map((item) => <Cell key={item.name} fill={item.fill} />)}
                  </Pie>
                  <Tooltip
                    formatter={(value, name) => [
                      `${value} (${statusTotal ? Math.round((Number(value) / statusTotal) * 100) : 0}%)`,
                      name
                    ]}
                    contentStyle={darkMode
                      ? { color: "#eaf1fb", background: "#14233b", borderRadius: 9, border: "1px solid #304463", boxShadow: "0 8px 24px #00000030" }
                      : { borderRadius: 9, border: "1px solid #e8edf3", boxShadow: "0 8px 24px #172b4d12" }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="shipment-status-total"><strong>{statusTotal}</strong><span>shipments</span></div>
            </div>
            <div className="shipment-status-legend" aria-label="Shipment status counts">
              {chartData.map((item) => (
                <div className="shipment-status-row" key={item.name}>
                  <i style={{ backgroundColor: item.fill }} />
                  <span>{item.name}</span>
                  <strong>{item.value}</strong>
                  <small>{statusTotal ? Math.round((item.value / statusTotal) * 100) : 0}%</small>
                </div>
              ))}
            </div>
          </div>
        </section>
        <LiveTrackingPreview shipments={shipments} />
      </div>
      <section className="panel activity-panel dashboard-activity-panel">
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
      <section className="panel table-panel">
        <SectionTitle title="Recently updated shipments" action={<Link className="text-link" to="/shipments">Open shipment tracker <ArrowRight size={15} /></Link>} />
        <ShipmentMiniTable shipments={shipments.slice(0, 6)} />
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
