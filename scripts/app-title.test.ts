import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  APP_NAME,
  INSTALLED_QUERY,
  tabTitle,
} from "../web/features/notifications/title";
import {
  createAppBadge,
  type BadgeNavigator,
} from "../web/features/notifications/appBadge";

test("the app name is the manifest's short_name, which Chrome compares the title with", () => {
  for (const file of ["manifest.webmanifest", "manifest-android.webmanifest"]) {
    const manifest: unknown = JSON.parse(
      readFileSync(new URL(`../public/${file}`, import.meta.url), "utf8"),
    );
    expect(manifest).toMatchObject({ short_name: APP_NAME });
  }
  expect(INSTALLED_QUERY).toContain("(display-mode: standalone)");
});

test("an installed app's title starts with the app name, so Chrome keeps the count", () => {
  for (const [page, inbox] of [
    ["", 0],
    ["", 3],
    ["Room", 0],
    ["Room", 3],
  ] as const)
    expect(tabTitle(page, inbox, true).startsWith(APP_NAME)).toBe(true);
  expect(tabTitle("", 0, true)).toBe("deco.chat");
  expect(tabTitle("", 3, true)).toBe("deco.chat (3)");
  expect(tabTitle("Room", 0, true)).toBe("deco.chat · Room");
  expect(tabTitle("Room", 3, true)).toBe("deco.chat (3) · Room");
  expect(tabTitle("Room", 100, true)).toBe("deco.chat (99+) · Room");
});

function fakeNavigator(fail = false) {
  const calls: string[] = [];
  const nav: BadgeNavigator = {
    setAppBadge(n) {
      calls.push(`set ${n}`);
      return fail
        ? Promise.reject(new Error("NotAllowedError"))
        : Promise.resolve();
    },
    clearAppBadge() {
      calls.push("clear");
      return Promise.resolve();
    },
  };
  return { nav, calls };
}

test("the app badge follows the Inbox's count, once per change, and 0 clears it", () => {
  const { nav, calls } = fakeNavigator();
  const badge = createAppBadge(nav);
  badge(2);
  badge(2);
  badge(5);
  badge(0);
  badge(0);
  badge(1);
  expect(calls).toEqual(["set 2", "set 5", "clear", "set 1"]);
});

test("the app badge does nothing without the Badging API and ignores a refusal", async () => {
  expect(() => createAppBadge(undefined)(3)).not.toThrow();
  expect(() => createAppBadge({})(3)).not.toThrow();
  const { nav, calls } = fakeNavigator(true);
  createAppBadge(nav)(4);
  await Promise.resolve();
  expect(calls).toEqual(["set 4"]);
});
