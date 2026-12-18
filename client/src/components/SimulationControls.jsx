import { useCallback, useEffect, useState } from "react";
import { Activity, CirclePause, CirclePlay, RotateCcw } from "lucide-react";
import { api, getErrorMessage, unwrap } from "../services/api";
import { ErrorState, LoadingState } from "./UI";
import { useLive } from "../context/LiveContext";

export default function SimulationControls({ compact = false }) {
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
      const result = unwrap(response);
      setStatus(result);
      const labels = { start: "started", pause: "paused", resume: "resumed" };
      setMessage(action === "reset"
        ? `Reset ${result.resetCount} demo shipments. Existing event history was preserved.`
        : `Simulation ${labels[action]}.`);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setWorking(false);
    }
  }

  const actions = (
    <>
      {!status?.running && <button className="button button-primary" disabled={working} onClick={() => runAction("start")}><CirclePlay size={17} />{compact ? "Start live simulation" : "Start simulation"}</button>}
      {status?.running && !status.paused && <button className="button button-primary" disabled={working} onClick={() => runAction("pause")}><CirclePause size={17} /> Pause</button>}
      {status?.running && status.paused && <button className="button button-primary" disabled={working} onClick={() => runAction("resume")}><CirclePlay size={17} /> Resume</button>}
      <button className="button button-secondary" disabled={working} onClick={() => {
        if (window.confirm("Reset this demo session? Shipment states return to Created; prior events remain in the audit history.")) runAction("reset");
      }}><RotateCcw size={16} /> Reset demo</button>
    </>
  );

  if (loading) {
    return <div className={compact ? "simulation-control-stack simulation-control-stack-compact" : "simulation-control-stack"}><LoadingState label="Checking simulation status…" /></div>;
  }

  return (
    <div className={compact ? "simulation-control-stack simulation-control-stack-compact" : "simulation-control-stack"}>
      {error && <ErrorState message={error} onRetry={load} />}
      {message && <div className="success-banner"><span>{message}</span></div>}
      <section className={`panel simulation-status-card ${compact ? "simulation-status-card-compact" : ""}`}>
        <div className={`simulation-status-heading ${compact ? "simulation-status-heading-compact" : ""}`}>
          <span className={`simulation-status-icon ${status?.running && !status?.paused ? "is-running" : ""}`}><Activity size={21} /></span>
          <div><span className="eyebrow">{compact ? "LIVE SIMULATION" : "CURRENT SESSION"}</span><h2>{status?.running ? status.paused ? "Paused" : "Running" : "Stopped"}</h2></div>
          {compact && <div className="simulation-actions simulation-actions-compact">{actions}</div>}
        </div>
        {!compact && <p>Simulated GPS updates are submitted through the tracking event API and broadcast to connected dashboards.</p>}
        <div className="simulation-facts">
          <div><span>Session ID</span><strong>{status?.sessionId ? `${status.sessionId.slice(0, 8)}…` : "No active session"}</strong></div>
          <div><span>Started</span><strong>{status?.startedAt ? new Date(status.startedAt).toLocaleString() : "—"}</strong></div>
          <div><span>Tick interval</span><strong>{((status?.intervalMs || 5000) / 1000).toFixed(1)} seconds</strong></div>
        </div>
        {!compact && <div className="simulation-actions">{actions}</div>}
      </section>
    </div>
  );
}
