import type { Hook } from "../api";
import type { Translate } from "../../../lib/translate";
import type { HooksApi, Webhooks } from "./webhooks.svelte";

/** "Girar" and "Revogar" ask first. The dialog keeps its text while it closes. */
export function createHookQuestion(
  props: () => { api: HooksApi; t: Translate; webhooks: Webhooks },
) {
  let asked = $state.raw<{ kind: "rotate" | "revoke"; hook: Hook } | null>(
      null,
    ),
    open = $state.raw(false),
    busy = $state.raw(false);
  return {
    get open() {
      return open;
    },
    set open(next) {
      open = next;
    },
    get busy() {
      return busy;
    },
    get title() {
      const { t } = props();
      return asked?.kind === "revoke"
        ? t("Revogar webhook")
        : t("Girar o token do webhook");
    },
    get description() {
      const { t } = props(),
        name = asked?.hook.name ?? "";
      return asked?.kind === "revoke"
        ? t(
            "Revogar o webhook {name}? Quem usa essa URL passa a receber erro e as mensagens antigas ficam na thread.",
            { name },
          )
        : t(
            "Girar o token de {name}? A URL atual para de funcionar e a nova aparece na lista.",
            { name },
          );
    },
    get confirmLabel() {
      const { t } = props();
      return asked?.kind === "revoke" ? t("Revogar") : t("Girar");
    },
    ask(kind: "rotate" | "revoke", hook: Hook) {
      asked = { kind, hook };
      props().webhooks.say("");
      open = true;
    },
    async confirm() {
      if (!asked || busy) return;
      const { api, t, webhooks } = props(),
        { kind, hook } = asked;
      busy = true;
      try {
        if (kind === "revoke") {
          await api.revoke(hook.id);
          webhooks.drop(hook.id);
        } else webhooks.replace(await api.rotate(hook.id));
      } catch {
        webhooks.say(
          kind === "revoke"
            ? t("Não deu para revogar o webhook.")
            : t("Não deu para girar o token."),
        );
      } finally {
        busy = false;
        open = false;
      }
    },
  };
}
export type HookQuestion = ReturnType<typeof createHookQuestion>;
