import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CircleHelp, Clock3, MapPin, Maximize2, Minimize2, RefreshCw, Route } from "lucide-react";
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from "react-leaflet";
import L from "leaflet";
import { api, getErrorMessage, unwrap } from "../services/api";
import { coordinates, formatDate, formatStatus } from "../utils/format";
import { ErrorState, LoadingState, PageHeader, StatusBadge } from "../components/UI";
import { useLive } from "../context/LiveContext";
import { useAuth } from "../context/AuthContext";
import SimulationControls from "../components/SimulationControls";
import { getShipmentMapState } from "../utils/mapStatus";

const center = [41.4089, -75.6624];
const enRouteStatuses = new Set(["PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"]);
const markerIcon = (status, kind = "shipment") => L.divIcon({
  className: "",
  html: `<span class="map-marker map-marker-${kind} map-marker-${String(status || "active").toLowerCase()}"></span>`,
  iconSize: [20, 20],
  iconAnchor: [10, 10]
});

const vehicleIcon = (status, selected) => L.divIcon({
  className: "map-vehicle-div",
  html: `<span class="map-vehicle map-vehicle-${String(status || "active").toLowerCase()}${selected ? " map-vehicle-selected" : ""}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 17H2V5h12v12h-2m2-8h4l4 4v4h-3"/><circle cx="7.5" cy="17.5" r="2.5"/><circle cx="16.5" cy="17.5" r="2.5"/></svg></span>`,
  iconSize: [36, 36],
  iconAnchor: [18, 18],
  popupAnchor: [0, -18]
});

function shipmentMatchesLocation(shipment, type, id) {
  const matchesId = (record) => String(record?._id || record || "") === id;
  if (type === "warehouse") {
    return matchesId(shipment.originWarehouseId) || matchesId(shipment.destinationWarehouseId);
  }
  return type === "supplier" && matchesId(shipment.supplierId);
}

