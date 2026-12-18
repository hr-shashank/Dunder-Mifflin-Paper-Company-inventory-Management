import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { api, getErrorMessage, unwrap } from "../services/api";
import { formatDate } from "../utils/format";
import { ErrorState, LoadingState, SectionTitle } from "./UI";
import { useLive } from "../context/LiveContext";

function modelMessage(model) {
  if (model.status === "validated") {
    return `Python model validated · ROC AUC ${Math.round((model.validation?.rocAuc || 0) * 100)}% · ${model.trainingSamples} delivery outcomes`;
  }
  if (model.status === "insufficient_data") {
    return `ML predictions withheld: ${model.reason}`;
  }
  if (model.status === "validation_failed") {
    return `ML predictions withheld: ${model.reason}`;
  }
  return `ML predictions unavailable: ${model.reason || "check the API logs"}`;
}

export default function RiskRadar() {
  const { revision } = useLive();
  const [radar, setRadar] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRadar(unwrap(await api.get("/risk/shipments")));
      setError("");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load, revision]);

  return (
    <section className="panel risk-radar-panel">
      <SectionTitle
        title="Predictive shipment risk radar"
        action={<button className="button button-secondary button-small" onClick={load} disabled={loading}><RefreshCw size={14} /> Refresh</button>}
      />
      {error && <ErrorState message={error} onRetry={load} />}
      {loading && !radar ? <LoadingState label="Analysing shipment risk…" /> : radar && (
        <>
          <div className="risk-radar-summary">
            <span><strong>{radar.summary.critical}</strong> critical</span>
            <span><strong>{radar.summary.high}</strong> high risk</span>
            <span><strong>{radar.summary.missingGps}</strong> missing GPS</span>
            <span><strong>{radar.summary.routeDeviations}</strong> off route</span>
          </div>
          <p className={`risk-radar-model risk-radar-model-${radar.model.status}`}>{modelMessage(radar.model)}</p>
          <div className="risk-radar-list">
            {radar.alerts.filter((alert) => alert.riskScore > 0).slice(0, 5).map((alert) => (
              <article className="risk-radar-item" key={alert.shipmentId}>
                <span className={`risk-radar-level risk-radar-level-${alert.riskLevel.toLowerCase()}`}>{alert.riskLevel}</span>
                <div className="risk-radar-copy">
                  <Link to={`/shipments/${alert.shipmentId}`}>{alert.trackingId} · {alert.orderReference}</Link>
                  <span>{alert.customer} · {alert.productName} · {alert.quantity} {alert.unit}</span>
                  {alert.reasons.map((reason) => <small key={reason.code}><AlertTriangle size={12} />{reason.evidence}</small>)}
                </div>
              </article>
            ))}
            {!radar.alerts.some((alert) => alert.riskScore > 0) && <div className="risk-radar-empty">No active shipments are currently flagged.</div>}
          </div>
          <div className="risk-radar-footer">
            <span>Updated {formatDate(radar.generatedAt)}</span>
            <Link to="/shipments">Review shipments <ArrowRight size={14} /></Link>
          </div>
        </>
      )}
    </section>
  );
}
