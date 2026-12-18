import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Boxes, PackageCheck, TrendingUp } from "lucide-react";
import { Link } from "react-router-dom";
import { api, getErrorMessage, unwrap } from "../services/api";
import { useLive } from "../context/LiveContext";
import { ErrorState, SectionTitle } from "./UI";

export default function CommandCenterInsights() {
  const { revision } = useLive();
  const [inventory, setInventory] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [scorecards, setScorecards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      const [inventoryResponse, supplierResponse, scorecardResponse] = await Promise.all([
        api.get("/assistant/insights"),
        api.get("/suppliers"),
        api.get("/suppliers/scorecard")
      ]);
      setInventory(unwrap(inventoryResponse).items);
      setSuppliers(unwrap(supplierResponse).suppliers);
      setScorecards(unwrap(scorecardResponse).scorecards);
      setError("");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      if (showLoading) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const intervalId = window.setInterval(() => load(false), 60_000);
    return () => window.clearInterval(intervalId);
  }, [load, revision]);

  const inventoryCounts = useMemo(() => ({
    critical: inventory.filter(({ status }) => status === "CRITICAL").length,
    reorder: inventory.filter(({ status }) => status === "REORDER").length,
    healthy: inventory.filter(({ status }) => status === "HEALTHY").length
  }), [inventory]);
  const rankedSuppliers = useMemo(() => {
    const suppliersById = new Map(suppliers.map((supplier) => [supplier._id, supplier]));
    return scorecards
      .filter(({ reliabilityScore }) => reliabilityScore !== null)
      .map((scorecard) => ({ ...scorecard, name: suppliersById.get(scorecard.supplierId)?.name || "Supplier" }))
      .sort((left, right) => right.reliabilityScore - left.reliabilityScore
        || right.onTimeSampleCount - left.onTimeSampleCount)
      .slice(0, 4);
  }, [scorecards, suppliers]);

  return (
    <div className="command-center-insights">
      <section className="panel command-insight-panel">
        <SectionTitle title="Inventory health" action={<Link className="text-link" to="/inventory-predictor">Open forecast <ArrowRight size={14} /></Link>} />
        {error ? <ErrorState message={error} onRetry={load} /> : loading ? <div className="command-insight-empty">Loading inventory insights…</div> : (
          <>
            <div className="command-inventory-counts">
              <span className="is-critical"><strong>{inventoryCounts.critical}</strong>Critical</span>
              <span className="is-reorder"><strong>{inventoryCounts.reorder}</strong>Reorder</span>
              <span className="is-healthy"><strong>{inventoryCounts.healthy}</strong>Healthy</span>
            </div>
            <div className="command-insight-items">
              {inventory.filter(({ status }) => status !== "HEALTHY").slice(0, 3).map((item) => (
                <div key={item.itemCode}><Boxes size={14} /><span><strong>{item.productName}</strong><small>{item.warehouse} · {item.daysUntilStockout} days cover</small></span><b>{item.status}</b></div>
              ))}
              {!inventory.filter(({ status }) => status !== "HEALTHY").length && <span className="command-insight-empty">No current reorder risks in the inventory forecast.</span>}
            </div>
          </>
        )}
      </section>
      <section className="panel command-insight-panel">
        <SectionTitle title="Supplier reliability" action={<Link className="text-link" to="/suppliers">Open scorecards <ArrowRight size={14} /></Link>} />
        {error ? <ErrorState message={error} onRetry={load} /> : loading ? <div className="command-insight-empty">Loading supplier records…</div> : rankedSuppliers.length ? (
          <div className="command-supplier-rankings">
            {rankedSuppliers.map((supplier, index) => (
              <div key={supplier.supplierId}>
                <span className="command-supplier-rank">{index + 1}</span>
                <PackageCheck size={14} />
                <strong>{supplier.name}</strong>
                <span>{supplier.reliabilityScore}% on-time</span>
                <small>{supplier.onTimeSampleCount} dated deliveries{supplier.reliabilitySampleStatus === "LIMITED_HISTORY" ? " · limited sample" : ""}</small>
              </div>
            ))}
          </div>
        ) : (
          <div className="command-insight-empty"><TrendingUp size={14} />No supplier has a dated delivery history yet.</div>
        )}
      </section>
    </div>
  );
}
