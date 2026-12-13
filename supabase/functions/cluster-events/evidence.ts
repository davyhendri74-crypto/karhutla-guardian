// Transparent evidence-quality descriptors for candidate fire-event clusters.
// These descriptors assess evidence completeness, never fire probability or confirmation.
import type { Cluster, Detection } from "./cluster.ts";

export type FreshnessStatus = "within_policy" | "stale" | "future_timestamp" | "not_assessed";
export type EvidenceDetection = Detection & {
  freshnessStatus: FreshnessStatus;
};

export type EvidenceAssessment = {
  detectionCount: number;
  sourceCount: number;
  sensorCount: number;
  freshness: {
    assessedCount: number;
    withinPolicyCount: number;
    staleCount: number;
    futureTimestampCount: number;
    notAssessedCount: number;
    coveragePercent: number;
  };
  locationUncertainty: {
    suppliedCount: number;
    unknownCount: number;
    coveragePercent: number;
    maximumSuppliedRadiusM: number | null;
  };
  evidenceFlags: string[];
  interpretation: "incomplete" | "partially_assessed" | "well_documented";
  limitations: string[];
};

export function assessClusterEvidence(
  cluster: Cluster,
  detections: EvidenceDetection[],
): EvidenceAssessment {
  if (!Array.isArray(detections) || detections.length !== cluster.detectionCount ||
      detections.length < 2) {
    throw new Error("Evidence detections must match the cluster count and contain at least two records.");
  }
  if (new Set(cluster.detectionIds).size !== cluster.detectionIds.length ||
      cluster.detectionIds.length !== cluster.detectionCount) {
    throw new Error("Cluster detection IDs and detection count are inconsistent.");
  }
  const ids = new Set<string>();
  for (const item of detections) {
    if (!item.id.trim() || ids.has(item.id) || !cluster.detectionIds.includes(item.id)) {
      throw new Error("Evidence detection IDs must be unique members of the cluster.");
    }
    ids.add(item.id);
    if (!["within_policy", "stale", "future_timestamp", "not_assessed"].includes(item.freshnessStatus)) {
      throw new Error(`Invalid freshness status for detection ${item.id}.`);
    }
    if (item.locationUncertaintyM !== undefined &&
        (!Number.isFinite(item.locationUncertaintyM) || item.locationUncertaintyM < 0)) {
      throw new Error(`Invalid location uncertainty for detection ${item.id}.`);
    }
  }
  if (ids.size !== cluster.detectionIds.length ||
      cluster.detectionIds.some((id) => !ids.has(id))) {
    throw new Error("Evidence records do not exactly match cluster membership.");
  }

  const actualSources = [...new Set(detections.map((d) => d.source))].sort();
  const actualSensors = [...new Set(detections.map((d) => d.sensor))].sort();
  const actualTimes = detections.map((d) => Date.parse(d.detectedAt));
  if (actualTimes.some((time) => !Number.isFinite(time))) {
    throw new Error("Evidence contains an invalid detection timestamp.");
  }
  const expectedFirst = new Date(Math.min(...actualTimes)).toISOString();
  const expectedLast = new Date(Math.max(...actualTimes)).toISOString();
  if (JSON.stringify(actualSources) !== JSON.stringify([...cluster.sources].sort()) ||
      JSON.stringify(actualSensors) !== JSON.stringify([...cluster.sensors].sort()) ||
      cluster.distinctSensorCount !== actualSensors.length ||
      cluster.firstDetectedAt !== expectedFirst || cluster.lastDetectedAt !== expectedLast) {
    throw new Error("Cluster source, sensor, or time metadata does not match its evidence records.");
  }

  const count = detections.length;
  const freshness = {
    assessedCount: detections.filter((d) => d.freshnessStatus !== "not_assessed").length,
    withinPolicyCount: detections.filter((d) => d.freshnessStatus === "within_policy").length,
    staleCount: detections.filter((d) => d.freshnessStatus === "stale").length,
    futureTimestampCount: detections.filter((d) => d.freshnessStatus === "future_timestamp").length,
    notAssessedCount: detections.filter((d) => d.freshnessStatus === "not_assessed").length,
    coveragePercent: 0,
  };
  freshness.coveragePercent = freshness.assessedCount / count * 100;

  const supplied = detections.flatMap((d) =>
    d.locationUncertaintyM === undefined ? [] : [d.locationUncertaintyM]);
  const locationUncertainty = {
    suppliedCount: supplied.length,
    unknownCount: count - supplied.length,
    coveragePercent: supplied.length / count * 100,
    maximumSuppliedRadiusM: supplied.length ? Math.max(...supplied) : null,
  };

  const evidenceFlags: string[] = [];
  if (freshness.notAssessedCount) evidenceFlags.push("freshness_not_assessed");
  if (freshness.staleCount) evidenceFlags.push("contains_stale_observations");
  if (freshness.futureTimestampCount) evidenceFlags.push("contains_future_timestamps");
  if (locationUncertainty.unknownCount) evidenceFlags.push("location_uncertainty_incomplete");
  if (cluster.distinctSensorCount < 2) evidenceFlags.push("single_sensor_only");
  if (new Set(detections.map((d) => d.source)).size < 2) evidenceFlags.push("single_source_only");

  const interpretation = freshness.coveragePercent === 0 ||
      locationUncertainty.coveragePercent === 0
    ? "incomplete"
    : evidenceFlags.length > 0 ? "partially_assessed" : "well_documented";

  return {
    detectionCount: count,
    sourceCount: new Set(detections.map((d) => d.source)).size,
    sensorCount: new Set(detections.map((d) => d.sensor)).size,
    freshness,
    locationUncertainty,
    evidenceFlags,
    interpretation,
    limitations: [
      "Evidence completeness is not fire probability or fire confirmation.",
      "Provider confidence scales are not compared or combined.",
      "Freshness status reflects the ingestion-time policy assessment, not guaranteed currentness.",
      "Unknown location uncertainty remains unknown and is not inferred.",
    ],
  };
}
