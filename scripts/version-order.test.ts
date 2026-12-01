// The hub replaces only an older hub (cli/versionOrder.ts).
import { expect, test } from "bun:test";
import { olderVersion } from "../cli/versionOrder";

test("only an older hub is replaced", () => {
  expect(olderVersion("1.10.4", "1.10.5")).toBe(true);
  expect(olderVersion("1.9.12", "1.10.0")).toBe(true);
  expect(olderVersion("1.10.5", "1.10.5")).toBe(false);
  expect(olderVersion("1.10.6", "1.10.5")).toBe(false);
  expect(olderVersion("2.0.0", "1.10.5")).toBe(false);
  expect(olderVersion(undefined, "1.10.5")).toBe(true);
  expect(olderVersion("dev", "1.10.5")).toBe(true);
});
