import { useCallback, useEffect, useState } from "react";
import { Building2, MapPin, PackageCheck, RefreshCw, Warehouse } from "lucide-react";
import { api, getErrorMessage, unwrap } from "../services/api";
import { coordinates } from "../utils/format";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "../components/UI";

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

  return (
    <div className="page">
      <PageHeader eyebrow="NETWORK DIRECTORY" title={isSupplier ? "Suppliers" : "Warehouses"} description={isSupplier ? "Approved suppliers and their operating locations." : "Branches and distribution centers in the shipment network."} actions={<button className="button button-secondary" onClick={load}><RefreshCw size={16} /> Refresh</button>} />
      {error && <ErrorState message={error} onRetry={load} />}
      {loading && !records.length ? <LoadingState /> : records.length ? (
        <div className="directory-grid">
          {records.map((record) => {
            const point = coordinates(record.location);
            return <article className="panel directory-card" key={record._id}>
              <div className="directory-card-top"><span className="directory-icon">{isSupplier ? <PackageCheck size={20} /> : <Warehouse size={20} />}</span><span className="directory-status"><i /> Operational</span></div>
              <span className="eyebrow">{isSupplier ? record.supplierCode : record.warehouseCode}</span>
              <h2>{record.name}</h2>
              <p>{record.address || "Address not provided"}</p>
              <div className="directory-meta"><span><MapPin size={15} />{point ? `${point[0].toFixed(3)}, ${point[1].toFixed(3)}` : "Location unavailable"}</span><span><Building2 size={15} />{isSupplier ? "Supplier" : record.warehouseType}</span></div>
            </article>;
          })}
        </div>
      ) : <EmptyState title={`No ${isSupplier ? "suppliers" : "warehouses"} found`} description="Add network data through the seed script or API." />}
    </div>
  );
}