export default function MapPage() {
  const { revision } = useLive();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const focusType = searchParams.get("type");
  const focusId = searchParams.get("id");
  const canOperate = ["ADMIN", "LOGISTICS_MANAGER"].includes(user?.role);
  const [shipments, setShipments] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [mapFullscreen, setMapFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState("");
  const [routeObjective, setRouteObjective] = useState("BALANCED");
  const [routeOptimization, setRouteOptimization] = useState(null);
  const [activeRouteOptionId, setActiveRouteOptionId] = useState("");
  const [routeOptimizationLoading, setRouteOptimizationLoading] = useState(false);
  const [routeOptimizationError, setRouteOptimizationError] = useState("");
  const mapFrameRef = useRef(null);

  useEffect(() => {
    const syncFullscreen = () => setMapFullscreen(document.fullscreenElement === mapFrameRef.current);
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  async function toggleMapFullscreen() {
    setFullscreenError("");
    try {
      if (document.fullscreenElement === mapFrameRef.current) {
        await document.exitFullscreen();
      } else if (mapFrameRef.current?.requestFullscreen) {
        await mapFrameRef.current.requestFullscreen();
      } else {
        setFullscreenError("Full-screen mode is not available in this browser.");
      }
    } catch {
      setFullscreenError("Could not switch the map to full-screen mode.");
    }
  }

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [shipmentResponse, warehouseResponse, supplierResponse] = await Promise.all([
        api.get("/shipments", { params: { limit: 100 } }),
        api.get("/warehouses"),
        api.get("/suppliers")
      ]);
      const shipmentData = unwrap(shipmentResponse).shipments;
      const warehouseData = unwrap(warehouseResponse).warehouses;
      const supplierData = unwrap(supplierResponse).suppliers;
      setShipments(shipmentData);
      setWarehouses(warehouseData);
      setSuppliers(supplierData);
      if (focusId && (focusType === "warehouse" || focusType === "supplier")) {
        const related = shipmentData.filter((shipment) => shipmentMatchesLocation(shipment, focusType, focusId));
        const enRoute = related.filter((shipment) => enRouteStatuses.has(shipment.currentStatus));
        setSelectedId((current) => (
          enRoute.find((shipment) => shipment._id === current)
          || enRoute[0]
          || related.find((shipment) => shipment._id === current)
          || related[0]
        )?._id || "");
      } else {
        setSelectedId((current) => current || shipmentData[0]?._id || "");
      }
      setError("");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [focusId, focusType]);
  useEffect(() => { load(); }, [load, revision]);
  useEffect(() => {
    setRouteOptimization(null);
    setActiveRouteOptionId("");
    setRouteOptimizationError("");
  }, [selectedId]);
  const selected = shipments.find((shipment) => shipment._id === selectedId);
  const selectedPosition = coordinates(selected?.currentLocation);
  const selectedRoute = selected?.route?.map((point) => coordinates(point)).filter(Boolean) || [];
  const activeRouteOption = routeOptimization?.options.find((option) => option.optionId === activeRouteOptionId);
  const mapRoute = activeRouteOption?.geometry || selectedRoute;
  const focusRecord = focusType === "warehouse"
    ? warehouses.find((warehouse) => warehouse._id === focusId)
    : focusType === "supplier"
      ? suppliers.find((supplier) => supplier._id === focusId)
      : null;
  const focusPosition = coordinates(focusRecord?.location);
  const relatedShipments = focusRecord
    ? shipments.filter((shipment) => shipmentMatchesLocation(shipment, focusType, focusId))
    : shipments;
  const enRouteShipments = relatedShipments.filter((shipment) => enRouteStatuses.has(shipment.currentStatus));
  const visibleShipments = focusRecord && enRouteShipments.length ? enRouteShipments : relatedShipments;
  const locationTypeLabel = focusType === "supplier" ? "supplier" : "warehouse";

  async function optimizeSelectedRoute() {
    if (!selectedId) return;
    setRouteOptimizationLoading(true);
    setRouteOptimizationError("");
    try {
      const { optimization } = unwrap(await api.get(`/routes/shipments/${selectedId}/optimize`, {
        params: { objective: routeObjective }
      }));
      setRouteOptimization(optimization);
      setActiveRouteOptionId(
        optimization.recommendedOptionId
          || optimization.options.find((option) => option.kind === "CURRENT")?.optionId
          || optimization.options[0]?.optionId
          || ""
      );
    } catch (requestError) {
      setRouteOptimizationError(getErrorMessage(requestError));
    } finally {
      setRouteOptimizationLoading(false);
    }
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="LIVE VISIBILITY"
        title={focusRecord ? `${focusRecord.name} live routes` : "Tracking map"}
        description={focusRecord
          ? `Follow en-route shipments linked to this ${locationTypeLabel}. Vehicle locations are simulated.`
          : "Shipment positions and planned routes. All vehicle locations are simulated."}
        actions={<button className="button button-secondary" onClick={load} disabled={loading}><RefreshCw size={16} /> Refresh map</button>}
      />
      <div className="map-legend panel">
        <span><i className="legend-dot legend-blue" /> In progress</span><span><i className="legend-dot legend-green" /> Delivered</span><span><i className="legend-dot legend-amber" /> Delayed</span><span><i className="legend-dot legend-red" /> Stale tracking</span>
        <span className="map-note"><CircleHelp size={15} /> SYSTEM ESTIMATE · Simulated positions · OpenStreetMap</span>
      </div>
      {canOperate && <SimulationControls compact />}
      {error && <ErrorState message={error} onRetry={load} />}
      {loading && !shipments.length ? <LoadingState /> : (
        <div className="map-layout">
          <section className="map-frame panel" ref={mapFrameRef}>
            <button
              className="map-fullscreen-toggle button button-secondary"
              type="button"
              aria-label={mapFullscreen ? "Exit full screen map" : "Open full screen map"}
              aria-pressed={mapFullscreen}
              onClick={toggleMapFullscreen}
            >
              {mapFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              {mapFullscreen ? "Exit full screen" : "Full screen"}
            </button>
            {fullscreenError && <span className="map-fullscreen-error" role="status">{fullscreenError}</span>}
            <MapContainer center={center} zoom={8} scrollWheelZoom className="leaflet-map">
              <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
              <ResizeMapOnFullscreen />
              <MapViewport
                selectedId={selectedId}
                position={selectedPosition}
                route={mapRoute}
                focusPosition={focusPosition}
                focusKey={`${focusType || ""}:${focusId || ""}:${focusPosition?.join(",") || ""}`}
              />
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
                const { state: markerStatus, color } = getShipmentMapState(shipment);
                const isSelected = shipment._id === selectedId;
                return <Fragment key={shipment._id}>
                  {route?.length > 1 && <>
                    <Polyline positions={route} pathOptions={isSelected
                      ? { color: "#ffffff", weight: 9, opacity: 0.9, lineCap: "round", lineJoin: "round" }
                      : { color, weight: 4, opacity: 0.82, lineCap: "round", lineJoin: "round" }} />
                    {isSelected && <Polyline positions={route} pathOptions={{ color, weight: 5, opacity: 1, lineCap: "round", lineJoin: "round" }} />}
                  </>}
                  <AnimatedShipmentMarker
                    position={position}
                    icon={vehicleIcon(markerStatus, isSelected)}
                    eventHandlers={{ click: () => setSelectedId(shipment._id) }}
                  >
                    <Popup><strong>{shipment.trackingId}</strong><br />{shipment.productName}<br />{formatStatus(shipment.currentStatus)}<br /><Link to={`/shipments/${shipment._id}`}>View shipment</Link></Popup>
                  </AnimatedShipmentMarker>
                </Fragment>;
              })}
              {activeRouteOption?.geometry?.length > 1 && (
                <Polyline
                  positions={activeRouteOption.geometry}
                  pathOptions={{
                    color: "#a78bfa",
                    weight: 5,
                    opacity: 0.9,
                    dashArray: activeRouteOption.navigable ? undefined : "7 8",
                    lineCap: "round",
                    lineJoin: "round"
                  }}
                />
              )}
            </MapContainer>
            <div className="map-disclaimer"><MapPin size={14} /> Position data is simulated for demonstration</div>
          </section>
          <aside className="panel map-list-panel">
            <div className="map-list-heading">
              <div>
                <span className="eyebrow">{focusRecord ? `${locationTypeLabel.toUpperCase()} ROUTES` : "ACTIVE SHIPMENTS"}</span>
                <h2>{focusRecord
                  ? enRouteShipments.length ? `${enRouteShipments.length} en route` : `${visibleShipments.length} related shipments`
                  : `${visibleShipments.length} on the map`}</h2>
              </div>
              {focusRecord && <Link className="text-link" to="/map">Show all <RefreshCw size={13} /></Link>}
            </div>
            <div className="map-shipment-list">
              {visibleShipments.map((shipment) => (
                <button className={`map-shipment-row ${selectedId === shipment._id ? "selected" : ""}`} key={shipment._id} onClick={() => setSelectedId(shipment._id)}>
                  <span className={`map-row-dot map-row-dot-${getShipmentMapState(shipment).state}`} />
                  <span className="map-row-main"><strong>{shipment.trackingId}</strong><small>{shipment.productName} · {shipment.destinationWarehouseId?.name || "Destination"}</small></span>
                  <span className="map-row-last">{formatDate(shipment.lastLocationUpdate)}</span>
                </button>
              ))}
              {!visibleShipments.length && <div className="muted-empty">{focusRecord ? "No related shipments are available for this location." : "No shipments to display."}</div>}
            </div>
            {selected && <div className="map-selected">
              <span className="eyebrow">SELECTED SHIPMENT</span>
              <strong>{selected.trackingId}</strong><StatusBadge status={selected.currentStatus} />
              <Link className="button button-primary button-full" to={`/shipments/${selected._id}`}>View shipment details</Link>
              {canOperate && (
                <section className="route-optimizer-card" aria-label="Route optimizer">
                  <div className="route-optimizer-heading"><Route size={15} /><strong>Route optimizer</strong></div>
                  <label>
                    Optimization objective
                    <select
                      value={routeObjective}
                      onChange={(event) => {
                        setRouteObjective(event.target.value);
                        setRouteOptimization(null);
                        setActiveRouteOptionId("");
                      }}
                    >
                      <option value="FASTEST">Fastest delivery</option>
                      <option value="LOWEST_COST">Lowest estimated cost</option>
                      <option value="BALANCED">Balanced distance and time</option>
                    </select>
                  </label>
                  <button className="button button-secondary button-full" onClick={optimizeSelectedRoute} disabled={routeOptimizationLoading}>
                    <Route size={14} /> {routeOptimizationLoading ? "Comparing routes…" : "Compare route options"}
                  </button>
                  {routeOptimizationError && <div className="route-optimizer-error" role="alert">{routeOptimizationError}</div>}
                  {routeOptimization && (
                    <>
                      <div className="route-optimizer-source">
                        {routeOptimization.routeSource === "OSRM"
                          ? "OSRM road-route comparison"
                          : "Local reference only · road routing not configured"}
                      </div>
                      <div className="route-optimizer-options">
                        {routeOptimization.options.map((option) => {
                          const timeDelta = option.deltaFromCurrent?.travelTimeHours;
                          const distanceDelta = option.deltaFromCurrent?.distanceKm;
                          const timeDeltaLabel = timeDelta === undefined || timeDelta === null
                            ? null
                            : timeDelta === 0
                              ? "same ETA"
                              : `${Math.abs(timeDelta).toFixed(1)} h ${timeDelta < 0 ? "faster" : "slower"}`;
                          const distanceDeltaLabel = distanceDelta === undefined || distanceDelta === null
                            ? null
                            : distanceDelta === 0
                              ? "same distance"
                              : `${Math.abs(distanceDelta).toFixed(1)} km ${distanceDelta < 0 ? "shorter" : "longer"}`;
                          return (
                            <button
                              type="button"
                              key={option.optionId}
                              className={`route-optimizer-option ${activeRouteOptionId === option.optionId ? "is-selected" : ""}`}
                              onClick={() => setActiveRouteOptionId(option.optionId)}
                            >
                              <span>
                                <strong>{option.label}</strong>
                                {option.optionId === routeOptimization.recommendedOptionId && <small>Recommended</small>}
                              </span>
                              <span className="route-optimizer-metrics">
                                <span>{option.distanceKm.toFixed(1)} km</span>
                                <span><Clock3 size={12} /> {option.travelTimeHours === null ? "ETA unavailable" : `${option.travelTimeHours.toFixed(1)} h`}</span>
                                <span>{option.estimatedCost === null ? "Cost n/a" : `$${option.estimatedCost.toFixed(2)}`}</span>
                              </span>
                              {timeDeltaLabel && (
                                <small className="route-optimizer-delta">
                                  {timeDeltaLabel}{distanceDeltaLabel ? ` · ${distanceDeltaLabel}` : ""} relative to saved route
                                </small>
                              )}
                              {!option.navigable && <small className="route-optimizer-reference">Reference only—not a drivable route.</small>}
                            </button>
                          );
                        })}
                      </div>
                      <small className="route-optimizer-note">{routeOptimization.disclaimer}</small>
                      <small className="route-optimizer-note">{routeOptimization.vehicle.note}</small>
                    </>
                  )}
                </section>
              )}
            </div>}
          </aside>
        </div>
      )}
    </div>
  );
}

