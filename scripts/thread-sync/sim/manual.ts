// A browser driven by hand: the test decides when each notice, answer and transaction lands.
import { createCore, DEFAULTS } from "../core/core";
import type {
  Answer,
  Call,
  Config,
  Effect,
  Input,
  Key,
  Lane,
  Notice,
  PeerNote,
  TxOp,
  View,
} from "../core/types";
import { createDb, type Db } from "./db";
import type { Msg, Server } from "./server";

export const testConfig = (over: Partial<Config<Msg>> = {}): Config<Msg> => ({
  ...DEFAULTS,
  window: 3,
  keep: 100,
  size: (messages) => messages.reduce((n, m) => n + m.text.length + 40, 0),
  snippet: (m) => m.text,
  ...over,
});
type Request = {
  id: number;
  lane: Lane;
  call: Call;
  aborted: boolean;
  answer?: Answer<Msg>;
};
export function createTab(server: Server, db: Db<Msg>, config = testConfig()) {
  const core = createCore<Msg>(config);
  const requests: Request[] = [];
  const txs: { id: number; op: TxOp<Msg> }[] = [];
  const timers: { id: number; at: number }[] = [];
  const notes: PeerNote[] = [];
  const views: View<Msg>[] = [];
  let now = 0,
    person = "";
  function send(input: Input<Msg>) {
    if (input.t === "login") person = input.account;
    const effects = core.handle(input, now);
    for (const e of effects) take(e);
    return effects;
  }
  function take(e: Effect<Msg>) {
    if (e.t === "http")
      requests.push({ id: e.id, lane: e.lane, call: e.call, aborted: false });
    else if (e.t === "abort")
      requests.find((r) => r.id === e.id)!.aborted = true;
    else if (e.t === "tx") txs.push({ id: e.id, op: e.op });
    else if (e.t === "timer") timers.push({ id: e.id, at: now + e.ms });
    else if (e.t === "peer") notes.push(e.note);
    else views.push(e.view);
  }
  const waiting = new Set<number>();
  const tab = {
    core,
    send,
    requests,
    txs,
    notes,
    views,
    view: () => core.view(),
    open: (key: Key) => send({ t: "open", key }),
    notice: (notice: Notice) => send({ t: "notice", notice }),
    /** The requests with no answer yet, newest last. */
    inFlight: (lane?: Lane): Request[] =>
      requests.filter(
        (r) => !r.aborted && !waiting.has(r.id) && (!lane || r.lane === lane),
      ),
    windows: (key: Key): Request[] =>
      requests.filter((r) => r.call.t === "window" && r.call.key === key),
    /** The server reads now. The answer lands with `land`. */
    serve(r: Request): Answer<Msg> {
      r.answer ??= server.answer(person, r.call);
      return r.answer;
    },
    land(r: Request, answer: Answer<Msg> = tab.serve(r)): Effect<Msg>[] {
      waiting.add(r.id);
      return send({ t: "answer", id: r.id, lane: r.lane, answer, bytes: 1000 });
    },
    /** The next transaction, or all of them. */
    commit(how: "ok" | "abort" = "ok"): Effect<Msg>[] {
      const next = txs.shift()!;
      return send({
        t: "tx",
        id: next.id,
        result: how === "ok" ? db.run(next.op) : null,
      });
    },
    commitAll() {
      while (txs.length) tab.commit();
    },
    /** Time passes: the timers that are due fire. */
    wait(ms: number) {
      now += ms;
      for (const timer of timers.splice(0).sort((a, b) => a.at - b.at))
        if (timer.at <= now) send({ t: "timer", id: timer.id });
        else timers.push(timer);
    },
    /** Everything lands, in order, until nothing waits. */
    settle(): void {
      for (let i = 0; i < 10_000; i++) {
        if (txs.length) tab.commit();
        else if (tab.inFlight().length) tab.land(tab.inFlight()[0]!);
        else if (timers.length) tab.wait(60_000);
        else return;
      }
      throw new Error("it never settles");
    },
  };
  return tab;
}
export type Tab = ReturnType<typeof createTab>;
export const newDb = (config = testConfig()) => createDb<Msg>(config);
