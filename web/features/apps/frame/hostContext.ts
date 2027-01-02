import type { McpUiHostContext } from "@modelcontextprotocol/ext-apps/app-bridge";
import { MOBILE_QUERY } from "../../../lib/breakpoints";
import type { AppsProps } from "../types";
function isDark() {
  const { theme } = document.documentElement.dataset;
  return (
    theme === "dark" ||
    (theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches)
  );
}
/** What the app learns about the page around it, its size and who looks. */
export function hostContext(
  { room, lang, name }: AppsProps,
  frame: HTMLElement | null,
  inline: boolean,
): McpUiHostContext {
  const rect = frame?.getBoundingClientRect();
  return {
    theme: isDark() ? "dark" : "light",
    displayMode: inline ? "inline" : "fullscreen",
    availableDisplayModes: inline ? ["inline"] : ["fullscreen"],
    containerDimensions: {
      height: Math.round(rect?.height || 0),
      width: Math.round(rect?.width || 0),
    },
    locale: lang === "en" ? "en-US" : "pt-BR",
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    platform: matchMedia(MOBILE_QUERY).matches ? "mobile" : "web",
    user: { email: room.me, name: name(room.me) },
    room: { id: room.id, title: room.book.title },
  };
}
