// A room app's document that leaves while the host still tells it about its size (run 53114799659): the refusal is
// expected and stays explicit for the document that asks, and any other failure is still reported.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { createRoomAppBridge } from "../web/features/apps/bridge";
import { APP_DOCUMENT_CHANNEL } from "../shared/appDocumentProtocol";

type Payload = { kind: string; token: string; value?: unknown };
const before = {
  window: Reflect.get(globalThis, "window"),
  reportError: Reflect.get(globalThis, "reportError"),
};
let reported: unknown[] = [];
beforeEach(() => {
  reported = [];
  Reflect.set(globalThis, "window", new EventTarget());
  Reflect.set(globalThis, "reportError", (error: unknown) =>
    reported.push(error),
  );
});
afterEach(() => {
  for (const [name, value] of Object.entries(before))
    if (value === undefined) Reflect.deleteProperty(globalThis, name);
    else Reflect.set(globalThis, name, value);
});

/** The bridge over a frame whose document this test plays: it holds the private port and answers by hand. */
async function openApp() {
  const replies: unknown[] = [];
  const contentWindow = {
    postMessage: (value: unknown) => replies.push(value),
  };
  const attributes = new Map([["name", "app-document-test"]]);
  const frame = {
    isConnected: true,
    contentWindow,
    srcdoc: "",
    sandbox: { contains: (flag: string) => flag === "allow-scripts" },
    getAttribute: (name: string) => attributes.get(name) ?? null,
    hasAttribute: (name: string) => attributes.has(name),
  };
  let revoked = 0,
    width = 100;
  const bridge = createRoomAppBridge({
    frame: frame as unknown as HTMLIFrameElement,
    current: () => true,
    context: () => ({ containerDimensions: { width: ++width, height: 100 } }),
    tools: [],
    call: async () => ({ content: [] }),
    message: async () => ({ content: [] }),
    ask: async () => false,
    open: () => {},
    t: (text) => text,
    revoked: () => revoked++,
  });
  await bridge.ready;
  bridge.loadHtml("<p>app</p>");
  const nonce = /[0-9a-f]{64}/.exec(frame.srcdoc)?.[0];
  const say = (data: unknown, ports: MessagePort[] = []) => {
    const event = new Event("message");
    Object.assign(event, {
      data,
      ports,
      origin: "null",
      source: contentWindow,
    });
    Reflect.get(globalThis, "window").dispatchEvent(event);
  };
  const { port1, port2 } = new MessageChannel();
  const arrived: Payload[] = [],
    waiting: (() => void)[] = [];
  port1.onmessage = ({ data }) => {
    arrived.push(data as Payload);
    for (const look of waiting.splice(0)) look();
  };
  /** The next message of this kind on the private port. */
  const next = async (kind: string): Promise<Payload> => {
    for (;;) {
      const at = arrived.findIndex((message) => message.kind === kind);
      if (at >= 0) return arrived.splice(at, 1)[0]!;
      await new Promise<void>((look) => waiting.push(look));
    }
  };
  say({ channel: APP_DOCUMENT_CHANNEL, kind: "claim", nonce }, [
    port2 as unknown as MessagePort,
  ]);
  expect(bridge.active()).toBe(true);
  return {
    bridge,
    replies,
    say,
    next,
    leave: async () => {
      port1.postMessage({ kind: "revoke" });
      while (bridge.active()) await Bun.sleep(1);
    },
    revoked: () => revoked,
    close: () => {
      bridge.dispose();
      port1.close();
    },
  };
}
/** Everything that was already on its way is done. */
const settled = () => Bun.sleep(5);

test("the document leaves while a context update is on its way: refused, and no uncaught error", async () => {
  const app = await openApp();
  app.bridge.update();
  const { value } = await app.next("payload");
  expect(value).toMatchObject({
    method: "ui/notifications/host-context-changed",
  });
  await app.leave();
  await settled();
  expect(app.revoked()).toBe(1);
  expect(reported).toEqual([]);

  // The document that took its place asks: an explicit refusal, as before.
  app.say({ jsonrpc: "2.0", id: 7, method: "tools/call" });
  expect(app.replies).toEqual([
    expect.objectContaining({
      id: 7,
      error: expect.objectContaining({ code: -32000 }),
    }),
  ]);
  app.close();
});

test("a context update that fails while the app is still open is reported", async () => {
  const app = await openApp();
  // The host takes 32 messages at a time. The app does not answer them.
  const held = Array.from({ length: 32 }, () => app.bridge.attest());
  await app.next("challenge");
  app.bridge.update();
  await settled();
  expect(app.bridge.active()).toBe(true);
  expect(reported.map(String)).toEqual([
    "Error: App document authorization expired",
  ]);
  app.close();
  expect(await Promise.all(held)).not.toContain(true);
});
