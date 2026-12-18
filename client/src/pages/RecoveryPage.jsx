import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, ClipboardList, LoaderCircle, MapPinned, Package, RefreshCw, ShieldCheck } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { api, getErrorMessage, unwrap } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useLive } from "../context/LiveContext";
import { ErrorState, PageHeader, SectionTitle } from "../components/UI";

function money(value) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value || 0);
}

function hours(value) {
  return `${Number(value || 0).toFixed(1)} hours`;
}

function scenarioDataEvent(scenario) {
  return scenario?.scenarioData?.disruption?.additionalEvent?.description || "";
}

function RecoveryStrategy({ strategy, selected, onSelect, disabled }) {
  return (
    <article className={`recovery-strategy ${strategy.feasible ? "is-feasible" : "is-infeasible"} ${selected ? "is-selected" : ""}`}>
      <label className="recovery-strategy-select">
        <input
          type="radio"
          name="recovery-strategy"
          value={strategy.strategyId}
          checked={selected}
          onChange={() => onSelect(strategy.strategyId)}
          disabled={disabled || !strategy.feasible}
        />
        <span>
          <strong>{strategy.label}</strong>
          {strategy.strategyId === strategy.recommendedStrategyId && <small>Recommended</small>}
        </span>
      </label>
      <span className={`recovery-feasibility ${strategy.feasible ? "feasible" : "infeasible"}`}>
        {strategy.feasible ? "Feasible" : "Not feasible"}
      </span>
      <div className="recovery-strategy-metrics">
        <span><small>Estimated delivery</small><strong>{hours(strategy.estimatedDeliveryHours)}</strong></span>
        <span><small>Estimated cost</small><strong>{money(strategy.estimatedCost)}</strong></span>
        <span><small>Due window</small><strong>{hours(strategy.dueWindowHours)}</strong></span>
      </div>
      <div className="recovery-strategy-impact">
        <strong>Inventory impact</strong>
        <span>{strategy.inventoryImpact.destinationStartingBoxes} current + {strategy.inventoryImpact.transferredBoxes} transferred + {strategy.inventoryImpact.supplierBoxes} sourced = {strategy.inventoryImpact.destinationAfterDeliveryBoxes} boxes at destination</span>
      </div>
      {strategy.infeasibleReason && <p className="recovery-infeasible-reason">{strategy.infeasibleReason}</p>}
      {!!strategy.transferAllocations?.length && (
        <div className="recovery-allocation-list">
          {strategy.transferAllocations.map((allocation) => (
            <span key={allocation.sourceWarehouseCode}>
              Transfer {allocation.quantityBoxes} boxes from {allocation.sourceWarehouseCode} · {allocation.route.estimatedRoadDistanceKm} km local estimate
            </span>
          ))}
        </div>
      )}
      {!!strategy.supplierAllocations?.length && (
        <div className="recovery-allocation-list">
          {strategy.supplierAllocations.map((allocation) => (
            <span key={allocation.supplierCode}>
              Source {allocation.quantityBoxes} boxes from {allocation.supplierCode} · {hours(allocation.leadTimeHours)} lead time · historical on-time {allocation.historicalOnTimeRate == null ? "unrated" : `${allocation.historicalOnTimeRate}% (${allocation.historicalDeliverySamples} dated deliveries)`}
            </span>
          ))}
        </div>
      )}
      <small className="recovery-route-note">Route method: {strategy.routeMethod?.replaceAll("_", " ").toLowerCase()}</small>
    </article>
  );
}

