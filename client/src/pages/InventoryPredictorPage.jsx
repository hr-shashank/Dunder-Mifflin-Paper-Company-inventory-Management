import { useCallback, useEffect, useMemo, useState } from "react";
import { Boxes, PackageCheck, RefreshCw, Search, ShieldAlert, TrendingUp } from "lucide-react";
import { api, getErrorMessage, unwrap } from "../services/api";
import { ErrorState, EmptyState, LoadingState, OverviewMetrics, PageHeader } from "../components/UI";

const filters = [
  { value: "ALL", label: "All items" },
  { value: "AT_RISK", label: "Needs attention" },
  { value: "CRITICAL", label: "Critical" },
  { value: "REORDER", label: "Reorder" },
  { value: "HEALTHY", label: "Healthy" }
];

const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

function formatNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? numberFormat.format(number) : "—";
}

function formatStockoutDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default function InventoryPredictorPage() {
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);
  const [filter, setFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      const { summary: nextSummary, items: nextItems } = unwrap(await api.get("/assistant/insights"));
      setSummary(nextSummary);
      setItems(nextItems);
      setLastUpdated(new Date());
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
  }, [load]);

  const counts = useMemo(() => ({
    critical: items.filter((item) => item.status === "CRITICAL").length,
    reorder: items.filter((item) => item.status === "REORDER").length,
    healthy: items.filter((item) => item.status === "HEALTHY").length
  }), [items]);

  const visibleItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return items.filter((item) => {
      const matchesFilter = filter === "ALL"
        || (filter === "AT_RISK" && item.status !== "HEALTHY")
        || item.status === filter;
      const matchesSearch = !query || [
        item.itemCode,
        item.productName,
        item.warehouse,
        item.supplier
      ].some((value) => String(value || "").toLowerCase().includes(query));
      return matchesFilter && matchesSearch;
    });
  }, [filter, items, search]);

  return (
    <div className="page">
      <PageHeader
        eyebrow="CHECKPOINT 2 · INVENTORY PREDICTOR"
        title="Inventory predictor"
        description="Read-only forecasts refresh every minute while this page is open. No purchase orders or stock quantities are changed automatically."
        actions={<button className="button button-secondary" onClick={load} disabled={loading}><RefreshCw size={16} /> Refresh predictions</button>}
      />

      {error && <ErrorState message={error} onRetry={load} />}

      <section className="panel predictor-intro">
        <span className="predictor-intro-icon"><TrendingUp size={21} /></span>
        <div>
          <span className="eyebrow">SHORTAGE FORECAST</span>
          <h2>Predict before stock runs out</h2>
          <p>{summary || "Forecasts combine on-hand stock, average daily demand, supplier lead time, and safety stock."}</p>
          <small className="predictor-updated">
            {lastUpdated
              ? `Last refreshed ${lastUpdated.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
              : "Waiting for the first forecast"}
          </small>
        </div>
      </section>

      <OverviewMetrics
        className="predictor-summary-grid"
        items={[
          { label: "Tracked items", value: items.length, detail: "Forecasted across warehouses", icon: Boxes, tone: "blue" },
          { label: "Critical", value: counts.critical, detail: "Projected to run out by lead time", icon: ShieldAlert, tone: "pink" },
          { label: "At reorder point", value: counts.reorder, detail: "Reorder recommended", icon: TrendingUp, tone: "amber" },
          { label: "Healthy", value: counts.healthy, detail: "Above reorder point", icon: PackageCheck, tone: "teal" }
        ]}
      />

      <section className="panel predictor-table-panel">
        <div className="predictor-toolbar">
          <label className="search-field">
            <Search size={16} />
            <input
              aria-label="Search inventory forecasts"
              placeholder="Search product, warehouse, supplier or code"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <div className="predictor-filters" role="group" aria-label="Filter inventory forecasts">
            {filters.map((option) => (
              <button
                className={`button button-small ${filter === option.value ? "button-primary" : "button-secondary"}`}
                key={option.value}
                onClick={() => setFilter(option.value)}
                aria-pressed={filter === option.value}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {loading && !items.length ? <LoadingState label="Calculating inventory forecasts…" /> : visibleItems.length ? (
          <div className="table-scroll">
            <table className="data-table predictor-table" aria-label="Inventory shortage and reorder forecasts">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Warehouse / supplier</th>
                  <th>On hand</th>
                  <th>Daily demand</th>
                  <th>Days of cover</th>
                  <th>Lead time</th>
                  <th>Safety stock</th>
                  <th>Reorder point</th>
                  <th>Suggested order</th>
                  <th>Est. stockout</th>
                  <th>Forecast</th>
                </tr>
              </thead>
              <tbody>
                {visibleItems.map((item) => (
                  <tr key={item.itemCode}>
                    <td>
                      <div className="product-cell">
                        <strong>{item.productName}</strong>
                        <span>{item.itemCode}</span>
                      </div>
                    </td>
                    <td>
                      <div className="predictor-location">
                        <strong>{item.warehouse}</strong>
                        <small>{item.supplier}</small>
                      </div>
                    </td>
                    <td>{formatNumber(item.quantityOnHand)} {item.unit}</td>
                    <td>{formatNumber(item.averageDailyDemand)} {item.unit}/day</td>
                    <td>{formatNumber(item.daysUntilStockout)} days</td>
                    <td>{formatNumber(item.supplierLeadTimeDays)} days</td>
                    <td>{formatNumber(item.safetyStock)} {item.unit}</td>
                    <td>{formatNumber(item.reorderPoint)} {item.unit}</td>
                    <td>{item.recommendedOrderQuantity > 0 ? `${formatNumber(item.recommendedOrderQuantity)} ${item.unit}` : "No reorder"}</td>
                    <td>{formatStockoutDate(item.estimatedStockoutDate)}</td>
                    <td><span className={`predictor-status predictor-status-${item.status.toLowerCase()}`}>{item.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title={items.length ? "No forecasts match" : "No inventory to forecast"}
            description={items.length ? "Try another search or forecast filter." : "Load inventory records to see shortage predictions and reorder guidance."}
          />
        )}
      </section>

      <div className="panel predictor-method">
        <strong>How the forecast works</strong>
        <span>Forecasts refresh every 60 seconds while this page is open. Days of cover = on-hand stock ÷ average daily demand. The reorder point includes supplier lead-time demand plus safety stock. Suggested orders target 14 days of coverage after lead time; verify counts before ordering.</span>
      </div>
    </div>
  );
}
