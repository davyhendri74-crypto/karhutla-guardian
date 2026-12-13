// Deterministic persistence plan for candidate events.
// This module prepares validated writes only; it does not access Supabase or issue alerts.
import { haversineMeters, type Cluster, type ClusterOptions, type Detection } from "./cluster.ts";

export type CandidateEventPlanOptions = ClusterOptions & {
  algorithmVersion: string;
};

export type CandidateEventPlan = {
  idempotencyKey: string;
  event: {
    event_code: string;
    event_status: "candidate";
    first_detected_at: string;
    last_detected_at: string;
    center_latitude: number;
    center_longitude: number;
    detection_count: number;
    sensor_count: number;
    source_names: string[];
    cluster_method: "complete_link_spatiotemporal";
    cluster_version: string;
    spatial_window_m: number;
    temporal_window_minutes: number;
    candidate_metadata: Record<string, unknown>;
  };
  memberships: Array<{
    hotspot_id: string;
    linking_method: "spatiotemporal_rule";
    algorithm_version: string;
    distance_m: number;
    time_delta_minutes: number;
    link_metadata: Record<string, unknown>;
  }>;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function stableEventCode(ids: string[], version: string): Promise<string> {
  const canonical = [version.trim(), ...[...ids].sort()].join("\n");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  const hex = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `KGE-${hex.slice(0, 32).toUpperCase()}`;
}

export async function prepareCandidateEventPlan(
  cluster: Cluster,
  detections: Detection[],
  options: CandidateEventPlanOptions,
): Promise<CandidateEventPlan> {
  if (!options.algorithmVersion.trim()) throw new Error("algorithmVersion is required.");
  if (!Number.isFinite(options.spatialWindowM) || options.spatialWindowM <= 0 ||
      options.spatialWindowM > 100_000) throw new Error("Invalid spatial window.");
  if (!Number.isInteger(options.temporalWindowMinutes) ||
      options.temporalWindowMinutes <= 0 || options.temporalWindowMinutes > 10_080) {
    throw new Error("Invalid temporal window.");
  }
  if (detections.length !== cluster.detectionCount || detections.length < 2 ||
      new Set(cluster.detectionIds).size !== cluster.detectionIds.length ||
      cluster.detectionIds.length !== cluster.detectionCount) {
    throw new Error("Cluster membership count is inconsistent.");
  }
  const byId = new Map(detections.map((d) => [d.id, d]));
  if (byId.size !== detections.length ||
      cluster.detectionIds.some((id) => !byId.has(id)) ||
      detections.some((d) => !UUID_PATTERN.test(d.id))) {
    throw new Error("Every cluster member must map to one unique hotspot UUID.");
  }
  const ordered = [...detections].sort((a, b) => a.id.localeCompare(b.id));
  const sources = [...new Set(ordered.map((d) => d.source))].sort();
  const sensors = [...new Set(ordered.map((d) => d.sensor))].sort();
  if (JSON.stringify(sources) !== JSON.stringify([...cluster.sources].sort()) ||
      JSON.stringify(sensors) !== JSON.stringify([...cluster.sensors].sort()) ||
      sensors.length !== cluster.distinctSensorCount) {
    throw new Error("Cluster source or sensor metadata does not match detections.");
  }
  const firstMs = Math.min(...ordered.map((d) => Date.parse(d.detectedAt)));
  const lastMs = Math.max(...ordered.map((d) => Date.parse(d.detectedAt)));
  if (!Number.isFinite(firstMs) || !Number.isFinite(lastMs) ||
      new Date(firstMs).toISOString() !== cluster.firstDetectedAt ||
      new Date(lastMs).toISOString() !== cluster.lastDetectedAt) {
    throw new Error("Cluster time bounds do not match detection timestamps.");
  }
  if ((lastMs - firstMs) > options.temporalWindowMinutes * 60_000) {
    throw new Error("Cluster temporal span exceeds the persistence policy window.");
  }
  if (!Number.isFinite(cluster.centerLatitude) || cluster.centerLatitude < -90 ||
      cluster.centerLatitude > 90 || !Number.isFinite(cluster.centerLongitude) ||
      cluster.centerLongitude < -180 || cluster.centerLongitude > 180) {
    throw new Error("Cluster center coordinates are invalid.");
  }
  if (!Number.isFinite(cluster.maxPairwiseDistanceM) ||
      cluster.maxPairwiseDistanceM < 0 ||
      !Number.isFinite(cluster.maxUncertaintyAdjustedDistanceM) ||
      cluster.maxUncertaintyAdjustedDistanceM < cluster.maxPairwiseDistanceM ||
      cluster.maxUncertaintyAdjustedDistanceM > options.spatialWindowM) {
    throw new Error("Cluster geometry exceeds or violates the persistence policy window.");
  }
  const eventCode = await stableEventCode(cluster.detectionIds, options.algorithmVersion);
  const memberships = ordered.map((d) => ({
    hotspot_id: d.id,
    linking_method: "spatiotemporal_rule" as const,
    algorithm_version: options.algorithmVersion,
    distance_m: haversineMeters(d, {
      latitude: cluster.centerLatitude,
      longitude: cluster.centerLongitude,
    }),
    time_delta_minutes: Math.round(Math.abs(Date.parse(d.detectedAt) - firstMs) / 60_000),
    link_metadata: {
      source: d.source,
      sensor: d.sensor,
      location_uncertainty_m: d.locationUncertaintyM ?? null,
      location_uncertainty_known: d.locationUncertaintyM !== undefined,
    },
  }));

  return {
    idempotencyKey: eventCode,
    event: {
      event_code: eventCode,
      event_status: "candidate",
      first_detected_at: cluster.firstDetectedAt,
      last_detected_at: cluster.lastDetectedAt,
      center_latitude: cluster.centerLatitude,
      center_longitude: cluster.centerLongitude,
      detection_count: cluster.detectionCount,
      sensor_count: cluster.distinctSensorCount,
      source_names: sources,
      cluster_method: "complete_link_spatiotemporal",
      cluster_version: options.algorithmVersion,
      spatial_window_m: options.spatialWindowM,
      temporal_window_minutes: options.temporalWindowMinutes,
      candidate_metadata: {
        max_pairwise_distance_m: cluster.maxPairwiseDistanceM,
        max_uncertainty_adjusted_distance_m: cluster.maxUncertaintyAdjustedDistanceM,
        sensor_names: sensors,
        persistence_plan_only: true,
        requires_human_review: true,
      },
    },
    memberships,
  };
}
