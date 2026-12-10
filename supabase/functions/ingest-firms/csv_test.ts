import { assertEquals, assertRejects } from "jsr:@std/assert";
import { parseCsv } from "./csv.ts";

Deno.test("parses ordinary FIRMS rows", () => {
  const rows = parseCsv("latitude,longitude,acq_date,acq_time\n-0.5,100.2,2026-12-10,0130\n");
  assertEquals(rows.length, 1);
  assertEquals(rows[0].latitude, "-0.5");
  assertEquals(rows[0].acq_time, "0130");
});

Deno.test("parses quoted commas, escaped quotes, and embedded newlines", () => {
  const rows = parseCsv('latitude,longitude,note\n1,2,"near, ""old"" road\nsector"\n');
  assertEquals(rows[0].note, 'near, "old" road\nsector');
});

Deno.test("supports CRLF and UTF-8 BOM", () => {
  const rows = parseCsv('\uFEFFlatitude,longitude\r\n1,2\r\n');
  assertEquals(rows.length, 1);
});

Deno.test("rejects unterminated quoted field", () => {
  assertRejects(() => Promise.resolve(parseCsv('latitude,longitude\n1,2,"bad')));
});

Deno.test("rejects duplicate headers", () => {
  assertRejects(() => Promise.resolve(parseCsv("latitude,longitude,latitude\n1,2,3")));
});

Deno.test("rejects rows with mismatched field counts", () => {
  assertRejects(() => Promise.resolve(parseCsv("latitude,longitude\n1,2,3")));
});
