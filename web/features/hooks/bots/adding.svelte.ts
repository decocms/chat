import type { Translate } from "../../../lib/translate";
import type { InstalledBot, MyBot } from "../botsApi";
import { createKnownBot } from "./knownBot.svelte";
import type { BotList, BotsApi } from "./list.svelte";
import { createNewBot } from "./newBot.svelte";
import { takenText } from "./text";

/** "Adicionar bot": a new one or one that you have, its name, and what the install answered. Each opening starts over. */
export function createBotAdding(
  props: () => {
    roomId: string;
    api: BotsApi;
    t: Translate;
    myBots: () => Promise<MyBot[]>;
  },
  list: BotList,
) {
  const fresh = createNewBot(props),
    known = createKnownBot(props, () => list.all);
  let open = $state.raw(false),
    mode = $state.raw<"new" | "existing">("new"),
    name = $state.raw(""),
    error = $state.raw(""),
    made = $state.raw<InstalledBot | null>(null),
    pictureFailed = $state.raw(false);
  return {
    fresh,
    known,
    get open() {
      return open;
    },
    set open(next) {
      open = next;
    },
    get mode() {
      return mode;
    },
    get name() {
      return name;
    },
    set name(next) {
      name = next;
    },
    get error() {
      return error;
    },
    get busy() {
      return list.busy;
    },
    /** The new bot with its secrets: the dialog shows them, and they are gone when it opens again. */
    get made() {
      return made;
    },
    get pictureFailed() {
      return pictureFailed;
    },
    start() {
      fresh.clear();
      known.clear();
      name = "";
      error = "";
      made = null;
      pictureFailed = false;
      mode = "new";
      open = true;
    },
    close() {
      open = false;
    },
    showNew() {
      mode = "new";
    },
    async showKnown() {
      mode = "existing";
      error = "";
      if (!(await known.load()))
        error = props().t("Não deu para carregar seus bots.");
    },
    choose(bot: MyBot) {
      known.choose(bot);
      name = bot.name;
      error = "";
    },
    changeProof() {
      known.changeProof();
      error = "";
    },
    choosePicture(file: File | undefined) {
      if (file) error = fresh.choose(file);
    },
    async installNew() {
      if (list.busy) return;
      const { t } = props();
      error = name.trim() ? fresh.missing() : t("Dê um nome ao bot.");
      if (error) return;
      await list.during(async () => {
        try {
          const result = await fresh.install(name.trim());
          if (result.pictureFailed) pictureFailed = true;
          list.add(result.bot);
          made = result.bot;
        } catch (reason) {
          error = takenText(reason, t) ?? t("Bot não adicionado.");
        }
      });
    },
    async installKnown() {
      if (list.busy) return;
      const { t } = props();
      error = known.missing() || (name.trim() ? "" : t("Dê um nome ao bot."));
      if (error) return;
      await list.during(async () => {
        try {
          list.add(await known.install(name.trim()));
          open = false;
        } catch (reason) {
          error = takenText(reason, t) ?? known.failure(t);
        }
      });
    },
  };
}
export type BotAdding = ReturnType<typeof createBotAdding>;
