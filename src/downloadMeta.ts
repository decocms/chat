// The <head> of /download (web/features/download) for search engines and link previews: title, description,
// canonical, og:*, twitter:* and a SoftwareApplication JSON-LD. Plain words, the landing's (decocms.com/chat): the app puts your Claude and Codex in the chat.
import type { Lang } from "./lang";

const TEXT = {
  pt: {
    title: "Baixe o app do deco.chat: seu Claude e seu Codex no chat do time",
    desc: "O app do deco.chat conecta o Claude e o Codex do seu computador ao chat do seu time. Seu time pede, seu agente faz, você aprova. Grátis para macOS, Windows e Linux.",
    alt: "Seu Claude e seu Codex no chat: o app do deco.chat conecta os dois ao chat do seu time.",
    locale: "pt_BR",
    other: "en_US",
    image: "og-download.png",
  },
  en: {
    title: "Download the deco.chat app: your Claude and Codex in your team chat",
    desc: "The deco.chat app connects the Claude and Codex on your computer to your team chat. Your team asks, your agent does it, you approve. Free for macOS, Windows and Linux.",
    alt: "Your Claude and Codex in the chat: the deco.chat app connects both to your team chat.",
    locale: "en_US",
    other: "pt_BR",
    image: "og-download-en.png",
  },
} as const;

/** Replaces the shell's <title>. `version` only when the edge cache already has the release (no GitHub request). */
export function downloadMeta(origin: string, lang: Lang, version?: string) {
  const t = TEXT[lang];
  const url = `${origin}/download`;
  const image = `${origin}/${t.image}?v=2`;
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
