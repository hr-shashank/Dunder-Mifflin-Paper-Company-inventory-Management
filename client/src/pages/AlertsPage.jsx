import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Bell, Check, CheckCheck, Clock3, MapPin, RefreshCw } from "lucide-react";
import { api, getErrorMessage, unwrap } from "../services/api";
import { formatDate } from "../utils/format";
import { EmptyState, ErrorState, LoadingState, OverviewMetrics, PageHeader } from "../components/UI";
import { useAuth } from "../context/AuthContext";
import { useLive } from "../context/LiveContext";

const severityName = { CRITICAL: "Critical", WARNING: "Warning", INFO: "Information" };

export default function AlertsPage() {
  const { user } = useAuth();
  const { revision } = useLive();
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const canResolve = ["ADMIN", "LOGISTICS_MANAGER"].includes(user?.role);
  const delayedCount = alerts.filter((alert) => alert.alertType === "DELAYED").length;
  const staleCount = alerts.filter((alert) => alert.alertType === "STALE_TRACKING").length;
  const unreadCount = alerts.filter((alert) => !alert.isRead).length;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { alerts: nextAlerts } = unwrap(await api.get("/dashboard/alerts"));
      setAlerts(nextAlerts);
      setError("");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load, revision]);

  async function resolve(id) {
    try {
      await api.patch(`/dashboard/alerts/${id}/resolve`);
      await load();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  async function markRead(id) {
    try {
      await api.patch(`/notifications/${id}/read`);
      await load();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  return (
    <div className="page">
      <PageHeader eyebrow="EXCEPTIONS & FOLLOW-UP" title="Shipment alerts" description="Investigate late deliveries and tracking that has gone quiet." actions={<button className="button button-secondary" onClick={load} disabled={loading}><RefreshCw size={16} /> Refresh</button>} />
      {error && <ErrorState message={error} onRetry={load} />}
      <OverviewMetrics
        className="alerts-overview-metrics"
        items={[
          { label: "Open alerts", value: alerts.length, detail: "Need investigation", icon: AlertTriangle, tone: "blue" },
          { label: "Delivery delays", value: delayedCount, detail: "Past expected delivery", icon: Clock3, tone: "amber" },
          { label: "Stale tracking", value: staleCount, detail: "No recent location report", icon: MapPin, tone: "pink" },
          { label: "Unread", value: unreadCount, detail: "Awaiting review", icon: Bell, tone: "purple" }
        ]}
      />
      <section className="panel alerts-panel">
        <div className="alerts-heading"><div><span className="eyebrow">OPEN INVESTIGATIONS</span><h2>Needs attention</h2></div><span className="event-count">{alerts.length} open</span></div>
        {loading && !alerts.length ? <LoadingState /> : alerts.length ? (
          <div className="alert-list">
            {alerts.map((alert) => (
              <article className={`alert-card severity-${String(alert.severity).toLowerCase()}`} key={alert._id}>
                <div className="alert-severity-icon">{alert.alertType === "DELAYED" ? <Clock3 size={18} /> : <MapPin size={18} />}</div>
                <div className="alert-body">
                  <div className="alert-card-title"><span className="severity-label">{severityName[alert.severity] || alert.severity}</span><time>{formatDate(alert.createdAt)}</time></div>
                  <strong>{alert.shipmentId?.trackingId || "Shipment alert"} · {alert.alertType === "DELAYED" ? "Delivery delayed" : "Tracking has gone quiet"}</strong>
                  <p>{alert.message}</p>
                  <div className="alert-context">
                    <span>{alert.shipmentId?.productName || "Shipment"}</span>
                    <span>{alert.shipmentId?.currentStatus?.replaceAll("_", " ") || "Status unavailable"}</span>
                  </div>
                </div>
                <div className="alert-actions">
                  {!alert.isRead && <button className="button button-quiet button-small" onClick={() => markRead(alert._id)}><Check size={14} /> Mark read</button>}
                  {canResolve && <button className="button button-secondary button-small" onClick={() => resolve(alert._id)}><CheckCheck size={14} /> Resolve</button>}
                </div>
              </article>
            ))}
          </div>
        ) : <EmptyState title="All clear" description="No open shipment alerts. New exceptions will appear here automatically." />}
      </section>
    </div>
  );
}
