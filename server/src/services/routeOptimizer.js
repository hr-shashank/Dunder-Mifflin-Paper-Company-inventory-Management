const EARTH_RADIUS_KM = 6371;

function isValidCoordinates(coordinates) {
  return Array.isArray(coordinates)
    && coordinates.length === 2
    && coordinates.every(Number.isFinite)
    && Math.abs(coordinates[0]) <= 180
    && Math.abs(coordinates[1]) <= 90;
}

export function haversineDistanceKm(origin, destination) {
  if (!isValidCoordinates(origin) || !isValidCoordinates(destination)) return null;

  const toRadians = (degrees) => (degrees * Math.PI) / 180;
  const [originLongitude, originLatitude] = origin.map(toRadians);
  const [destinationLongitude, destinationLatitude] = destination.map(toRadians);
  const latitudeDelta = destinationLatitude - originLatitude;
  const longitudeDelta = destinationLongitude - originLongitude;
  const arc = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(originLatitude) * Math.cos(destinationLatitude) * Math.sin(longitudeDelta / 2) ** 2;

  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(Math.min(1, arc)));
}

export function estimateLocalRoute(origin, destination, options = {}) {
  const distanceKm = haversineDistanceKm(origin, destination);
  const speedKmh = Number(options.speedKmh ?? 50);
  const roadFactor = Number(options.roadFactor ?? 1.25);
  const uncertaintyFraction = Number(options.uncertaintyFraction ?? 0.25);

  if (distanceKm === null || !Number.isFinite(speedKmh) || speedKmh <= 0
    || !Number.isFinite(roadFactor) || roadFactor < 1
    || !Number.isFinite(uncertaintyFraction) || uncertaintyFraction < 0) {
    return null;
  }

  const estimatedRoadDistanceKm = distanceKm * roadFactor;
  const estimatedHours = estimatedRoadDistanceKm / speedKmh;
  return {
    method: "LOCAL_DISTANCE_ESTIMATE",
    directDistanceKm: Math.round(distanceKm * 10) / 10,
    estimatedRoadDistanceKm: Math.round(estimatedRoadDistanceKm * 10) / 10,
    estimatedHours: Math.round(estimatedHours * 10) / 10,
    uncertaintyHours: Math.round(estimatedHours * uncertaintyFraction * 10) / 10
  };
}
