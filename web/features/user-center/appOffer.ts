// The words and the memory of "Instale o app" (AppOffer.svelte).
const KEY = "vb.appOffer.hidden",
  HIDE = 14 * 864e5;

/** The person closed the row on this browser less than 14 days ago. */
export function offerHidden() {
  let at = 0;
  try {
    at = Number(localStorage.getItem(KEY)) || 0;
  } catch {}
  return Date.now() - at < HIDE;
}
export function hideOffer() {
  try {
    localStorage.setItem(KEY, String(Date.now()));
  } catch {}
}

export function offerSystem(): "windows" | "mac" | "other" {
  const name = navigator.platform || navigator.userAgent;
  if (/^win|windows/i.test(name)) return "windows";
  return /mac/i.test(name) ? "mac" : "other";
}

const COPY = {
  pt: {
    title: "Instale o app",
    notNow: "Agora não",
    download: "Baixar",
    copy: "Copiar",
    copied: "Copiado",
    paste: "Cole no Terminal",
    mac: "Suas salas num app, seus agents sempre ligados",
    other: "Seu Claude ligado",
  },
  en: {
    title: "Install the app",
    notNow: "Not now",
    download: "Download",
    copy: "Copy",
    copied: "Copied",
    paste: "Paste it in Terminal",
    mac: "Your rooms in an app, your agents always on",
    other: "Claude always on",
  },
} as const;
export const offerCopy = (lang: "pt" | "en") => COPY[lang];
