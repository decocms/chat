import type { Translate } from "../../../lib/translate";
import { avatarProblem } from "../api";
import { botUrlProblem, type InstalledBot } from "../botsApi";
import { pictureProblemText } from "../dialog/text";
import type { BotsApi } from "./list.svelte";

/** "Bot novo": its URL and its optional picture, which goes up after the install. */
export function createNewBot(props: () => { api: BotsApi; t: Translate }) {
  let url = $state.raw(""),
    image = $state.raw<File | null>(null);
  return {
    get url() {
      return url;
    },
    set url(next) {
      url = next;
    },
    get image() {
      return image;
    },
    clear() {
      url = "";
      image = null;
    },
    /** Why the server would refuse the file, or "": it is the picture now. */
    choose(file: File) {
      const problem = avatarProblem(file);
      if (problem) return pictureProblemText(problem, props().t);
      image = file;
      return "";
    },
    /** What is missing, or "". */
    missing: () =>
      botUrlProblem(url)
        ? props().t(
            "Use uma URL https (porta 443), como https://exemplo.com/deco.",
          )
        : "",
    /** The bot with its secrets, which come this once. A picture that fails does not undo it (the person can change it
     *  on the row). */
    async install(
      name: string,
    ): Promise<{ bot: InstalledBot; pictureFailed: boolean }> {
      const { api } = props();
      const bot = await api.install(name, url.trim());
      if (!image) return { bot, pictureFailed: false };
      try {
        const pictured = await api.setAvatar(bot.id, image);
        return { bot: { ...bot, ...pictured }, pictureFailed: false };
      } catch {
        return { bot, pictureFailed: true };
      }
    },
  };
}
export type NewBot = ReturnType<typeof createNewBot>;
