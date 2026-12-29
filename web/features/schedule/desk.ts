import { get, writable, type Readable } from "svelte/store";
import type { CommandOutcome, RoomCommand } from "../../../shared/commands";
import type { ScheduledItem } from "../../../shared/schedule";

type Command = Extract<RoomCommand, { t: `schedule.${string}` }>;
/** What is open over the composer: the list, or the picker of a new message or of `item`'s new time. */
export type ScheduleSheet =
  { kind: "list" } | { kind: "when"; item?: ScheduledItem };
export type DeskState = {
  sheet: ScheduleSheet | null;
  /** The last one cancelled, while "Desfazer" is offered. */
  undo: ScheduledItem | null;
  /** The items with a change on its way. */
  busy: ReadonlySet<string>;
  /** Why the last change did not happen: the server's reason and what you tried (a `t()` key). */
  problem: { reason: unknown; action: string } | null;
};
export const UNDO_MS = 5_000;

/**
 * What the person does with the scheduled messages of a composer. Each change shows only when the room took it: a send
 * can be on its way at the same second, and then the room says so and the fresh list has the truth.
 */
export function createScheduleDesk(options: {
  request(command: Command): Promise<CommandOutcome>;
  /** For screen readers. */
  say(text: "Cancelada" | "Voltou" | "Enviada" | "Salva"): void;
  schedule?: (run: () => void, ms: number) => unknown;
  cancel?: (timer: unknown) => void;
}) {
  const state = writable<DeskState>({
    sheet: null,
    undo: null,
    busy: new Set(),
    problem: null,
  });
  const patch = (next: Partial<DeskState>) =>
    state.update((s) => ({ ...s, ...next }));
  const later = options.schedule ?? setTimeout,
    stop = options.cancel ?? ((timer) => clearTimeout(timer as number));
  let timer: unknown,
    active = true;
  const forget = () => {
    if (timer !== undefined) stop(timer);
    timer = undefined;
    patch({ undo: null });
  };
  async function run(
    id: string,
    command: Command,
    action: string,
  ): Promise<boolean> {
    if (!active || get(state).busy.has(id)) return false;
    patch({ busy: new Set([...get(state).busy, id]), problem: null });
    const out = await options
      .request(command)
      .catch(() => ({ ok: false as const, error: "failed" }));
    if (!active) return false;
    patch({
      busy: new Set([...get(state).busy].filter((one) => one !== id)),
    });
    if (out.ok) return true;
    patch({ problem: { reason: out, action } });
    // The list on screen can be old: that is why it was refused.
    void options.request({ t: "schedule.list" }).catch(() => {});
    return false;
  }
  return {
    state: { subscribe: state.subscribe } as Readable<DeskState>,
    open: (sheet: ScheduleSheet) => patch({ sheet, problem: null }),
    /** Closes what is open. The picker of an item goes back to the list. */
    close() {
      const { sheet } = get(state);
      patch({
        sheet: sheet?.kind === "when" && sheet.item ? { kind: "list" } : null,
        problem: null,
      });
    },
    closeAll: () => patch({ sheet: null, problem: null }),
    solved: () => patch({ problem: null }),
    async edit(item: ScheduledItem, text: string) {
      const ok = await run(
        item.id,
        { t: "schedule.edit", id: item.id, text },
        "Não deu para salvar.",
      );
      if (ok) options.say("Salva");
      return ok;
    },
    retime: (item: ScheduledItem, at: number) =>
      run(
        item.id,
        { t: "schedule.time", id: item.id, at },
        "Não deu para mudar o horário.",
      ),
    async sendNow(item: ScheduledItem) {
      const ok = await run(
        item.id,
        { t: "schedule.now", id: item.id },
        "Não deu para enviar.",
      );
      if (ok) {
        patch({ sheet: null });
        options.say("Enviada");
      }
      return ok;
    },
    async cancel(item: ScheduledItem) {
      const ok = await run(
        item.id,
        { t: "schedule.cancel", id: item.id },
        "Não deu para cancelar.",
      );
      if (!ok) return false;
      forget();
      patch({ undo: item });
      timer = later(forget, UNDO_MS);
      options.say("Cancelada");
      return true;
    },
    async undo() {
      const item = get(state).undo;
      if (!item) return false;
      const ok = await run(
        item.id,
        { t: "schedule.undo", id: item.id },
        "Não deu para desfazer.",
      );
      // Another one can be cancelled while this goes.
      if (get(state).undo === item) forget();
      if (ok) options.say("Voltou");
      return ok;
    },
    dispose() {
      active = false;
      if (timer !== undefined) stop(timer);
    },
  };
}
export type ScheduleDesk = ReturnType<typeof createScheduleDesk>;
