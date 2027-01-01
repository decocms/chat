import type { ChatActions, ChatBridge } from "../../app/chatTypes";
import { createApplicationCopy } from "../../features/application/copy";

export const noop = () => {};

/** What a gallery page reads from its URL: the language (`lang=en`), the theme (`theme=dark`, put on the page) and the
 *  rest of its own. */
export function galleryPage() {
  const params = new URL(location.href).searchParams;
  const language = params.get("lang") === "en" ? "en" : "pt";
  document.documentElement.dataset.theme =
    params.get("theme") === "dark" ? "dark" : "light";
  return { params, language, t: createApplicationCopy(language) } as const;
}

/** What a chat reads of its room, with no server. */
export function chatBridge(
  { language, t }: Pick<ReturnType<typeof galleryPage>, "language" | "t">,
  names: Record<string, string>,
  ago: ChatBridge["ago"] = () => "5 min",
): ChatBridge {
  const locale = language === "en" ? "en-US" : "pt-BR";
  return {
    t,
    name: (email) => names[email] ?? email.split("@")[0]!,
    locale,
    avatarVersion: () => null,
    ago,
    hhmm: (ts) =>
      new Date(ts).toLocaleTimeString(locale, {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }),
    waiting: () => false,
  };
}

/** What a person can do in a chat, with no server: each request is accepted and nothing opens. */
export const chatActions = (more: object = {}) =>
  ({
    request: async () => ({ ok: true }),
    draftReply: noop,
    reply: noop,
    navigate: noop,
    openFile: noop,
    ...more,
  }) as unknown as ChatActions;
