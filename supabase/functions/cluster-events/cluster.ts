// Deterministic, conservative spatiotemporal grouping for candidate fire events.
// This is an analytical primitive, not a fire classifier or alert generator.
export type Detection = {
  id: string;
  detectedAt: string;
  latitude: number;
  longitude: number;
  source: string;
  sensor: string;
  // Horizontal uncertainty radius in metres, when supplied by the source/product.
  locationUncertaintyM?: number;
};

export type Cluster = {
  detectionIds: string[];
  firstDetectedAt: string;
  lastDetectedAt: string;
  centerLatitude: number;
  centerLongitude: number;
  detectionCount: number;
  distinctSensorCount: number;
  sources: string[];
  sensors: string[];
  maxPairwiseDistanceM: number;
  maxUncertaintyAdjustedDistanceM: number;
};

export type ClusterOptions = {
  spatialWindowM: number;
  temporalWindowMinutes: number;
  algorithmVersion?: string;
};

const EARTH_RADIUS_M = 6_371_008.8;
const MAX_SPATIAL_WINDOW_M = 100_000;
const MAX_TEMPORAL_WINDOW_MINUTES = 10_080;

function radians(value: number): number {
  return value * Math.PI / 180;
}

export function haversineMeters(a: Pick<Detection, "latitude" | "longitude">,
  b: Pick<Detection, "latitude" | "longitude">): number {
  const lat1 = radians(a.latitude), lat2 = radians(b.latitude);
  const dLat = lat2 - lat1, dLon = radians(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

function timestamp(value: string): number {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) throw new Error(`Invalid detection timestamp: ${value}`);
  return parsed;
}

function validate(detections: Detection[], options: ClusterOptions): void {
  if (!Number.isFinite(options.spatialWindowM) ||
      options.spatialWindowM <= 0 || options.spatialWindowM > MAX_SPATIAL_WINDOW_M) {
    throw new Error("spatialWindowM must be between 0 and 100000 metres.");
  }
  if (!Number.isInteger(options.temporalWindowMinutes) ||
      options.temporalWindowMinutes <= 0 ||
      options.temporalWindowMinutes > MAX_TEMPORAL_WINDOW_MINUTES) {
    throw new Error("temporalWindowMinutes must be an integer between 1 and 10080.");
  }
  const ids = new Set<string>();
  for (const item of detections) {
    if (!item.id.trim() || ids.has(item.id)) throw new Error("Detection IDs must be non-empty and unique.");
    ids.add(item.id);
    if (!item.source.trim() || !item.sensor.trim()) throw new Error("Source and sensor labels are required.");
    if (!Number.isFinite(item.latitude) || item.latitude < -90 || item.latitude > 90 ||
        !Number.isFinite(item.longitude) || item.longitude < -180 || item.longitude > 180) {
      throw new Error(`Invalid coordinates for detection ${item.id}.`);
    }
    timestamp(item.detectedAt);
    if (item.locationUncertaintyM !== undefined &&
        (!Number.isFinite(item.locationUncertaintyM) || item.locationUncertaintyM < 0 || item.locationUncertaintyM > MAX_SPATIAL_WINDOW_M)) {
      throw new Error(`Invalid location uncertainty for detection ${item.id}.`);
    }
  }
}

function center(members: Detection[]): { latitude: number; longitude: number } {
  // Spherical mean avoids longitude wrap errors around the antimeridian.
  let x = 0, y = 0, z = 0;
  for (const item of members) {
    const lat = radians(item.latitude), lon = radians(item.longitude);
    x += Math.cos(lat) * Math.cos(lon);
    y += Math.cos(lat) * Math.sin(lon);
    z += Math.sin(lat);
  }
  const count = members.length;
  x /= count; y /= count; z /= count;
  return {
    latitude: Math.atan2(z, Math.sqrt(x * x + y * y)) * 180 / Math.PI,
    longitude: Math.atan2(y, x) * 180 / Math.PI,
  };
}

export function clusterDetections(
  detections: Detection[],
  options: ClusterOptions,
): Cluster[] {
  validate(detections, options);
  const ordered = [...detections].sort((a, b) =>
    timestamp(a.detectedAt) - timestamp(b.detectedAt) || a.id.localeCompare(b.id));
  const groups: Detection[][] = [];
  const maxWindowMs = options.temporalWindowMinutes * 60_000;

  // Complete-link constraint: a new observation must fit the space/time
  // window against every existing member. This prevents chain-link clusters
  // from growing without bound through a sequence of individually close points.
  for (const detection of ordered) {
    const time = timestamp(detection.detectedAt);
    const candidates = groups.map((members, index) => {
      const times = members.map((member) => timestamp(member.detectedAt));
      const temporalSpan = Math.max(...times, time) - Math.min(...times, time);
      const distances = members.map((member) => haversineMeters(detection, member));
      // Conservative uncertainty envelope: both location-error radii are added
      // to center distance. Unknown uncertainty defaults to zero and is flagged
      // as absent in source metadata; it is never silently inferred.
      const adjustedDistances = members.map((member, i) => distances[i] +
        (detection.locationUncertaintyM ?? 0) + (member.locationUncertaintyM ?? 0));
      const maxAdjustedDistance = Math.max(...adjustedDistances);
      const fits = temporalSpan <= maxWindowMs &&
        maxAdjustedDistance <= options.spatialWindowM;
      return { index, fits, maxAdjustedDistance, meanDistance: adjustedDistances.reduce((s, v) => s + v, 0) / adjustedDistances.length };
    }).filter((candidate) => candidate.fits)
      .sort((a, b) => a.meanDistance - b.meanDistance || a.index - b.index);

    if (candidates.length) groups[candidates[0].index].push(detection);
    else groups.push([detection]);
  }

  return groups.filter((members) => members.length >= 2).map((members) => {
    const point = center(members);
    const sources = [...new Set(members.map((item) => item.source))].sort();
    const sensors = [...new Set(members.map((item) => item.sensor))].sort();
    let maxPairwiseDistanceM = 0;
    let maxUncertaintyAdjustedDistanceM = 0;
    for (let i = 0; i < members.length; i++) {
      for (let j = i + 1; j < members.length; j++) {
        const centerDistance = haversineMeters(members[i], members[j]);
        maxPairwiseDistanceM = Math.max(maxPairwiseDistanceM, centerDistance);
        maxUncertaintyAdjustedDistanceM = Math.max(maxUncertaintyAdjustedDistanceM,
          centerDistance + (members[i].locationUncertaintyM ?? 0) + (members[j].locationUncertaintyM ?? 0));
      }
    }
    const times = members.map((item) => timestamp(item.detectedAt));
    return {
      detectionIds: members.map((item) => item.id).sort(),
      firstDetectedAt: new Date(Math.min(...times)).toISOString(),
      lastDetectedAt: new Date(Math.max(...times)).toISOString(),
      centerLatitude: point.latitude,
      centerLongitude: point.longitude,
      detectionCount: members.length,
      distinctSensorCount: sensors.length,
      sources,
      sensors,
      maxPairwiseDistanceM,
      maxUncertaintyAdjustedDistanceM,
    };
  }).sort((a, b) => a.firstDetectedAt.localeCompare(b.firstDetectedAt) ||
    a.detectionIds[0].localeCompare(b.detectionIds[0]));
}
