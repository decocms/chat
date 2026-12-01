// The download page's choice of file (web/features/download/platform.ts): system and chip from the user agent and
// Chromium's hints, and the buttons that follow from them.
import { expect, test } from "bun:test";
import {
  detectPlatform,
  downloadsFor,
} from "../web/features/download/platform";

const UA = {
  macSafari:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  macChrome:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  windows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
  linux:
    "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0",
  linuxArm:
    "Mozilla/5.0 (X11; Linux aarch64; rv:133.0) Gecko/20100101 Firefox/133.0",
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  android:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  chromebook:
    "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

test("a Mac in Safari: the chip is not known, so both .dmg files", () => {
  const p = detectPlatform(UA.macSafari);
  expect(p).toEqual({ os: "mac", arch: null });
  expect(downloadsFor(p).main).toEqual([
    "macos-aarch64.dmg",
    "macos-x86_64.dmg",
  ]);
  expect(downloadsFor(p).rest).toEqual([
    "windows-x86_64.msi",
    "linux-x86_64.AppImage",
    "linux-x86_64.deb",
  ]);
});

test("a Mac in Chrome: the chip from userAgentData", () => {
  const arm = detectPlatform(UA.macChrome, {
    platform: "macOS",
    architecture: "arm",
    mobile: false,
  });
  expect(downloadsFor(arm).main).toEqual(["macos-aarch64.dmg"]);
  expect(downloadsFor(arm).rest).toContain("macos-x86_64.dmg");
  const intel = detectPlatform(UA.macChrome, {
    platform: "macOS",
    architecture: "x86",
  });
  expect(downloadsFor(intel).main).toEqual(["macos-x86_64.dmg"]);
});

test("an iPad says Macintosh: its touch screen makes it a phone", () => {
  const p = detectPlatform(UA.macSafari, { touchPoints: 5 });
  expect(p.os).toBe("phone");
  expect(downloadsFor(p).main).toEqual([]);
  expect(downloadsFor(p).rest).toHaveLength(5);
});

test("Windows: the .msi", () => {
  expect(downloadsFor(detectPlatform(UA.windows)).main).toEqual([
    "windows-x86_64.msi",
  ]);
  expect(
    downloadsFor(detectPlatform("", { platform: "Windows" })).main,
  ).toEqual(["windows-x86_64.msi"]);
});

test("Linux: the AppImage, the .deb under it; an ARM Linux gets no button", () => {
  const d = downloadsFor(detectPlatform(UA.linux));
  expect(d.main).toEqual(["linux-x86_64.AppImage"]);
  expect(d.secondary).toEqual(["linux-x86_64.deb"]);
  expect(d.rest).not.toContain("linux-x86_64.deb");
  expect(downloadsFor(detectPlatform(UA.linuxArm)).main).toEqual([]);
});

test("phones and Chromebooks get the full list, no main button", () => {
  for (const ua of [UA.iphone, UA.android, UA.chromebook]) {
    const d = downloadsFor(detectPlatform(ua));
    expect(d.main).toEqual([]);
    expect(d.rest).toHaveLength(5);
  }
  expect(detectPlatform(UA.android).os).toBe("phone");
  expect(detectPlatform(UA.chromebook).os).toBe("other");
  expect(detectPlatform(UA.macChrome, { mobile: true }).os).toBe("phone");
});

test("the head of /download: title, description, canonical, og, twitter and JSON-LD in the request's language", async () => {
  const { downloadMeta } = await import("../src/downloadMeta");
  const pt = downloadMeta("https://chat.example.test", "pt", "1.10.16");
  for (const tag of [
    "<title>Baixe o app do deco.chat",
    'name="description" content="Suas salas',
    '<link rel="canonical" href="https://chat.example.test/download"',
    'property="og:url" content="https://chat.example.test/download"',
    'property="og:locale" content="pt_BR"',
    'property="og:image" content="https://chat.example.test/og-download.png?v=1"',
    'property="og:image:width" content="1200"',
    'property="og:image:alt"',
    'name="twitter:card" content="summary_large_image"',
  ])
    expect(pt).toContain(tag);
  const ld = JSON.parse(
    pt.match(/<script type="application\/ld\+json">(.*)<\/script>/)![1],
  );
  expect(ld).toMatchObject({
    "@type": "SoftwareApplication",
    name: "deco.chat",
    operatingSystem: "macOS, Windows, Linux",
    softwareVersion: "1.10.16",
    offers: { price: "0" },
  });
  const en = downloadMeta("https://chat.example.test", "en");
  expect(en).toContain("<title>Download the deco.chat app");
  expect(en).toContain(
    'content="https://chat.example.test/og-download-en.png?v=1"',
  );
  expect(en).not.toContain("softwareVersion");
});
