import type { Translate } from "../../../lib/translate";
import type { Bot, MyBot } from "../botsApi";
import type { BotsApi } from "./list.svelte";

const NONE: readonly MyBot[] = [];
// Not the bots already here: adding them would be a 409.
const notHere = (mine: readonly MyBot[], here: readonly Bot[] | null) =>
  mine.filter((bot) => !here?.some((b) => b.id === bot.id));

/** "Bot existente": one more room for a bot you hold. Proof: a room of yours where it is seated, or its token. */
export function createKnownBot(
  props: () => {
    roomId: string;
    api: BotsApi;
    t: Translate;
    myBots: () => Promise<MyBot[]>;
  },
  here: () => readonly Bot[] | null,
) {
  let mine = $state.raw<MyBot[] | null>(null),
    chosen = $state.raw(""),
    byToken = $state.raw(false),
    botId = $state.raw(""),
    token = $state.raw("");
  const addable = $derived(notHere(mine ?? NONE, here()));
  /** The room of yours that proves the chosen bot is yours. */
  const proof = () =>
    addable
      .find((bot) => bot.id === chosen)
      ?.rooms.find((room) => room.room !== props().roomId)?.room;
  return {
    /** False: your bots are not here yet. */
    get loaded() {
      return mine !== null;
    },
    get addable() {
      return addable;
    },
    get chosen() {
      return chosen;
    },
    get byToken() {
      return byToken;
    },
    get botId() {
      return botId;
    },
    set botId(next) {
      botId = next;
    },
    get token() {
      return token;
    },
    set token(next) {
      token = next;
    },
    clear() {
      chosen = "";
      byToken = false;
      botId = "";
      token = "";
    },
    /** True: your bots came. */
    async load() {
      try {
        mine = await props().myBots();
        return true;
      } catch {
        mine = [];
        return false;
      }
    },
    choose(bot: MyBot) {
      chosen = bot.id;
    },
    changeProof() {
      byToken = !byToken;
    },
    /** What is missing, or "". */
    missing() {
      const { t } = props();
      if (byToken)
        return botId.trim() && token.trim()
          ? ""
          : t("Informe o id e o token do bot.");
      return proof() ? "" : t("Escolha um bot.");
    },
    install: (name: string) =>
      props().api.installExisting(
        name,
        byToken
          ? { bot_id: botId.trim(), token: token.trim() }
          : { bot_id: chosen, from_room: proof() ?? "" },
      ),
    failure: (t: Translate) =>
      byToken ? t("Id ou token incorreto.") : t("Bot não adicionado."),
  };
}
export type KnownBot = ReturnType<typeof createKnownBot>;