export default function RecoveryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedScenarioId = searchParams.get("simulationId") || "";
  const { user } = useAuth();
  const { revision } = useLive();
  const [scenario, setScenario] = useState(null);
  const [plans, setPlans] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [selectedStrategyId, setSelectedStrategyId] = useState("");
  const [disruptionType, setDisruptionType] = useState("MISSING_SHIPMENT");
  const [disruptionValue, setDisruptionValue] = useState("24");
  const [warehouseCode, setWarehouseCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const canApprove = user?.role === "ADMIN";
  const canViewAudit = ["ADMIN", "LOGISTICS_MANAGER"].includes(user?.role);

  const load = useCallback(async (scenarioIdOverride = "") => {
    setLoading(true);
    try {
      const { plans: loadedPlans } = unwrap(await api.get("/recovery/plans"));
      setPlans(loadedPlans);
      const linkedPlan = loadedPlans.find((plan) => String(plan.simulationId) === requestedScenarioId);
      const scenarioId = scenarioIdOverride || requestedScenarioId || (linkedPlan ? String(linkedPlan.simulationId) : "");
      if (scenarioId) {
        const { scenario: loadedScenario } = unwrap(await api.get(`/digital-twin/scenarios/${scenarioId}`));
        setScenario(loadedScenario);
        const planForScenario = loadedPlans.find((plan) => String(plan.simulationId) === scenarioId);
        setSelectedStrategyId(planForScenario?.selectedStrategyId || planForScenario?.recommendedStrategyId || "");
        if (canViewAudit) {
          const { logs } = unwrap(await api.get(`/recovery/scenarios/${scenarioId}/audit`));
          setAuditLogs(logs);
        }
      } else {
        setScenario(null);
        setAuditLogs([]);
      }
      setError("");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [canViewAudit, requestedScenarioId]);

  useEffect(() => { load(); }, [load, revision]);

  const scenarioPlans = useMemo(
    () => plans.filter((plan) => String(plan.simulationId) === String(scenario?._id)),
    [plans, scenario?._id]
  );
  const plan = scenarioPlans.find(({ status }) => ["PENDING_APPROVAL", "APPROVED"].includes(status))
    || scenarioPlans.find(({ status }) => status === "EXECUTED")
    || null;
  const strategies = plan?.strategies || [];
  const inventory = scenario?.currentState?.inventory || [];
  const order = scenario?.scenarioData?.order;
  const destinationStock = inventory.find((stock) => String(stock.warehouseId) === String(order?.destinationWarehouseId));
  const primarySupplier = scenario?.scenarioData?.suppliers?.find(
    (supplier) => String(supplier.supplierId) === String(scenario?.scenarioData?.disruption?.primarySupplierId)
  );

  async function runAction(actionName, action, successMessage) {
    setBusy(actionName);
    setError("");
    setNotice("");
    try {
      const actionResult = await action();
      const scenarioId = typeof actionResult === "string" ? actionResult : "";
      setNotice(successMessage);
      await load(scenarioId);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy("");
    }
  }

  function startScenario() {
    runAction("scenario", async () => {
      const { scenario: createdScenario } = unwrap(await api.post("/digital-twin/urgent-order"));
      setSearchParams({ simulationId: createdScenario._id });
      return createdScenario._id;
    }, "Isolated urgent-order scenario is ready.");
  }

  function compareStrategies() {
    if (!scenario) return;
    runAction("compare", async () => {
      const { plan: createdPlan } = unwrap(await api.post("/recovery/plans", { simulationId: scenario._id }));
      setSelectedStrategyId(createdPlan.selectedStrategyId || createdPlan.recommendedStrategyId);
      return String(scenario._id);
    }, "Recovery strategies compared. No operational records were changed.");
  }

  function applyDisruption(event) {
    event.preventDefault();
    if (!scenario) return;
    const disruption = { type: disruptionType };
    if (disruptionType === "SUPPLIER_DELAY" || disruptionType === "VEHICLE_BREAKDOWN") {
      disruption.delayHours = Number(disruptionValue);
    } else if (disruptionType === "WAREHOUSE_SHORTAGE") {
      disruption.warehouseCode = warehouseCode || inventory[0]?.warehouseCode || "";
      disruption.quantityBoxes = Number(disruptionValue);
    } else if (disruptionType === "DEMAND_SURGE") {
      disruption.increasePercent = Number(disruptionValue);
    } else if (disruptionType === "ROAD_CLOSURE") {
      disruption.roadFactor = Number(disruptionValue);
    }

    runAction("disruption", async () => {
      await api.post(`/digital-twin/scenarios/${scenario._id}/disruptions`, disruption);
      return String(scenario._id);
    }, "What-if disruption applied to the isolated digital twin. Existing pending plans were invalidated.");
  }

  function approveSelected() {
    if (!plan || !selectedStrategyId) return;
    runAction("approve",
      () => api.post(`/recovery/plans/${plan._id}/approve`, { strategyId: selectedStrategyId }),
      "Selected strategy approved. Execute it to apply changes in the isolated demo twin."
    );
  }

  function executeApproved() {
    if (!plan) return;
    runAction("execute",
      () => api.post(`/recovery/plans/${plan._id}/execute`),
      "Approved recovery executed in the isolated demo twin; shipment, inventory, and notification snapshots were updated."
    );
  }

  return (
    <div className="page recovery-page">
      <PageHeader
        eyebrow="AUTONOMOUS RECOVERY"
        title="Recovery center"
        description="Investigate a disruption, compare evidence-backed options, and require administrator approval before execution."
        actions={(
          <button className="button button-primary" onClick={startScenario} disabled={Boolean(busy)}>
            {busy === "scenario" ? <LoaderCircle className="spin" size={15} /> : <RefreshCw size={15} />}
            {scenario?.status === "RECOVERED" ? "Start fresh demo scenario" : "Load urgent-order demo"}
          </button>
        )}
      />

      <div className="recovery-demo-notice">
        <ShieldCheck size={17} />
        <div>
          <strong>Simulation data is isolated from live operations.</strong>
          <span>Supplier and warehouse identities/coordinates come from database reference records. Box stock, prices, capacities, and lead times are clearly marked synthetic demo assumptions. Approval/execution updates only the digital-twin simulation record, not live shipments or inventory.</span>
        </div>
      </div>
      {error && <ErrorState message={error} onRetry={() => load()} />}
      {notice && <div className="recovery-action-notice" role="status"><CheckCircle2 size={16} />{notice}</div>}
      {loading && !scenario && <div className="loading-state"><LoaderCircle className="spin" size={18} />Loading recovery workspace…</div>}

      {!scenario && !loading && (
        <section className="panel recovery-empty">
          <Package size={23} />
          <strong>No demo scenario loaded</strong>
          <span>Start the isolated 1,000-box order scenario to investigate the delayed supplier and limited warehouse stock.</span>
          <button className="button button-primary" onClick={startScenario} disabled={Boolean(busy)}>Start scenario</button>
        </section>
      )}

      {scenario && (
        <>
          <section className="panel recovery-scenario-panel">
            <SectionTitle title="Disruption snapshot" action={<span className={`recovery-state state-${scenario.status.toLowerCase()}`}>{scenario.status}</span>} />
            <div className="recovery-scenario-grid">
              <div><small>Urgent order</small><strong>{order?.quantity} {order?.unit}</strong><span>{order?.orderReference} · {order?.productName}</span></div>
              <div><small>Destination stock</small><strong>{destinationStock?.availableBoxes ?? 0} boxes</strong><span>{order?.destinationWarehouseCode} · synthetic snapshot</span></div>
              <div><small>Primary supplier</small><strong>{primarySupplier?.supplierCode || "Unknown"}</strong><span>{primarySupplier?.availability === "FAILED" ? "Unavailable in this scenario" : `Delayed ${scenario.scenarioData.disruption.primarySupplierDelayHours} hours`}</span></div>
              <div><small>Order due window</small><strong>{new Date(order?.dueAt).toLocaleString()}</strong><span>Current scenario revision {scenario.currentState.revision || 0}</span></div>
            </div>
            <div className="recovery-stock-list">
              {inventory.map((stock) => <span key={stock.warehouseCode}><strong>{stock.warehouseCode}</strong> {stock.availableBoxes} demo boxes</span>)}
            </div>
            <div className="recovery-assumptions">
              <MapPinned size={14} />
              <span>Local route estimates only · no external traffic/route provider. Synthetic inventory/cost/capacity inputs are not operational facts.</span>
            </div>
            {scenarioDataEvent(scenario) && <div className="recovery-active-disruption">{scenarioDataEvent(scenario)}</div>}
            {scenario.status === "DISRUPTED" && (
              <form className="recovery-disruption-form" onSubmit={applyDisruption}>
                <strong>Simulate another what-if event</strong>
                <label>
                  Disruption type
                  <select value={disruptionType} onChange={(event) => {
                    const nextType = event.target.value;
                    setDisruptionType(nextType);
                    setDisruptionValue(nextType === "ROAD_CLOSURE" ? "1.5" : nextType === "DEMAND_SURGE" ? "25" : nextType === "WAREHOUSE_SHORTAGE" ? "100" : "24");
                  }}>
                    <option value="SUPPLIER_FAILURE">Supplier failure</option>
                    <option value="SUPPLIER_DELAY">Additional supplier delay</option>
                    <option value="MISSING_SHIPMENT">Missing shipment / GPS outage</option>
                    <option value="WAREHOUSE_SHORTAGE">Warehouse stock shortage</option>
                    <option value="VEHICLE_BREAKDOWN">Vehicle breakdown</option>
                    <option value="DEMAND_SURGE">Demand increase</option>
                    <option value="ROAD_CLOSURE">Road closure / detour</option>
                  </select>
                </label>
                {disruptionType === "WAREHOUSE_SHORTAGE" && (
                  <label>
                    Warehouse
                    <select value={warehouseCode || inventory[0]?.warehouseCode || ""} onChange={(event) => setWarehouseCode(event.target.value)}>
                      {inventory.map((stock) => <option value={stock.warehouseCode} key={stock.warehouseCode}>{stock.warehouseCode}</option>)}
                    </select>
                  </label>
                )}
                {disruptionType !== "MISSING_SHIPMENT" && disruptionType !== "SUPPLIER_FAILURE" && (
                  <label>
                    {disruptionType === "SUPPLIER_DELAY" || disruptionType === "VEHICLE_BREAKDOWN"
                      ? "Additional hours"
                      : disruptionType === "WAREHOUSE_SHORTAGE" ? "Boxes removed" : disruptionType === "DEMAND_SURGE" ? "Demand increase (%)" : "Detour factor"}
                    <input
                      type="number"
                      min={disruptionType === "ROAD_CLOSURE" ? "1.25" : "1"}
                      max={disruptionType === "ROAD_CLOSURE" ? "5" : disruptionType === "DEMAND_SURGE" ? "500" : "1000"}
                      step={disruptionType === "ROAD_CLOSURE" ? "0.05" : "1"}
                      value={disruptionValue}
                      onChange={(event) => setDisruptionValue(event.target.value)}
                    />
                  </label>
                )}
                <button className="button button-secondary" type="submit" disabled={Boolean(busy)}>
                  {busy === "disruption" ? <LoaderCircle className="spin" size={15} /> : <RefreshCw size={15} />}
                  Apply event to demo twin
                </button>
                <small>Changing a scenario invalidates any pending recovery plan; investigate again before approval.</small>
              </form>
            )}
            {scenario.status === "DISRUPTED" && (
              <button className="button button-secondary" onClick={compareStrategies} disabled={Boolean(busy)}>
                {busy ? <LoaderCircle className="spin" size={15} /> : <ClipboardList size={15} />}
                Investigate and compare recovery strategies
              </button>
            )}
          </section>

          {plan && (
            <section className="panel recovery-plan-panel">
              <SectionTitle
                title="Explainable recovery plan"
                action={<span className={`recovery-state state-${plan.status.toLowerCase()}`}>{plan.status.replaceAll("_", " ")}</span>}
              />
              <p className="recovery-problem">{plan.problem}</p>
              <div className="recovery-explainability">
                <div><strong>Evidence</strong>{plan.evidence.map((item) => <span key={item}>{item}</span>)}</div>
                <div><strong>Data used</strong>{plan.dataUsed.map((item) => <span key={item}>{item}</span>)}</div>
                <div><strong>Recommendation rule</strong><span>{plan.explanation.recommendationRule}</span></div>
                <div><strong>Confidence and uncertainty</strong><span>{plan.explanation.confidence}</span>{plan.explanation.uncertainty.map((item) => <span key={item}>{item}</span>)}</div>
              </div>
              <div className="recovery-strategy-list">
                {strategies.map((strategy) => (
                  <RecoveryStrategy
                    key={strategy.strategyId}
                    strategy={{ ...strategy, recommendedStrategyId: plan.recommendedStrategyId }}
                    selected={(plan.selectedStrategyId || selectedStrategyId) === strategy.strategyId}
                    onSelect={setSelectedStrategyId}
                    disabled={plan.status !== "PENDING_APPROVAL" || Boolean(busy)}
                  />
                ))}
              </div>
              {plan.status === "PENDING_APPROVAL" && canApprove && (
                <button className="button button-primary" onClick={approveSelected} disabled={!selectedStrategyId || Boolean(busy)}>
                  <ShieldCheck size={15} />Approve selected strategy
                </button>
              )}
              {plan.status === "PENDING_APPROVAL" && !canApprove && (
                <div className="recovery-pending-note">Human approval is pending. An administrator must select and approve a strategy.</div>
              )}
              {plan.status === "APPROVED" && canApprove && (
                <button className="button button-primary" onClick={executeApproved} disabled={Boolean(busy)}>
                  <CheckCircle2 size={15} />Execute approved demo recovery
                </button>
              )}
              {plan.status === "APPROVED" && !canApprove && (
                <div className="recovery-pending-note">Approved by an administrator. An administrator must execute the recovery.</div>
              )}
              {plan.status === "EXECUTED" && (
                <div className="recovery-action-notice"><CheckCircle2 size={16} />Demo recovery executed at {new Date(plan.executedAt).toLocaleString()}.</div>
              )}
            </section>
          )}

          {canViewAudit && (
            <section className="panel recovery-audit-panel">
              <SectionTitle title="Recovery audit history" />
              {auditLogs.length ? (
                <div className="recovery-audit-list">
                  {auditLogs.map((entry) => (
                    <article key={entry._id}>
                      <strong>{entry.action.replaceAll("_", " ").toLowerCase()}</strong>
                      <span>{entry.details?.strategyId || entry.details?.orderReference || "Recovery event"} · {entry.details?.isDemo ? "demo only" : "operational"}</span>
                      <time>{new Date(entry.createdAt).toLocaleString()}</time>
                    </article>
                  ))}
                </div>
              ) : <p className="recovery-audit-empty">No recovery audit events for this scenario yet.</p>}
            </section>
          )}
        </>
      )}
    </div>
  );
}
