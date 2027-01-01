import { forgetPicture } from "../../../lib/components/Avatar.svelte";
import { avatarProblem, type Hook } from "../api";
import type { Translate } from "../../../lib/translate";
import type { HooksApi, Webhooks } from "./webhooks.svelte";

const problemText = (problem: "type" | "empty" | "size", t: Translate) =>
  problem === "type"
    ? t("Use uma imagem PNG, JPEG ou WebP.")
    : problem === "empty"
      ? t("A imagem está vazia. Escolha outra.")
      : t("A imagem passa de 256 KB. Escolha uma menor.");

/** The picture of a webhook. One file field serves all the cards: `pick` remembers whose picture it is. */
export function createHookPicture(
  props: () => { api: HooksApi; t: Translate; webhooks: Webhooks },
) {
  let input = $state.raw<HTMLInputElement>();
  let pickerFor = "";
  return {
    get input() {
      return input;
    },
    set input(next) {
      input = next;
    },
    pick(id: string) {
      pickerFor = id;
      input?.click();
    },
    /** A file the server would refuse says why, before the upload. */
    async send(file: File | undefined) {
      const { api, t, webhooks } = props();
      if (!file || !pickerFor) return;
      const problem = avatarProblem(file);
      if (problem) return webhooks.say(problemText(problem, t));
      webhooks.say("");
      try {
        const next = await api.setAvatar(pickerFor, file);
        if (next.avatar_url) forgetPicture(next.avatar_url);
        webhooks.replace(next);
      } catch {
        webhooks.say(t("Não deu para enviar a imagem."));
      }
    },
    async remove(hook: Hook) {
      const { api, t, webhooks } = props();
      try {
        webhooks.replace(await api.clearAvatar(hook.id));
      } catch {
        webhooks.say(t("Não deu para remover a imagem."));
      }
    },
  };
}
export type HookPictureControl = ReturnType<typeof createHookPicture>;
