import { assertEquals, assertThrows } from "jsr:@std/assert";
import { clusterDetections, haversineMeters, type Detection } from "./cluster.ts";

const base: Detection[] = [
  { id: "a", detectedAt: "2026-12-10T00:00:00Z", latitude: -0.5, longitude: 100.2, source: "FIRMS_A", sensor: "VIIRS" },
  { id: "b", detectedAt: "2026-12-10T00:08:00Z", latitude: -0.5005, longitude: 100.2005, source: "FIRMS_B", sensor: "MODIS" },
];

Deno.test("groups nearby observations from separate sensors", () => {
  const result = clusterDetections(base, { spatialWindowM: 1000, temporalWindowMinutes: 30 });
  assertEquals(result.length, 1);
  assertEquals(result[0].detectionCount, 2);
  assertEquals(result[0].distinctSensorCount, 2);
  assertEquals(result[0].sources, ["FIRMS_A", "FIRMS_B"]);
});

Deno.test("does not group detections outside the spatial window", () => {
  const far = [{ ...base[1], latitude: 1 }];
  assertEquals(clusterDetections([base[0], ...far], { spatialWindowM: 500, temporalWindowMinutes: 30 }).length, 0);
});

Deno.test("does not group detections outside the time window", () => {
  const late = [{ ...base[1], detectedAt: "2026-12-10T03:00:00Z" }];
  assertEquals(clusterDetections([base[0], ...late], { spatialWindowM: 1000, temporalWindowMinutes: 30 }).length, 0);
});

Deno.test("complete-link prevents chain-link cluster expansion", () => {
  const chain: Detection[] = [
    { ...base[0], id: "a", longitude: 100.2000 },
    { ...base[0], id: "b", longitude: 100.2050 },
    { ...base[0], id: "c", longitude: 100.2100 },
  ];
  const result = clusterDetections(chain, { spatialWindowM: 600, temporalWindowMinutes: 30 });
  assertEquals(result.length, 1);
  assertEquals(result[0].detectionCount, 2);
  assertEquals(result[0].detectionIds, ["a", "b"]);
});

Deno.test("deterministic across input order", () => {
  const opts = { spatialWindowM: 1000, temporalWindowMinutes: 30 };
  assertEquals(clusterDetections(base, opts), clusterDetections([...base].reverse(), opts));
});

Deno.test("rejects duplicate IDs and invalid coordinates", () => {
  assertThrows(() => clusterDetections([base[0], base[0]], { spatialWindowM: 1000, temporalWindowMinutes: 30 }));
  assertThrows(() => clusterDetections([{ ...base[0], latitude: 91 }, base[1]], { spatialWindowM: 1000, temporalWindowMinutes: 30 }));
});

Deno.test("haversine distance is zero for identical points", () => {
  assertEquals(haversineMeters(base[0], base[0]), 0);
});

Deno.test("conservative uncertainty envelope blocks borderline grouping", () => {
  const uncertain = [
    { ...base[0], locationUncertaintyM: 400 },
    { ...base[1], locationUncertaintyM: 400 },
  ];
  assertEquals(clusterDetections(uncertain, { spatialWindowM: 500, temporalWindowMinutes: 30 }).length, 0);
});

Deno.test("reports center distance and uncertainty-adjusted distance", () => {
  const uncertain = [
    { ...base[0], locationUncertaintyM: 20 },
    { ...base[1], locationUncertaintyM: 30 },
  ];
  const result = clusterDetections(uncertain, { spatialWindowM: 1000, temporalWindowMinutes: 30 });
  assertEquals(result.length, 1);
  assertEquals(result[0].maxUncertaintyAdjustedDistanceM,
    result[0].maxPairwiseDistanceM + 50);
});

Deno.test("rejects invalid uncertainty values", () => {
  assertThrows(() => clusterDetections(
    [{ ...base[0], locationUncertaintyM: -1 }, base[1]],
    { spatialWindowM: 1000, temporalWindowMinutes: 30 },
  ));
});
