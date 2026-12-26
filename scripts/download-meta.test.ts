// The head of /download (src/downloadMeta.ts): title, description, canonical, og, twitter and JSON-LD per language.
import { expect, test } from "bun:test";
import { downloadMeta } from "../src/downloadMeta";

test("the head of /download in the request's language", () => {
  const pt = downloadMeta("https://chat.example.test", "pt", "1.10.16");
  for (const tag of [
    "<title>Baixe o app do deco.chat",
    'name="description" content="O app do deco.chat conecta o Claude e o Codex',
    '<link rel="canonical" href="https://chat.example.test/download"',
    'property="og:url" content="https://chat.example.test/download"',
    'property="og:locale" content="pt_BR"',
    'property="og:image" content="https://chat.example.test/og-download.png?v=2"',
    'property="og:image:width" content="1200"',
    'property="og:image:alt"',
    'name="twitter:card" content="summary_large_image"',
  ])
    expect(pt).toContain(tag);
  const ld = JSON.parse(
    pt.match(/<script type="application\/ld\+json">(.*)<\/script>/)![1]!,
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
    'content="https://chat.example.test/og-download-en.png?v=2"',
  );
  expect(en).not.toContain("softwareVersion");
});
