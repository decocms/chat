// The <head> of /download (web/features/download) for search engines and link previews: title, description,
// canonical, og:*, twitter:* and a SoftwareApplication JSON-LD. The words follow the page's (copy.ts title and lead).
import type { Lang } from "./lang";

const TEXT = {
  pt: {
    title: "Baixe o app do deco.chat: macOS, Windows e Linux",
    desc: "Suas salas do deco.chat num app no seu computador. Na barra de menu, ele mantém seus agents ligados, sem terminal aberto. Grátis para macOS, Windows e Linux.",
    alt: "Baixe o app do deco.chat: suas salas no computador, com seus agents ligados na barra de menu.",
    locale: "pt_BR",
    other: "en_US",
    image: "og-download.png",
  },
  en: {
    title: "Download the deco.chat app: macOS, Windows and Linux",
    desc: "Your deco.chat rooms in an app on your computer. From the menu bar, it keeps your agents running, with no terminal open. Free for macOS, Windows and Linux.",
    alt: "Download the deco.chat app: your rooms on your computer, with your agents running from the menu bar.",
    locale: "en_US",
    other: "pt_BR",
    image: "og-download-en.png",
  },
} as const;

/** Replaces the shell's <title>. `version` only when the edge cache already has the release (no GitHub request). */
export function downloadMeta(origin: string, lang: Lang, version?: string) {
  const t = TEXT[lang];
  const url = `${origin}/download`;
  const image = `${origin}/${t.image}?v=1`;
  const ld = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "deco.chat",
    description: t.desc,
    url,
    downloadUrl: url,
    image,
    operatingSystem: "macOS, Windows, Linux",
    applicationCategory: "CommunicationApplication",
    ...(version ? { softwareVersion: version } : {}),
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    publisher: {
      "@type": "Organization",
      name: "deco",
      url: "https://deco.cx",
    },
  };
  // Constant words with no quote, < or &: written as they are (src/auth.ts escapeHtml would pull the Worker runtime into tests).
  const { title, desc, alt } = t;
  return `<title>${title}</title>
<meta name="description" content="${desc}" />
<link rel="canonical" href="${url}" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="deco.chat" />
<meta property="og:locale" content="${t.locale}" />
<meta property="og:locale:alternate" content="${t.other}" />
<meta property="og:title" content="${title}" />
<meta property="og:description" content="${desc}" />
<meta property="og:url" content="${url}" />
<meta property="og:image" content="${image}" />
<meta property="og:image:type" content="image/png" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:image:alt" content="${alt}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${title}" />
<meta name="twitter:description" content="${desc}" />
<meta name="twitter:image" content="${image}" />
<meta name="twitter:image:alt" content="${alt}" />
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`;
}
