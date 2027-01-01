import type { Hook, HookNotify } from "../api";
import type { Translate } from "../../../lib/translate";
import type { HooksApi, Webhooks } from "./webhooks.svelte";

/** What a card changes: the name, the notifications, the agents that it wakes and who it may mention. */
export function createHookSettings(
  props: () => { api: HooksApi; t: Translate; webhooks: Webhooks },
) {
  /** The name being typed in the open card, by hook id. */
  let names = $state.raw<Record<string, string>>({});
  const forget = (id: string) => {
    names = Object.fromEntries(
      Object.entries(names).filter(([key]) => key !== id),
    );
  };
  return {
    name: (hook: Hook) => names[hook.id] ?? hook.name,
    typeName(hook: Hook, value: string) {
      names = { ...names, [hook.id]: value };
    },
    /** The name field saves when it loses focus or on Enter, if it changed and is not empty. */
    async saveName(hook: Hook) {
      const { api, t, webhooks } = props();
      const value = (names[hook.id] ?? hook.name).trim();
      if (!value || value === hook.name) return forget(hook.id);
      const saved = await webhooks.save(
        api.rename(hook.id, value),
        t("Não deu para renomear o webhook."),
      );
      // A newer edit typed while this saved is kept, and saves on its own blur.
      if (saved && names[hook.id] === value) forget(hook.id);
    },
    async saveNotify(hook: Hook, notify: HookNotify) {
      const { api, t, webhooks } = props();
      if (notify === hook.notify) return;
      await webhooks.save(
        api.update(hook.id, { notify }),
        t("Não deu para salvar as notificações."),
      );
    },
    async saveWake(hook: Hook, wake: boolean) {
      const { api, t, webhooks } = props();
      if (wake === hook.wake) return;
      await webhooks.save(
        api.update(hook.id, { wake }),
        t("Não deu para salvar o despertar dos agents."),
      );
    },
    async saveMention(hook: Hook, email: string, on: boolean) {
      const { api, t, webhooks } = props();
      const others = hook.allowed_mentions.filter((item) => item !== email);
      const kept = hook.allowed_mentions.includes(email)
        ? hook.allowed_mentions
        : [...others, email];
      await webhooks.save(
        api.update(hook.id, { allowed_mentions: on ? kept : others }),
        t("Não deu para salvar quem pode ser mencionado."),
      );
    },
  };
}
export type HookSettings = ReturnType<typeof createHookSettings>;
