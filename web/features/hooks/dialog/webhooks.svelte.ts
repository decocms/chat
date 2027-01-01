import type { createHooksApi, Hook } from "../api";
import type { Translate } from "../../../lib/translate";

export type HooksApi = ReturnType<typeof createHooksApi>;

/** The webhooks of the thread: the list, a new one, which card is open, and the one line that says what went wrong. */
export function createWebhooks(props: () => { api: HooksApi; t: Translate }) {
  let list = $state.raw<Hook[] | null>(null),
    loadFailed = $state.raw(false),
    creating = $state.raw(false),
    error = $state.raw(""),
    expanded = $state.raw("");
  /** "Webhook", else the first free "Webhook 2", "Webhook 3"… in this thread. */
  function defaultName(): string {
    const taken = (list ?? []).map((hook) => hook.name);
    const base = props().t("Webhook");
    if (!taken.includes(base)) return base;
    let n = 2;
    while (taken.includes(`${base} ${n}`)) n++;
    return `${base} ${n}`;
  }
  const replace = (next: Hook) => {
    list = (list ?? []).map((item) => (item.id === next.id ? next : item));
  };
  return {
    /** Null: not loaded yet. */
    get list() {
      return list;
    },
    get loadFailed() {
      return loadFailed;
    },
    get creating() {
      return creating;
    },
    get error() {
      return error;
    },
    get expanded() {
      return expanded;
    },
    say(next: string) {
      error = next;
    },
    async load() {
      loadFailed = false;
      try {
        list = await props().api.list();
      } catch {
        loadFailed = true;
      }
    },
    async create(scope?: "room") {
      if (creating) return;
      creating = true;
      error = "";
      try {
        const made = await props().api.create(defaultName(), scope);
        list = [made, ...(list ?? [])];
        expanded = made.id;
      } catch {
        error = props().t("Não deu para criar o webhook.");
      } finally {
        creating = false;
      }
    },
    toggle(id: string) {
      expanded = expanded === id ? "" : id;
      error = "";
    },
    replace,
    drop(id: string) {
      list = (list ?? []).filter((item) => item.id !== id);
    },
    /** Shows what the server saved, or `failure`. True: saved. */
    async save(saving: Promise<Hook>, failure: string) {
      try {
        replace(await saving);
        error = "";
        return true;
      } catch {
        error = failure;
        return false;
      }
    },
  };
}
export type Webhooks = ReturnType<typeof createWebhooks>;
