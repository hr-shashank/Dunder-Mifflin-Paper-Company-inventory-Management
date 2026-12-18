import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Boxes, CircleAlert, Clock3, PackageCheck, Plus, Search, SlidersHorizontal, Truck, X } from "lucide-react";
import { api, getErrorMessage, unwrap } from "../services/api";
import { formatDate } from "../utils/format";
import { EmptyState, ErrorState, LoadingState, OverviewMetrics, PageHeader, StatusBadge } from "../components/UI";
import { useAuth } from "../context/AuthContext";
import { useLive } from "../context/LiveContext";

const lifecycle = ["CREATED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED"];

export default function ShipmentsPage() {
  const { user } = useAuth();
  const { revision } = useLive();
  const [searchParams, setSearchParams] = useSearchParams();
  const [filters, setFilters] = useState({
    search: searchParams.get("search") || "",
    status: searchParams.get("status") || "",
    supplierId: "",
    destinationWarehouseId: ""
  });
  const [result, setResult] = useState({ shipments: [], page: 1, pages: 1, total: 0 });
  const [overview, setOverview] = useState(null);
  const [overviewError, setOverviewError] = useState("");
  const [suppliers, setSuppliers] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState("updatedAt");
  const [sortOrder, setSortOrder] = useState("desc");
  const [createOpen, setCreateOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const canCreate = ["ADMIN", "LOGISTICS_MANAGER"].includes(user?.role);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, limit: 10, sortBy, sortOrder };
      Object.entries(filters).forEach(([key, value]) => { if (value) params[key] = value; });
      const response = await api.get("/shipments", { params });
      setResult(unwrap(response));
      setError("");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [filters, page, sortBy, sortOrder]);

  const loadOverview = useCallback(async () => {
    try {
      setOverview(unwrap(await api.get("/dashboard/summary")));
      setOverviewError("");
    } catch (requestError) {
      setOverviewError(getErrorMessage(requestError));
    }
  }, []);

  useEffect(() => { load(); }, [load, revision]);
  useEffect(() => { loadOverview(); }, [loadOverview, revision]);
  useEffect(() => {
    Promise.all([api.get("/suppliers"), api.get("/warehouses")])
      .then(([supplierResponse, warehouseResponse]) => {
        setSuppliers(unwrap(supplierResponse).suppliers);
        setWarehouses(unwrap(warehouseResponse).warehouses);
      })
      .catch((requestError) => setError(getErrorMessage(requestError)));
  }, []);
  useEffect(() => {
    const next = new URLSearchParams();
    if (filters.search) next.set("search", filters.search);
    if (filters.status) next.set("status", filters.status);
    setSearchParams(next, { replace: true });
  }, [filters.search, filters.status, setSearchParams]);

  const hasFilters = useMemo(() => Object.values(filters).some(Boolean), [filters]);

  function updateFilter(key, value) {
    setPage(1);
    setFilters((current) => ({ ...current, [key]: value }));
  }

  function clearFilters() {
    setFilters({ search: "", status: "", supplierId: "", destinationWarehouseId: "" });
    setPage(1);
  }

  return (
    <div className="page">
      <PageHeader eyebrow="SUPPLY CHAIN" title="Shipment tracker" description="Search, filter and manage every paper shipment in your network." actions={canCreate && <button className="button button-primary" onClick={() => setCreateOpen(true)}><Plus size={17} /> Create shipment</button>} />
      {notice && <div className="success-banner"><span>{notice}</span><button className="icon-button" onClick={() => setNotice("")} aria-label="Dismiss"><X size={15} /></button></div>}
      {overviewError && <ErrorState message={overviewError} onRetry={loadOverview} />}
      <OverviewMetrics
        className="shipment-overview-metrics"
        items={[
          { label: "Total shipments", value: overview?.total, detail: "Visible across your network", icon: Boxes, tone: "blue" },
          { label: "Delivered", value: overview?.statuses?.DELIVERED ?? 0, detail: "Completed deliveries", icon: PackageCheck, tone: "teal" },
          { label: "On route", value: (overview?.statuses?.PICKED_UP || 0) + (overview?.statuses?.IN_TRANSIT || 0) + (overview?.statuses?.OUT_FOR_DELIVERY || 0), detail: "Picked up through delivery", icon: Truck, tone: "amber" },
          { label: "Delayed", value: overview?.delayed ?? 0, detail: "Past expected delivery", icon: Clock3, tone: "purple" },
          { label: "Stale tracking", value: overview?.staleTracking ?? 0, detail: "Reporting needs attention", icon: CircleAlert, tone: "pink" }
        ]}
      />
      <section className="panel shipment-list-panel">
        <div className="filter-toolbar">
          <div className="search-field"><Search size={16} /><input placeholder="Search tracking ID or product" value={filters.search} onChange={(event) => updateFilter("search", event.target.value)} /></div>
          <select aria-label="Filter by status" value={filters.status} onChange={(event) => updateFilter("status", event.target.value)}>
            <option value="">All statuses</option>{lifecycle.map((status) => <option value={status} key={status}>{status.replaceAll("_", " ")}</option>)}
          </select>
          <select aria-label="Filter by supplier" value={filters.supplierId} onChange={(event) => updateFilter("supplierId", event.target.value)}>
            <option value="">All suppliers</option>{suppliers.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
          </select>
          <select aria-label="Filter by destination" value={filters.destinationWarehouseId} onChange={(event) => updateFilter("destinationWarehouseId", event.target.value)}>
            <option value="">All destinations</option>{warehouses.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
          </select>
          <select aria-label="Sort shipments" value={`${sortBy}:${sortOrder}`} onChange={(event) => {
            const [nextSortBy, nextSortOrder] = event.target.value.split(":");
            setSortBy(nextSortBy);
            setSortOrder(nextSortOrder);
            setPage(1);
          }}>
            <option value="updatedAt:desc">Recently updated</option>
            <option value="expectedDeliveryAt:asc">ETA · earliest first</option>
            <option value="trackingId:asc">Tracking ID · A–Z</option>
            <option value="currentStatus:asc">Status · A–Z</option>
          </select>
          {hasFilters && <button className="button button-quiet button-small" onClick={clearFilters}><X size={14} /> Clear</button>}
        </div>
        <div className="table-meta"><span><SlidersHorizontal size={14} /> {result.total} shipments</span><span>Updated in real time</span></div>
        {loading && !result.shipments.length ? <LoadingState /> : error ? <ErrorState message={error} onRetry={load} /> : result.shipments.length ? (
          <>
            <div className="table-scroll">
              <table className="data-table shipment-table">
                <thead><tr><th>Shipment</th><th>Supplier / origin</th><th>Destination</th><th>Status</th><th>Expected delivery</th><th>Tracking health</th><th /></tr></thead>
                <tbody>{result.shipments.map((shipment) => (
                  <tr key={shipment._id}>
                    <td><Link className="tracking-link" to={`/shipments/${shipment._id}`}>{shipment.trackingId}</Link><div className="table-subtext">{shipment.productName} · {shipment.quantity} boxes</div></td>
                    <td><strong className="table-primary">{shipment.supplierId?.name || "—"}</strong><div className="table-subtext">{shipment.originWarehouseId?.name || "—"}</div></td>
                    <td><strong className="table-primary">{shipment.destinationWarehouseId?.name || "—"}</strong><div className="table-subtext">{shipment.customerId?.name || "Customer"}</div></td>
                    <td><StatusBadge status={shipment.currentStatus} /></td>
                    <td>{formatDate(shipment.expectedDeliveryAt)}</td>
                    <td><span className={`health-pill health-${String(shipment.trackingHealth || "FRESH").toLowerCase()}`}><span />{shipment.trackingHealth === "STALE" ? "Stale" : "Reporting"}</span></td>
                    <td><Link className="row-action" aria-label={`View ${shipment.trackingId}`} to={`/shipments/${shipment._id}`}><ArrowRight size={16} /></Link></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="pagination">
              <span>Showing {(result.page - 1) * result.limit + 1}–{Math.min(result.page * result.limit, result.total)} of {result.total}</span>
              <div><button className="button button-secondary button-small" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}><ArrowLeft size={14} /> Previous</button><span>Page {page} of {result.pages || 1}</span><button className="button button-secondary button-small" disabled={page >= result.pages} onClick={() => setPage((value) => value + 1)}>Next <ArrowRight size={14} /></button></div>
            </div>
          </>
        ) : <EmptyState title="No shipments match" description={hasFilters ? "Try a different search or clear the filters." : "Create a shipment to start tracking deliveries."} action={hasFilters && <button className="button button-secondary button-small" onClick={clearFilters}>Clear filters</button>} />}
      </section>
      {createOpen && <CreateShipmentModal suppliers={suppliers} warehouses={warehouses} onClose={() => setCreateOpen(false)} onCreated={(trackingId) => { setCreateOpen(false); setNotice(`Shipment ${trackingId} created.`); load(); }} />}
    </div>
  );
}

function CreateShipmentModal({ suppliers, warehouses, onClose, onCreated }) {
  const [customers, setCustomers] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [loadingRefs, setLoadingRefs] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    orderReference: "", customerId: "", supplierId: "", originWarehouseId: "",
    destinationWarehouseId: "", productName: "A4 Copy Paper", productCategory: "Copy Paper",
    quantity: "500", assignedDriver: "", assignedVehicle: "",
    expectedDeliveryAt: new Date(Date.now() + 24 * 60 * 60_000).toISOString().slice(0, 16)
  });

  useEffect(() => {
    Promise.all([api.get("/customers"), api.get("/drivers")])
      .then(([customersResponse, driversResponse]) => {
        setCustomers(unwrap(customersResponse).customers);
        setDrivers(unwrap(driversResponse).drivers);
      })
      .catch((requestError) => setError(getErrorMessage(requestError)))
      .finally(() => setLoadingRefs(false));
  }, []);

  function change(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const origin = warehouses.find((item) => item._id === form.originWarehouseId);
    const destination = warehouses.find((item) => item._id === form.destinationWarehouseId);
    if (!origin || !destination) {
      setError("Choose both an origin and a destination.");
      setSaving(false);
      return;
    }
    const from = origin.location.coordinates;
    const to = destination.location.coordinates;
    const route = [from, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], to]
      .map(([longitude, latitude]) => ({ longitude, latitude }));
    try {
      const response = await api.post("/shipments", {
        ...form,
        quantity: Number(form.quantity),
        assignedDriver: form.assignedDriver || undefined,
        expectedDeliveryAt: new Date(form.expectedDeliveryAt).toISOString(),
        route
      });
      onCreated(unwrap(response).shipment.trackingId);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="create-title">
        <div className="modal-header"><div><div className="eyebrow">NEW DELIVERY</div><h2 id="create-title">Create shipment</h2></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        {loadingRefs ? <LoadingState label="Loading customer and route options…" /> : (
          <form onSubmit={submit} className="form-grid">
            <label className="field-span">Order reference<input name="orderReference" value={form.orderReference} onChange={change} placeholder="ORD-10428" required minLength="2" /></label>
            <label>Product<input name="productName" value={form.productName} onChange={change} required /></label>
            <label>Quantity (boxes)<input type="number" min="1" name="quantity" value={form.quantity} onChange={change} required /></label>
            <label>Customer<select name="customerId" value={form.customerId} onChange={change} required><option value="">Select customer</option>{customers.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select></label>
            <label>Supplier<select name="supplierId" value={form.supplierId} onChange={change} required><option value="">Select supplier</option>{suppliers.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select></label>
            <label>Origin<select name="originWarehouseId" value={form.originWarehouseId} onChange={change} required><option value="">Select origin</option>{warehouses.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select></label>
            <label>Destination<select name="destinationWarehouseId" value={form.destinationWarehouseId} onChange={change} required><option value="">Select destination</option>{warehouses.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select></label>
            <label>Expected delivery<input type="datetime-local" name="expectedDeliveryAt" value={form.expectedDeliveryAt} onChange={change} required /></label>
            <label>Assign driver<select name="assignedDriver" value={form.assignedDriver} onChange={change}><option value="">Unassigned</option>{drivers.map((item) => <option key={item._id} value={item._id}>{item.fullName}</option>)}</select></label>
            {error && <div className="inline-error field-span">{error}</div>}
            <div className="modal-footer field-span"><button type="button" className="button button-secondary" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={saving}>{saving ? "Creating…" : <><Plus size={16} /> Create shipment</>}</button></div>
          </form>
        )}
      </section>
    </div>
  );
}
