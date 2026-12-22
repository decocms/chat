// "novo": the core, with a real IndexedDB, the local process and the other tabs.
import type { Message } from "../../../shared/room";
import { createCore, DEFAULTS } from "../core/core";
import type { Answer, Config, Effect, Input, PeerNote } from "../core/types";
import { sizeOf, WINDOW, type Ask, type Client, type Draw } from "./mode";
import { dbName, openSaved } from "./store";

export async function createNovo(options: {
  ask: Ask;
  draw: Draw;
  replica: string;
  sameWindow: "join" | "own";
  confirmMs: number;
}): Promise<Client> {
  const config: Config<Message> = {
    ...DEFAULTS,
    window: WINDOW,
    sameWindow: options.sameWindow,
    confirmMs: options.confirmMs,
    size: sizeOf,
    snippet: (m) => m.text.slice(0, 120),
  };
  const name = dbName("novo", options.replica);
  const store = await openSaved<Message>(name, config);
  const core = createCore<Message>(config);
  const flying = new Map<number, AbortController>();
  let writes: Promise<unknown> = Promise.resolve(),
    writing = 0,
    polling = false,
    closed = false,
    failed = false;
  const channel =
    typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(name);
  if (channel)
    channel.onmessage = (e: MessageEvent<PeerNote>) =>
      give({ t: "peer", note: e.data });

  function give(input: Input<Message>) {
    if (closed) return;
    for (const effect of core.handle(input, performance.now())) run(effect);
  }
  function run(effect: Effect<Message>) {
    if (effect.t === "http") {
      const { id, lane, call } = effect;
      const stop = new AbortController();
      flying.set(id, stop);
      void options
        .ask("/novo", call, stop.signal)
        .then((a) => a as Answer<Message>)
        .catch((): Answer<Message> => ({ t: "fail", reason: "network" }))
        .then((answer) => {
          flying.delete(id);
          failed = answer.t === "fail";
          give({
            t: "answer",
            id,
            lane,
            answer,
            bytes: JSON.stringify(answer).length,
          });
        });
    } else if (effect.t === "abort") flying.get(effect.id)?.abort();
    else if (effect.t === "tx") {
      const { id, op } = effect;
      writing++;
      writes = writes
        .then(() => store.run(op))
        .then((result) => {
          writing--;
          give({ t: "tx", id, result });
        });
    } else if (effect.t === "timer")
      setTimeout(() => give({ t: "timer", id: effect.id }), effect.ms);
    else if (effect.t === "peer") channel?.postMessage(effect.note);
    else options.draw(effect.view);
  }
  // One tab reads ahead for all of them. The lock goes when the tab closes.
  let release = () => {};
  if (navigator.locks)
    void navigator.locks.request(`${name}-leader`, () => {
      give({ t: "leader", on: true });
      return new Promise<void>((resolve) => (release = resolve));
    });
  else give({ t: "leader", on: true });
  give({ t: "login", account: options.replica });
  return {
    open: (key) => give({ t: "open", key }),
    older: () => give({ t: "older" }),
    resume: () => give({ t: "resume" }),
    poll() {
      const { access } = core.inspect();
      if (polling || !access) return;
      polling = true;
      // Rows that changed, as the socket would send them. A room that is not in the answer was lost.
      void options
        .ask("/novo", {
          t: "list",
          after: access.cursor,
          before: null,
          whole: [],
          limit: 200,
        })
        .then((a) => {
          const answer = a as Answer<Message>;
          // The core asks by itself, and hides what it has to.
          if (answer.t === "fail" && answer.reason === "credential")
            return give({ t: "resume" });
          if (answer.t !== "list") return;
          for (const row of answer.rows)
            give({ t: "notice", notice: { t: "row", row } });
          for (const room of Object.keys(access.rooms))
            if (!answer.rooms.includes(room))
              give({
                t: "notice",
                notice: { t: "access", room, allowed: false },
              });
        })
        .catch(() => {})
        .finally(() => (polling = false));
    },
    idle: () => !flying.size && !writing && !polling,
    ready: () => {
      const { access, requests } = core.inspect();
      return (
        !!access &&
        ((Object.keys(access.rooms).length > 0 &&
          Object.keys(access.rooms).every(core.confirmed)) ||
          (failed && !requests.size))
      );
    },
    close() {
      closed = true;
      for (const stop of flying.values()) stop.abort();
      release();
      channel?.close();
      store.close();
    },
  };
}
