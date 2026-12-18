import { useCallback, useEffect, useState } from "react";
import { Building2, CircleCheck, CircleX, MapPin, MapPinned, PackageCheck, RefreshCw, Warehouse, ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { api, getErrorMessage, unwrap } from "../services/api";
import { coordinates } from "../utils/format";
import { EmptyState, ErrorState, LoadingState, OverviewMetrics, PageHeader } from "../components/UI";
import { useAuth } from "../context/AuthContext";

export default function DirectoryPage({ kind }) {
  const isSupplier = kind === "suppliers";
  const endpoint = isSupplier ? "/suppliers" : "/warehouses";
  const { user } = useAuth();
  const canViewScorecard = isSupplier && ["ADMIN", "LOGISTICS_MANAGER", "WAREHOUSE_MANAGER"].includes(user?.role);
  const [records, setRecords] = useState([]);
  const [scorecards, setScorecards] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const requests = [api.get(endpoint)];
      if (canViewScorecard) requests.push(api.get("/suppliers/scorecard"));
      const [directoryResponse, scorecardResponse] = await Promise.all(requests);
      const data = unwrap(directoryResponse);
      setRecords(data[isSupplier ? "suppliers" : "warehouses"]);
      setScorecards(scorecardResponse
        ? Object.fromEntries(unwrap(scorecardResponse).scorecards.map((item) => [item.supplierId, item]))
        : {});
      setError("");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [endpoint, isSupplier, canViewScorecard]);

  useEffect(() => { load(); }, [load]);

  const activeCount = records.filter((record) => record.operationalStatus === "ACTIVE").length;
  const locatedCount = records.filter((record) => coordinates(record.location)).length;
  const supplierScorecards = Object.values(scorecards);
  const onTimeDeliveryCount = supplierScorecards.reduce((sum, item) => sum + item.onTimeDeliveryCount, 0);
  const onTimeSampleCount = supplierScorecards.reduce((sum, item) => sum + item.onTimeSampleCount, 0);
  const metrics = isSupplier
    ? [
      { label: "Suppliers", value: records.length, detail: "Registered in the supply network", icon: PackageCheck, tone: "blue" },
      { label: "Active", value: activeCount, detail: "Currently operational", icon: CircleCheck, tone: "teal" },
      { label: "Inactive", value: records.length - activeCount, detail: "Not currently operational", icon: CircleX, tone: "pink" },
      canViewScorecard
        ? {
          label: "On-time delivery",
          value: onTimeSampleCount ? `${Math.round((onTimeDeliveryCount / onTimeSampleCount) * 100)}%` : "—",
          detail: `${onTimeDeliveryCount} on-time of ${onTimeSampleCount} completed with timestamps`,
          icon: CircleCheck,
          tone: "purple"
        }
        : { label: "Mapped locations", value: locatedCount, detail: "Supplier coordinates available", icon: MapPinned, tone: "purple" }
    ]
    : [
      { label: "Warehouses", value: records.length, detail: "Sites in the network", icon: Warehouse, tone: "blue" },
      { label: "Active sites", value: activeCount, detail: "Currently operational", icon: CircleCheck, tone: "teal" },
      { label: "Branches", value: records.filter((record) => record.warehouseType === "BRANCH").length, detail: "Branch locations", icon: Building2, tone: "purple" },
      { label: "Distribution centers", value: records.filter((record) => record.warehouseType === "DISTRIBUTION").length, detail: "Distribution locations", icon: PackageCheck, tone: "amber" }
    ];
  const cardTones = ["blue", "teal", "purple", "pink", "amber"];

  return (
    <div className="page">
      <PageHeader eyebrow={isSupplier && canViewScorecard ? "SUPPLIER SCORECARD" : "NETWORK DIRECTORY"} title={isSupplier ? "Suppliers overview" : "Warehouses overview"} description={isSupplier && canViewScorecard ? "Compare delivery performance and reliability across the supply network." : isSupplier ? "Monitor active suppliers and their mapped locations." : "Explore operating sites across the shipment network."} actions={<button className="button button-secondary" onClick={load} disabled={loading}><RefreshCw size={16} /> Refresh</button>} />
      {error && <ErrorState message={error} onRetry={load} />}
      {records.length > 0 && <OverviewMetrics className="directory-overview-metrics" items={metrics} />}
      {loading && !records.length ? <LoadingState /> : records.length ? (
        <div className="directory-grid">
          {records.map((record, index) => {
            const point = coordinates(record.location);
            const active = record.operationalStatus === "ACTIVE";
            const tone = cardTones[index % cardTones.length];
            const locationType = isSupplier ? "supplier" : "warehouse";
            const scorecard = scorecards[record._id];
            const reliabilityEvidence = scorecard?.reliabilitySampleStatus === "LIMITED_HISTORY"
              ? `${scorecard.onTimeSampleCount} dated deliveries · limited sample`
              : scorecard?.onTimeSampleCount
                ? `${scorecard.onTimeSampleCount} dated deliveries`
                : "No dated delivery outcomes";
            return <Link
              className={`panel directory-card directory-card-${tone}`}
              to={`/map?type=${locationType}&id=${encodeURIComponent(record._id)}`}
              aria-label={`View live routes for ${record.name}`}
              key={record._id}
            >
              <div className="directory-card-top"><span className={`directory-icon directory-icon-${tone}`}>{isSupplier ? <PackageCheck size={20} /> : <Warehouse size={20} />}</span><span className={`directory-status ${active ? "" : "directory-status-inactive"}`}><i /> {active ? "Operational" : "Inactive"}</span></div>
              <span className="eyebrow">{isSupplier ? record.supplierCode : record.warehouseCode}</span>
              <h2>{record.name}</h2>
              <p>{record.address || "Address not provided"}</p>
              {isSupplier && canViewScorecard && (
                <div className="supplier-scorecard">
                  <span className="eyebrow">DELIVERY PERFORMANCE</span>
                  <div className="supplier-scorecard-stats">
                    <div><span>Shipments</span><strong>{scorecard?.shipmentCount ?? 0}</strong></div>
                    <div><span>Delivered</span><strong>{scorecard?.completionRate == null ? "—" : `${scorecard.completionRate}%`}</strong><small>{scorecard?.deliveredCount || 0} shipments</small></div>
                    <div><span>Reliability</span><strong>{scorecard?.reliabilityScore == null ? "Not rated" : `${scorecard.reliabilityScore}%`}</strong><small>On-time rate · {reliabilityEvidence}</small></div>
                    <div><span>Historical delay</span><strong>{scorecard?.historicalDelayRate == null ? "Not rated" : `${scorecard.historicalDelayRate}%`}</strong><small>Observed late-delivery frequency, not a calibrated forecast</small></div>
                    <div><span>Avg late</span><strong>{scorecard?.averageLateHours == null ? "—" : `${scorecard.averageLateHours}h`}</strong><small>{scorecard?.lateDeliveryCount || 0} late deliveries</small></div>
                  </div>
                </div>
              )}
              <div className="directory-meta"><span><MapPin size={15} />{point ? `${point[0].toFixed(3)}, ${point[1].toFixed(3)}` : "Location unavailable"}</span><span><Building2 size={15} />{isSupplier ? "Supplier" : record.warehouseType}</span></div>
              <span className="directory-live-link"><MapPinned size={14} /> View live routes <ArrowRight size={14} /></span>
            </Link>;
          })}
        </div>
      ) : <EmptyState title={`No ${isSupplier ? "suppliers" : "warehouses"} found`} description="Add network data through the seed script or API." />}
    </div>
  );
}
