import { expect, test } from "bun:test";
import { timeRange, yourTimeParts } from "../src/client/mcp-app/format.ts";

test("the reader clock crosses a year and follows both sides of a DST jump", () => {
  expect(timeRange("2026-12-31T23:00Z", "2027-01-01T01:15Z", "UTC")).toBe(
    "11:00 PM – Fri Jan 1, 1:15 AM",
  );
  expect(
    yourTimeParts("2026-03-08T06:30Z", "2026-03-08T07:30Z", "America/New_York"),
  ).toEqual({
    day: "Sun Mar 8",
    clock: "1:30–3:30 AM",
    zone: "EST",
  });
});
