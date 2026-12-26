/** The settings page's sections, in page order: each is an anchor (`/settings#cloud`) and a row in its sidebar. */
export const SETTINGS_SECTIONS = [
  "profile",
  "agents",
  "cloud",
  "emoji",
  "device",
] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

const pt = {
  title: "Configurações",
  profile: "Perfil",
  agents: "Agents",
  cloud: "Agents na nuvem",
  emoji: "Emojis da empresa",
  device: "Este aparelho",
  saveFailed: "Não deu para salvar.",
  saveUnconfirmed: "Não sabemos se salvou. Confira.",
  refresh: "Atualizar",
  retry: "Tentar de novo",
  loadFailed: "Não deu para carregar.",
  unavailable: "Indisponível neste navegador.",
  lockFailed: "Face ID não ativado.",
  lockUnavailable: "Face ID indisponível neste navegador.",
  unlockFailed: "Não deu para desbloquear.",
};
const en: Record<keyof typeof pt, string> = {
  title: "Settings",
  profile: "Profile",
  agents: "Agents",
  cloud: "Cloud agents",
  emoji: "Company emoji",
  device: "This device",
  saveFailed: "Couldn't save.",
  saveUnconfirmed: "Not sure it saved. Check it.",
  refresh: "Refresh",
  retry: "Try again",
  loadFailed: "Couldn't load.",
  unavailable: "Unavailable in this browser.",
  lockFailed: "Face ID not turned on.",
  lockUnavailable: "Face ID unavailable in this browser.",
  unlockFailed: "Couldn't unlock.",
};
export const settingsText = (lang: "pt" | "en", key: keyof typeof pt) =>
  (lang === "en" ? en : pt)[key];

/** The page's address: a section anchor, and the room to show cloud agents for (`?room=`). */
export const settingsHref = (section?: SettingsSection, room?: string) =>
  `/settings${room ? `?room=${encodeURIComponent(room)}` : ""}${section ? `#${section}` : ""}`;
