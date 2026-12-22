// The new core over the same simulated network and storage costs.
import { createCore, DEFAULTS } from "../core/core";
import type { Config, Effect, Input, ListRow } from "../core/types";
import { createDb } from "../sim/db";
import type { Msg } from "../sim/server";
import { ME, ROW_BYTES, sizeOf } from "./data";
import { storeMs, type Flow } from "./net";
import type { Model, World } from "./run";

export type CandidateConfig = Partial<Config<Msg>>;
export const configOf = (over: CandidateConfig = {}): Config<Msg> => ({
  ...DEFAULTS,
  storageBytes: 5_000_000,
  trafficBytes: 5_000_000,
  size: sizeOf,
  snippet: (m) => m.text.slice(0, 120),
  ...over,
});
export type CandidateStore = ReturnType<typeof createDb<Msg>>;
export const emptyCandidate = () => createDb<Msg>(configOf());

export function createCandidate(
  world: World,
  db: CandidateStore,
  over: CandidateConfig,
): Model {
  const { clock, net, server, log } = world;
  const core = createCore<Msg>(configOf(over));
  const flows = new Map<number, Flow>();
  let storeFree = 0;
  function give(input: Input<Msg>) {
    const t = performance.now();
    const effects = core.handle(input, clock.now());
    log.coreMs.push(performance.now() - t);
    for (const effect of effects) run(effect);
  }
  function run(effect: Effect<Msg>) {
    if (effect.t === "http") {
      const { id, lane, call } = effect;
      const key = call.t === "list" ? null : call.key;
      if (key && lane === "demand") world.asked(key);
      if (key && lane === "background") log.backgroundAsked(key);
      flows.set(
        id,
        net.request(
          // The same name as today's request for the same thread: the same luck.
          key ? `room ${key}` : `list ${call.t === "list" ? call.before : ""}`,
          () => {
            const before = server.cost.rowsRead;
            const answer = server.answer(ME, call);
            log.rows += server.cost.rowsRead - before;
            const bytes =
              answer.t === "list"
                ? 200 +
                  answer.rows.length * ROW_BYTES +
                  answer.rooms.length * 20
                : answer.t === "window"
                  ? 200 +
                    sizeOf(
                      answer.kind === "whole"
                        ? answer.messages
                        : answer.changed,
                    ) +
                    (answer.kind === "whole" && answer.older
                      ? sizeOf(answer.older.changed)
                      : 0)
                  : answer.t === "page"
                    ? 200 + sizeOf(answer.messages)
                    : 100;
            return { bytes, answer };
          },
          (answer, flow) => {
            flows.delete(id);
            world.landed(key, flow, answer !== null, lane === "background");
            if (key) log.window(key, flow.moved, lane === "background");
            else log.list(flow.moved);
            give({
              t: "answer",
              id,
              lane,
              answer: answer ?? { t: "fail", reason: "network" },
              bytes: flow.moved,
            });
          },
        ),
      );
    } else if (effect.t === "abort") {
      const flow = flows.get(effect.id);
      if (!flow) return;
      flows.delete(effect.id);
      flow.abort();
      const key = flow.what.startsWith("room ") ? flow.what.slice(5) : null;
      if (key) log.window(key, flow.moved, true);
      log.aborted++;
      log.spill += flow.moved;
    } else if (effect.t === "tx") {
      const { op } = effect;
      const bytes =
        op.op === "read"
          ? (db.windows.get(op.key)?.bytes ?? 0)
          : op.op === "window"
            ? sizeOf(
                op.answer.kind === "whole"
                  ? op.answer.messages
                  : op.answer.changed,
              )
            : op.op === "list"
              ? op.rows.length * ROW_BYTES
              : op.op === "boot" || op.op === "load"
                ? db.rows.size * ROW_BYTES
                : 0;
      // One tab's transactions run in order.
      storeFree = Math.max(storeFree, clock.now()) + storeMs(bytes);
      clock.after(storeFree - clock.now(), () =>
        give({ t: "tx", id: effect.id, result: db.run(op) }),
      );
    } else if (effect.t === "timer")
      clock.after(effect.ms, () => give({ t: "timer", id: effect.id }));
    else if (effect.t === "view") {
      const { view } = effect;
      if (view.key && view.status === "ready")
        world.drawn(view.key, view.messages, !view.more);
    }
  }
  return {
    start() {
      give({ t: "leader", on: true });
      give({ t: "login", account: ME });
    },
    open: (key) => give({ t: "open", key }),
    noticeBytes: ROW_BYTES,
    notice(_id, _key, rows: readonly ListRow[]) {
      for (const row of rows) give({ t: "notice", notice: { t: "row", row } });
    },
    storedBytes: () => db.access().bytes,
    coming: (key) =>
      [...core.inspect().requests.values()].some(
        (r) =>
          r.lane === "background" && r.call.t !== "list" && r.call.key === key,
      ),
  };
}
