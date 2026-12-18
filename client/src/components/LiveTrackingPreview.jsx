import { Fragment, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { CircleMarker, MapContainer, Polyline, Popup, TileLayer, useMap } from "react-leaflet";
import L from "leaflet";
import { ArrowRight } from "lucide-react";
import { coordinates, formatStatus } from "../utils/format";
import { getShipmentMapState } from "../utils/mapStatus";

const mapCenter = [41.4089, -75.6624];

function FitPreviewBounds({ fitKey }) {
  const map = useMap();

  useEffect(() => {
    const points = fitKey
      ? fitKey.split("|").map((point) => point.split(",").map(Number))
      : [];
    if (!points.length) return;
    const bounds = L.latLngBounds(points);
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [24, 24], maxZoom: 7 });
  }, [fitKey, map]);

  return null;
}

export default function LiveTrackingPreview({ shipments }) {
  const routes = useMemo(() => shipments
    .filter((shipment) => shipment.route?.length > 1)
    .map((shipment) => ({
      shipment,
      route: shipment.route?.map((point) => coordinates(point)).filter(Boolean) || [],
      position: coordinates(shipment.currentLocation),
      ...getShipmentMapState(shipment)
    })), [shipments]);

  const fitKey = routes
    .flatMap(({ route }) => route)
    .map(([latitude, longitude]) => `${latitude},${longitude}`)
    .join("|");

  return (
    <section className="panel dashboard-live-panel">
      <div className="dashboard-live-heading">
        <div>
          <span className="eyebrow">LIVE MAP TRACKING</span>
          <h2>Live shipment routes</h2>
        </div>
        <Link className="text-link" to="/map">Full map <ArrowRight size={14} /></Link>
      </div>
      <div className="dashboard-live-map-frame">
        <MapContainer
          center={mapCenter}
          zoom={6}
          scrollWheelZoom={false}
          zoomControl={false}
          className="dashboard-live-map"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FitPreviewBounds fitKey={fitKey} />
          {routes.map(({ shipment, route, position, color }) => (
            <Fragment key={shipment._id}>
              {route.length > 1 && <Polyline positions={route} pathOptions={{ color, weight: 4, opacity: 0.9, lineCap: "round", lineJoin: "round" }} />}
              {position && (
                <CircleMarker center={position} radius={6} pathOptions={{ color: "#fff", weight: 2, fillColor: color, fillOpacity: 1 }}>
                  <Popup>
                    <strong>{shipment.trackingId}</strong><br />
                    {formatStatus(shipment.currentStatus)}<br />
                    {shipment.destinationWarehouseId?.name || "Destination"}
                  </Popup>
                </CircleMarker>
              )}
            </Fragment>
          ))}
        </MapContainer>
        {!routes.length && <div className="dashboard-live-empty">No shipment routes are available.</div>}
        <div className="dashboard-live-map-badge"><span /> {routes.length} tracked routes</div>
      </div>
      <div className="dashboard-live-routes">
        <span><i className="live-route-dot live-route-blue" /> In progress</span>
        <span><i className="live-route-dot live-route-green" /> Delivered</span>
        <span><i className="live-route-dot live-route-amber" /> Delayed</span>
        <span><i className="live-route-dot live-route-red" /> Stale tracking</span>
        <span className="dashboard-live-updated">Live simulation</span>
      </div>
    </section>
  );
}
