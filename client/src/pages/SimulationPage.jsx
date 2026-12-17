import { useCallback, useEffect, useState } from "react";
import { Activity, CirclePause, CirclePlay, RotateCcw, ShieldCheck, TimerReset } from "lucide-react";
import { api, getErrorMessage, unwrap } from "../services/api";
import { PageHeader, ErrorState, LoadingState } from "../components/UI";
import { useLive } from "../context/LiveContext";

export default function SimulationPage() {
  const { revision } = useLive();
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      setStatus(unwrap(await api.get("/simulation/status")));
      setError("");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load, revision]);

  async function runAction(action) {
    setWorking(true);
    setError("");
    setMessage("");
    try {
      const response = await api.post(`/simulation/${action}`);
      setStatus(unwrap(response));
      const labels = { start: "started", pause: "paused", resume: "resumed" };
      setMessage(action === "reset" ? `Reset ${unwrap(response).resetCount} demo shipments. Existing event history was preserved.` : `Simulation ${labels[action]}.`);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setWorking(false);
    }
  }

  if (loading) return <div className="page"><LoadingState label="Checking simulation status…" /></div>;

  return (
    <div className="page">
      <PageHeader eyebrow="DEMO ENVIRONMENT" title="Simulation control" description="Move demo shipments along configured routes and observe live updates." />
      {error && <ErrorState message={error} onRetry={load} />}
      {message && <div className="success-banner"><span>{message}</span></div>}
      <div className="simulation-grid">
        <section className="panel simulation-status-card">
          <div className="simulation-status-heading"><span className={`simulation-status-icon ${status?.running && !status?.paused ? "is-running" : ""}`}><Activity size={21} /></span><div><span className="eyebrow">CURRENT SESSION</span><h2>{status?.running ? status.paused ? "Paused" : "Running" : "Stopped"}</h2></div></div>
          <p>Simulated GPS updates are submitted through the tracking event API and broadcast to connected dashboards.</p>
          <div className="simulation-facts">
            <div><span>Session ID</span><strong>{status?.sessionId ? `${status.sessionId.slice(0, 8)}…` : "No active session"}</strong></div>
            <div><span>Started</span><strong>{status?.startedAt ? new Date(status.startedAt).toLocaleString() : "—"}</strong></div>
            <div><span>Tick interval</span><strong>{((status?.intervalMs || 5000) / 1000).toFixed(1)} seconds</strong></div>
          </div>
          <div className="simulation-actions">
            {!status?.running && <button className="button button-primary" disabled={working} onClick={() => runAction("start")}><CirclePlay size={17} /> Start simulation</button>}
            {status?.running && !status.paused && <button className="button button-primary" disabled={working} onClick={() => runAction("pause")}><CirclePause size={17} /> Pause</button>}
            {status?.running && status.paused && <button className="button button-primary" disabled={working} onClick={() => runAction("resume")}><CirclePlay size={17} /> Resume</button>}
            <button className="button button-secondary" disabled={working} onClick={() => {
              if (window.confirm("Reset this demo session? Shipment states return to Created; prior events remain in the audit history.")) runAction("reset");
            }}><RotateCcw size={16} /> Reset demo</button>
          </div>
        </section>
        <section className="panel simulation-info-card">
          <div className="panel-heading"><div><span className="eyebrow">SAFE DEMONSTRATION</span><h2>How simulation works</h2></div><ShieldCheck size={20} /></div>
          <ul className="simulation-list">
            <li><span className="simulation-list-icon"><CirclePlay size={16} /></span><span><strong>Route-based movement</strong><small>Vehicles progress through configured geographic waypoints; coordinates are labeled as simulated.</small></span></li>
            <li><span className="simulation-list-icon"><Activity size={16} /></span><span><strong>Real-time event pipeline</strong><small>Each update is validated, saved to the event history, then broadcast over Socket.IO.</small></span></li>
            <li><span className="simulation-list-icon"><TimerReset size={16} /></span><span><strong>Safe reset</strong><small>Only demo shipments in the selected session are reset. Historical events are preserved.</small></span></li>
          </ul>
        </section>
      </div>
      <div className="simulation-note"><ShieldCheck size={16} /> Demo records are marked in the database and are separate from live operational shipments.</div>
    </div>
  );
}
