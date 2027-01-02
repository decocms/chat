// Effects that follow a value, not the object that holds it: the room is a new object at each of its events, and the
// account each time it is read. With the same value in it, a search or a field that you type in must not start again.
//   bun test scripts/effect-values.test.ts
import { afterEach, beforeEach, expect, test } from "bun:test";
import { component, endDrawing } from "./component-script";

/** Each test builds a component first: seconds on a busy machine, and a test that is stopped runs on into the next. */
const BUILDS = 60_000;
/** Longer than the 300 ms that a search waits for the next letter. */
const searched = () => Bun.sleep(340);
const t = (text: string) => text;
const real = { fetch: globalThis.fetch, now: Date.now };
let asked: string[];
beforeEach(() => {
  asked = [];
});
afterEach(() => {
  globalThis.fetch = real.fetch;
  Date.now = real.now;
  endDrawing();
});

test(
  "the search of a room does not start again at an event of the room",
  async () => {
    const draw = await component(
      "features/chat/RoomSearch.svelte",
      `export { roomSearch } from "./features/chat/roomSearch";`,
    );
    const props = (roomId: string) => ({
      roomId,
      me: "ana@example.test",
      messages: [],
      epicTitle: () => null,
      vb: { t },
      onjump() {},
      async search({ text }: { text: string }) {
        asked.push(`${roomId}:${text}`);
        return { messages: [], more: false };
      },
    });
    const pane = draw(props("one"));
    const words = pane.app.roomSearch as { set(value: object): void };
    words.set({ room: "one", text: "plano", person: "" });
    pane.set(props("one"));
    await searched();
    pane.set(props("one"));
    await searched();
    expect(asked).toEqual(["one:plano"]);
    words.set({ room: "one", text: "planos", person: "" });
    pane.set(props("one"));
    await searched();
    expect(asked).toEqual(["one:plano", "one:planos"]);
    pane.stop();
  },
  BUILDS,
);

test(
  "the search of the sidebar does not start again at an event of the room",
  async () => {
    const draw = await component(
      "features/room-sidebar/InboxSearchResults.svelte",
    );
    const value = { text: "plano", person: "" };
    const props = (id: string) => ({
      value,
      room: { id, me: "ana@example.test", messages: [], epics: [], book: {} },
      vb: { t },
      onjump() {},
      async search({ text }: { text: string }) {
        asked.push(`${id}:${text}`);
        return { messages: [], more: false };
      },
    });
    const list = draw(props("one"));
    await searched();
    list.set(props("one"));
    await searched();
    expect(asked).toEqual(["one:plano"]);
    list.set(props("two"));
    await searched();
    expect(asked).toEqual(["one:plano", "two:plano"]);
    list.stop();
  },
  BUILDS,
);

test(
  "the @ that you type stays when the account is read again",
  async () => {
    let minutes = 0;
    Date.now = () => real.now() + minutes * 60_000;
    globalThis.fetch = (async (url: RequestInfo | URL) => {
      asked.push(new URL(String(url), "https://room.test").pathname);
      return new Response(null, { status: 404 });
    }) as typeof fetch;
    const draw = await component(
      "features/profile/ProfileSettings.svelte",
      "",
      "features/profile/ProfileFields.svelte",
    );
    const fields = draw({ email: "ana@example.test", lang: "pt" });
    // The profile is asked for once more after a minute: that request is the one that writes over the field.
    minutes = 2;
    fields.set({ email: "ana@example.test", lang: "pt" });
    expect(asked).toEqual(["/auth/profile/ana@example.test"]);
    fields.set({ email: "bia@example.test", lang: "pt" });
    expect(asked).toHaveLength(2);
    fields.stop();
  },
  BUILDS,
);
