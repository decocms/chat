import { copyChatText } from "../../chat/clipboard";
import type { Hook } from "../api";
import type { Translate } from "../../../lib/translate";
import type { Webhooks } from "./webhooks.svelte";

/** Copies a webhook's address. Its button shows the check for two seconds. */
export function createHookCopying(
  props: () => { t: Translate; webhooks: Webhooks },
) {
  let copied = $state.raw("");
  return {
    get copied() {
      return copied;
    },
    async copy(hook: Hook) {
      const { t, webhooks } = props();
      try {
        await copyChatText(hook.url);
        copied = hook.id;
        setTimeout(() => {
          if (copied === hook.id) copied = "";
        }, 2000);
      } catch {
        webhooks.say(t("Não deu para copiar o link."));
      }
    },
  };
}
export type HookCopying = ReturnType<typeof createHookCopying>;
