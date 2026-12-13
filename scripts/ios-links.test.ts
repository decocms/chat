// /.well-known/apple-app-site-association (src/iosLinks.ts): which links the iOS app opens itself.
import { expect, test } from "bun:test";
import { appSiteAssociation } from "../src/iosLinks";

test("the iOS app may open room links, and nothing else (not /auth or /oauth)", () => {
  expect(appSiteAssociation).toEqual({
    applinks: { details: [{ appIDs: ["V8H62PWVV9.cx.deco.ios"], components: [{ "/": "/b/*" }] }] },
  });
});

test("the Worker serves it with no session, before the sign-in check", async () => {
  const index = await Bun.file(new URL("../src/index.ts", import.meta.url)).text();
  const route = index.indexOf('app.get("/.well-known/apple-app-site-association"');
  expect(route).toBeGreaterThan(0);
  expect(route).toBeLessThan(index.indexOf('app.get("/assets/*"'));
});
