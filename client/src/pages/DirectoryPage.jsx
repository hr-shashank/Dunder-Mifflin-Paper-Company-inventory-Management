import { useCallback, useEffect, useState } from "react";
import { Building2, CircleCheck, CircleX, MapPin, MapPinned, PackageCheck, RefreshCw, Warehouse, ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { api, getErrorMessage, unwrap } from "../services/api";
import { coordinates } from "../utils/format";
import { EmptyState, ErrorState, LoadingState, OverviewMetrics, PageHeader } from "../components/UI";

export default function DirectoryPage({ kind }) {
  const isSupplier = kind === "suppliers";
  const endpoint = isSupplier ? "/suppliers" : "/warehouses";
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = unwrap(await api.get(endpoint));
      setRecords(data[isSupplier ? "suppliers" : "warehouses"]);
      setError("");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [endpoint, isSupplier]);

  useEffect(() => { load(); }, [load]);

  const activeCount = records.filter((record) => record.operationalStatus === "ACTIVE").length;
  const locatedCount = records.filter((record) => coordinates(record.location)).length;
  const metrics = isSupplier
    ? [
      { label: "Suppliers", value: records.length, detail: "Registered in the supply network", icon: PackageCheck, tone: "blue" },
      { label: "Active", value: activeCount, detail: "Currently operational", icon: CircleCheck, tone: "teal" },
      { label: "Inactive", value: records.length - activeCount, detail: "Not currently operational", icon: CircleX, tone: "pink" },
      { label: "Mapped locations", value: locatedCount, detail: "Supplier coordinates available", icon: MapPinned, tone: "purple" }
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
      <PageHeader eyebrow="NETWORK DIRECTORY" title={isSupplier ? "Suppliers overview" : "Warehouses overview"} description={isSupplier ? "Monitor active suppliers and their mapped locations." : "Explore operating sites across the shipment network."} actions={<button className="button button-secondary" onClick={load} disabled={loading}><RefreshCw size={16} /> Refresh</button>} />
      {error && <ErrorState message={error} onRetry={load} />}
      {records.length > 0 && <OverviewMetrics className="directory-overview-metrics" items={metrics} />}
      {loading && !records.length ? <LoadingState /> : records.length ? (
        <div className="directory-grid">
          {records.map((record, index) => {
            const point = coordinates(record.location);
            const active = record.operationalStatus === "ACTIVE";
            const tone = cardTones[index % cardTones.length];
            const locationType = isSupplier ? "supplier" : "warehouse";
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
              <div className="directory-meta"><span><MapPin size={15} />{point ? `${point[0].toFixed(3)}, ${point[1].toFixed(3)}` : "Location unavailable"}</span><span><Building2 size={15} />{isSupplier ? "Supplier" : record.warehouseType}</span></div>
              <span className="directory-live-link"><MapPinned size={14} /> View live routes <ArrowRight size={14} /></span>
            </Link>;
          })}
        </div>
      ) : <EmptyState title={`No ${isSupplier ? "suppliers" : "warehouses"} found`} description="Add network data through the seed script or API." />}
    </div>
  );
}
