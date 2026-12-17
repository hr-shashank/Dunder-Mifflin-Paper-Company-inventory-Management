import { useCallback, useEffect, useState } from "react";
import { Fragment } from "react";
import { Link } from "react-router-dom";
import { CircleHelp, MapPin, RefreshCw } from "lucide-react";
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from "react-leaflet";
import L from "leaflet";
import { api, getErrorMessage, unwrap } from "../services/api";
import { coordinates, formatDate, formatStatus } from "../utils/format";
import { ErrorState, LoadingState, PageHeader, StatusBadge } from "../components/UI";
import { useLive } from "../context/LiveContext";

const center = [41.4089, -75.6624];
const markerIcon = (status, kind = "shipment") => L.divIcon({
  className: "",
  html: `<span class="map-marker map-marker-${kind} map-marker-${String(status || "active").toLowerCase()}"></span>`,
  iconSize: [20, 20],
  iconAnchor: [10, 10]
});

export default function MapPage() {
  const { revision } = useLive();
  const [shipments, setShipments] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [shipmentResponse, warehouseResponse, supplierResponse] = await Promise.all([
        api.get("/shipments", { params: { limit: 100 } }),
        api.get("/warehouses"),
        api.get("/suppliers")
      ]);
      const shipmentData = unwrap(shipmentResponse).shipments;
      setShipments(shipmentData);
      setWarehouses(unwrap(warehouseResponse).warehouses);
      setSuppliers(unwrap(supplierResponse).suppliers);
      setSelectedId((current) => current || shipmentData[0]?._id || "");
      setError("");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load, revision]);
  const selected = shipments.find((shipment) => shipment._id === selectedId);

  return (
    <div className="page">
      <PageHeader eyebrow="LIVE VISIBILITY" title="Tracking map" description="Shipment positions and planned routes. All vehicle locations are simulated." actions={<button className="button button-secondary" onClick={load}><RefreshCw size={16} /> Refresh map</button>} />
      <div className="map-legend panel">
        <span><i className="legend-dot legend-blue" /> In progress</span><span><i className="legend-dot legend-green" /> Delivered</span><span><i className="legend-dot legend-amber" /> Delayed</span><span><i className="legend-dot legend-red" /> Stale tracking</span>
        <span className="map-note"><CircleHelp size={15} /> Simulated positions · OpenStreetMap</span>
      </div>
      {error && <ErrorState message={error} onRetry={load} />}
      {loading && !shipments.length ? <LoadingState /> : (
        <div className="map-layout">
          <section className="map-frame panel">
            <MapContainer center={center} zoom={8} scrollWheelZoom className="leaflet-map">
              <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
              <MapViewport position={coordinates(selected?.currentLocation)} />
              {warehouses.map((item) => {
                const position = coordinates(item.location);
                return position && <Marker key={item._id} position={position} icon={markerIcon("warehouse", "warehouse")}><Popup><strong>{item.name}</strong><br />{item.warehouseCode}</Popup></Marker>;
              })}
              {suppliers.map((item) => {
                const position = coordinates(item.location);
                return position && <Marker key={item._id} position={position} icon={markerIcon("supplier", "supplier")}><Popup><strong>{item.name}</strong><br />Supplier</Popup></Marker>;
              })}
              {shipments.map((shipment) => {
                const position = coordinates(shipment.currentLocation);
                const route = shipment.route?.map((point) => coordinates(point)).filter(Boolean);
                if (!position) return null;
                const delayed = shipment.currentStatus !== "DELIVERED" && new Date(shipment.expectedDeliveryAt) < new Date();
                const markerStatus = shipment.trackingHealth === "STALE" ? "stale" : delayed ? "delayed" : shipment.currentStatus;
                return <Fragment key={shipment._id}>
                  {route?.length > 1 && <Polyline positions={route} pathOptions={{ color: shipment._id === selectedId ? "#315fd1" : "#b9c9e8", weight: shipment._id === selectedId ? 4 : 2, dashArray: "5 7" }} />}
                  <Marker position={position} icon={markerIcon(markerStatus)} eventHandlers={{ click: () => setSelectedId(shipment._id) }}>
                    <Popup><strong>{shipment.trackingId}</strong><br />{shipment.productName}<br />{formatStatus(shipment.currentStatus)}<br /><Link to={`/shipments/${shipment._id}`}>View shipment</Link></Popup>
                  </Marker>
                </Fragment>;
              })}
            </MapContainer>
            <div className="map-disclaimer"><MapPin size={14} /> Position data is simulated for demonstration</div>
          </section>
          <aside className="panel map-list-panel">
            <div className="map-list-heading"><div><span className="eyebrow">ACTIVE SHIPMENTS</span><h2>{shipments.length} on the map</h2></div></div>
            <div className="map-shipment-list">
              {shipments.map((shipment) => (
                <button className={`map-shipment-row ${selectedId === shipment._id ? "selected" : ""}`} key={shipment._id} onClick={() => setSelectedId(shipment._id)}>
                  <span className={`map-row-dot ${shipment.trackingHealth === "STALE" ? "stale" : shipment.currentStatus !== "DELIVERED" && new Date(shipment.expectedDeliveryAt) < new Date() ? "delayed" : shipment.currentStatus.toLowerCase()}`} />
                  <span className="map-row-main"><strong>{shipment.trackingId}</strong><small>{shipment.productName} · {shipment.destinationWarehouseId?.name || "Destination"}</small></span>
                  <span className="map-row-last">{formatDate(shipment.lastLocationUpdate)}</span>
                </button>
              ))}
              {!shipments.length && <div className="muted-empty">No shipments to display.</div>}
            </div>
            {selected && <div className="map-selected">
              <span className="eyebrow">SELECTED SHIPMENT</span>
              <strong>{selected.trackingId}</strong><StatusBadge status={selected.currentStatus} />
              <Link className="button button-primary button-full" to={`/shipments/${selected._id}`}>View shipment details</Link>
            </div>}
          </aside>
        </div>
      )}
    </div>
  );
}

function MapViewport({ position }) {
  const map = useMap();
  useEffect(() => {
    if (position) map.flyTo(position, Math.max(map.getZoom(), 9), { duration: 0.6 });
  }, [map, position?.[0], position?.[1]]);
  return null;
}
