import { expect, test } from "bun:test";
import { r2Class, PRICE } from "../src/costs";

test("R2 operations: deletes are free, Get/Head are class B, the rest class A", () => {
  expect(r2Class("DeleteObject")).toBe(null);
  expect(r2Class("AbortMultipartUpload")).toBe(null);
  expect(r2Class("GetObject")).toBe("b");
  expect(r2Class("HeadObject")).toBe("b");
  expect(r2Class("PutObject")).toBe("a");
  expect(r2Class("ListObjects")).toBe("a");
});

test("prices are per unit: 1M Worker requests is US$ 0.30, 1k emails US$ 0.35", () => {
  expect(PRICE.workers_requests.usd * 1e6).toBeCloseTo(0.3);
  expect(PRICE.email.usd * 1000).toBeCloseTo(0.35);
});
