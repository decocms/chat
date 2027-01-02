import type { Translate } from "../../../lib/translate";
import type { Bot, createBotsApi } from "../botsApi";

export type BotsApi = ReturnType<typeof createBotsApi>;

/** The bots of the room: the list, and the one line under its title that says what went wrong. */
export function createBotList(
  props: () => { api: BotsApi; t: Translate },
  /** A picture was set at this URL: an avatar that failed there may ask again. */
  forgetPicture: (url: string) => void,
) {
  let all = $state.raw<Bot[] | null>(null),
    loadFailed = $state.raw(false),
    error = $state.raw(""),
    busy = $state.raw(false);
  const showPicture = ({ avatar_url }: Bot) => {
    if (avatar_url) forgetPicture(avatar_url);
  };
  const replace = (next: Bot) => {
    // Only the list and the wake switch's own answer say `wake`: another answer keeps the one on the screen.
    all = (all ?? []).map((item) =>
      item.id === next.id ? { ...next, wake: next.wake ?? item.wake } : item,
    );
    showPicture(next);
  };
  return {
    /** Null: not loaded yet. */
    get all() {
      return all;
    },
    get loadFailed() {
      return loadFailed;
    },
    get error() {
      return error;
    },
    /** A bot comes or goes: one at a time. */
    get busy() {
      return busy;
    },
    say(next: string) {
      error = next;
    },
    async load() {
      loadFailed = false;
      try {
        all = await props().api.list();
      } catch {
        loadFailed = true;
      }
    },
    replace,
    add(bot: Bot) {
      showPicture(bot);
      all = [bot, ...(all ?? [])];
    },
    /** Runs `change` with the list busy. */
    async during(change: () => Promise<void>) {
      busy = true;
      try {
        await change();
      } finally {
        busy = false;
      }
    },
    async saveWake(bot: Bot, wake: boolean) {
      if (wake === !!bot.wake) return;
      const { api, t } = props();
      try {
        replace(await api.setWake(bot.id, wake));
        error = "";
      } catch {
        error = t("Não deu para salvar se o bot acorda agents.");
      }
    },
    async remove(bot: Bot) {
      const { api, t } = props();
      try {
        await api.remove(bot.id);
        all = (all ?? []).filter((item) => item.id !== bot.id);
        error = "";
      } catch {
        error = t("Não deu para remover o bot.");
      }
    },
  };
}
export type BotList = ReturnType<typeof createBotList>;
