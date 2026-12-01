// /.well-known/assetlinks.json (src/androidLinks.ts): which Android builds may open deco.chat links themselves.
import { expect, test } from "bun:test";
import { ANDROID_DEBUG_CERT, ANDROID_PACKAGE, androidCerts, assetLinks } from "../src/androidLinks";

const RELEASE = "AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99";

test("the debug build is always allowed", () => {
  expect(androidCerts({})).toEqual([ANDROID_DEBUG_CERT]);
});

test("release certificates come from the environment, checked and without repeats", () => {
  expect(androidCerts({ ANDROID_APP_CERTS: ` ${RELEASE.toLowerCase()} , not-a-cert, ${ANDROID_DEBUG_CERT}` })).toEqual([RELEASE, ANDROID_DEBUG_CERT]);
});

test("the statement lets the app handle every link", () => {
  const [statement] = assetLinks({ ANDROID_APP_CERTS: RELEASE });
  expect(statement!.relation).toEqual(["delegate_permission/common.handle_all_urls"]);
  expect(statement!.target).toEqual({ namespace: "android_app", package_name: ANDROID_PACKAGE, sha256_cert_fingerprints: [RELEASE, ANDROID_DEBUG_CERT] });
});