function ResizeMapOnFullscreen() {
  const map = useMap();

  useEffect(() => {
    const resizeMap = () => requestAnimationFrame(() => map.invalidateSize({ pan: false }));
    document.addEventListener("fullscreenchange", resizeMap);
    return () => document.removeEventListener("fullscreenchange", resizeMap);
  }, [map]);

  return null;
}

function AnimatedShipmentMarker({ position, icon, eventHandlers, children }) {
  const markerRef = useRef(null);
  const hasPosition = useRef(false);

  useEffect(() => {
    const marker = markerRef.current;
    if (!marker) return undefined;

    const target = L.latLng(position);
    const start = marker.getLatLng();
    const reduceMotion = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
    if (!hasPosition.current || reduceMotion || start.equals(target)) {
      marker.setLatLng(target);
      hasPosition.current = true;
      return undefined;
    }

    const startedAt = performance.now();
    const duration = 4600;
    let frame;
    const animate = (now) => {
      const progress = Math.min((now - startedAt) / duration, 1);
      const eased = progress < 0.5
        ? 4 * progress ** 3
        : 1 - ((-2 * progress + 2) ** 3) / 2;
      marker.setLatLng([
        start.lat + (target.lat - start.lat) * eased,
        start.lng + (target.lng - start.lng) * eased
      ]);
      if (progress < 1) frame = requestAnimationFrame(animate);
    };

    hasPosition.current = true;
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [position[0], position[1]]);

  return <Marker ref={markerRef} position={position} icon={icon} eventHandlers={eventHandlers}>{children}</Marker>;
}

function MapViewport({ selectedId, position, route, focusPosition, focusKey }) {
  const map = useMap();
  const lastSelectionKey = useRef("");

  useEffect(() => {
    const selectionKey = `${selectedId}:${focusKey}`;
    if (lastSelectionKey.current === selectionKey) return;
    lastSelectionKey.current = selectionKey;
    if (!selectedId && !focusPosition) return;

    const focusPoints = [...route, ...(focusPosition ? [focusPosition] : [])];
    const bounds = focusPoints.length > 1 ? L.latLngBounds(focusPoints) : null;
    if (bounds?.isValid()) {
      map.flyToBounds(bounds, { padding: [72, 72], maxZoom: 8, duration: 1.1 });
    } else if (position) {
      map.flyTo(position, Math.max(map.getZoom(), 9), { duration: 1.1 });
    } else if (focusPosition) {
      map.flyTo(focusPosition, Math.max(map.getZoom(), 9), { duration: 1.1 });
    }
  }, [focusKey, focusPosition, map, position, route, selectedId]);

  return null;
}
