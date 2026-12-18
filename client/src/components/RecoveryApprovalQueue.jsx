import { useCallback, useEffect, useState } from "react";
import { ArrowRight, ClipboardList } from "lucide-react";
import { Link } from "react-router-dom";
import { api, getErrorMessage, unwrap } from "../services/api";
import { useLive } from "../context/LiveContext";
import { ErrorState, SectionTitle } from "./UI";

export default function RecoveryApprovalQueue() {
  const { revision } = useLive();
  const [plans, setPlans] = useState([]);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const { plans: pendingPlans } = unwrap(await api.get("/recovery/plans", { params: { status: "PENDING_APPROVAL" } }));
      setPlans(pendingPlans);
      setError("");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }, []);

  useEffect(() => { load(); }, [load, revision]);

  return (
    <section className="panel recovery-queue-panel">
      <SectionTitle
        title="Pending recovery approvals"
        action={<Link className="text-link" to="/recovery">Open recovery center <ArrowRight size={14} /></Link>}
      />
      {error && <ErrorState message={error} onRetry={load} />}
      {!error && plans.length === 0 && <div className="recovery-queue-empty">No recovery plans are awaiting approval.</div>}
      {!!plans.length && (
        <div className="recovery-queue-list">
          {plans.slice(0, 4).map((plan) => {
            const recommended = plan.strategies.find(({ strategyId }) => strategyId === plan.recommendedStrategyId);
            return (
              <article key={plan._id}>
                <span className="recovery-queue-icon"><ClipboardList size={15} /></span>
                <div>
                  <strong>{plan.orderReference}</strong>
                  <span>{plan.problem}</span>
                  <small>{recommended ? `Recommended: ${recommended.label} · ${recommended.estimatedDeliveryHours}h · $${recommended.estimatedCost.toFixed(2)}` : "Recommendation unavailable"}</small>
                </div>
                <Link to={`/recovery?simulationId=${plan.simulationId}`} aria-label={`Review ${plan.orderReference}`}>
                  <ArrowRight size={15} />
                </Link>
              </article>
            );
          })}
        </div>
      )}
      <div className="recovery-queue-footnote">All entries shown here are isolated digital-twin plans; execution requires administrator approval.</div>
    </section>
  );
}
