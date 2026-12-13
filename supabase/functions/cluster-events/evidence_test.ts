import { assertEquals, assertThrows } from "jsr:@std/assert";
import { clusterDetections, type Detection } from "./cluster.ts";
import { assessClusterEvidence, type EvidenceDetection } from "./evidence.ts";

const raw: Detection[] = [
  { id: "a", detectedAt: "2026-12-10T00:00:00Z", latitude: -0.5, longitude: 100.2, source: "FIRMS_A", sensor: "VIIRS", locationUncertaintyM: 100 },
  { id: "b", detectedAt: "2026-12-10T00:08:00Z", latitude: -0.5005, longitude: 100.2005, source: "FIRMS_B", sensor: "MODIS", locationUncertaintyM: 120 },
];
const cluster = clusterDetections(raw, { spatialWindowM: 1000, temporalWindowMinutes: 30 })[0];

Deno.test("assesses complete multi-source evidence without creating a fire score", () => {
  const records: EvidenceDetection[] = raw.map((d) => ({ ...d, freshnessStatus: "within_policy" }));
  const result = assessClusterEvidence(cluster, records);
  assertEquals(result.interpretation, "well_documented");
  assertEquals(result.freshness.coveragePercent, 100);
  assertEquals(result.locationUncertainty.maximumSuppliedRadiusM, 120);
  assertEquals(result.sourceCount, 2);
  assertEquals(result.sensorCount, 2);
  assertEquals(result.evidenceFlags, []);
  assertEquals("fireProbability" in result, false);
});

Deno.test("flags stale, future and unknown evidence explicitly", () => {
  const records: EvidenceDetection[] = [
    { ...raw[0], freshnessStatus: "stale" },
    { ...raw[1], locationUncertaintyM: undefined, freshnessStatus: "future_timestamp" },
  ];
  const result = assessClusterEvidence(cluster, records);
  assertEquals(result.interpretation, "partially_assessed");
  assertEquals(result.freshness.staleCount, 1);
  assertEquals(result.freshness.futureTimestampCount, 1);
  assertEquals(result.locationUncertainty.unknownCount, 1);
  assertEquals(result.evidenceFlags.includes("contains_stale_observations"), true);
  assertEquals(result.evidenceFlags.includes("location_uncertainty_incomplete"), true);
});

Deno.test("rejects cluster metadata that disagrees with its evidence", () => {
  const records: EvidenceDetection[] = raw.map((d) => ({ ...d, freshnessStatus: "within_policy" }));
  assertThrows(() => assessClusterEvidence({ ...cluster, distinctSensorCount: 1 }, records));
  assertThrows(() => assessClusterEvidence({ ...cluster, sources: ["UNRELATED"] }, records));
  assertThrows(() => assessClusterEvidence({ ...cluster, firstDetectedAt: "2026-12-11T00:00:00.000Z" }, records));
});

Deno.test("rejects evidence that does not exactly match cluster membership", () => {
  assertThrows(() => assessClusterEvidence(cluster, [
    { ...raw[0], freshnessStatus: "within_policy" },
    { ...raw[0], id: "other", freshnessStatus: "within_policy" },
  ]));
});
