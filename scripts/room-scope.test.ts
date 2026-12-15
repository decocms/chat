import { expect, spyOn, test } from "bun:test";
import * as surface from "../web/features/chat-viewport/surface";
import { get } from "svelte/store";
import { roomScopeFixture } from "./room-scope-fixtures";
import { settle } from "./home-fixtures";
import { docDecisionsOpen } from "../web/features/documents/decisionsInDoc";

test("reply waits for pending sheet navigation and then uses the intended thread draft", async () => {
  const h = await roomScopeFixture(),
    view = get(h.owner.state)!;
  h.hold();
  view.chat!.actions.reply(1);
  expect(h.app.services.rootRoom.read().thread).toBe("main");
  expect(
    get(
      h.resources.composer.entry({
        account: h.room.me,
        roomId: h.room.id,
        thread: "main",
      }).state,
    ).replyId,
  ).toBeUndefined();
  h.release();
  expect(h.app.services.rootRoom.read().thread).toBe("other");
  expect(
    get(
      h.resources.composer.entry({
        account: h.room.me,
        roomId: h.room.id,
        thread: "other",
      }).state,
    ).replyId,
  ).toBe(1);
  expect(
    get(
      h.resources.composer.entry({
        account: h.room.me,
        roomId: h.room.id,
        thread: "main",
      }).state,
    ).replyId,
  ).toBeUndefined();
  h.dispose();
});

test("deferred pane and reply intents cannot cross room departure", async () => {
  const h = await roomScopeFixture();
  h.hold();
  h.owner.actions.setPane("files");
  expect(get(h.app.services.state).pane).toBe("doc");
  h.owner.dispose();
  h.app.services.actions.home();
  h.release();
  expect(h.app.services.rootRoom.read().room).toBeNull();
  expect(get(h.owner.state)).toBeNull();
  h.dispose();
});

test("passive canonical frames do not start Apps catalog HTTP reads", async () => {
  const h = await roomScopeFixture();
  h.publish();
  h.publish();
  await settle();
  expect(h.requests).toEqual([]);
  h.dispose();
});

test("old room attachment cleanup cannot detach the replacement even when the actor is reused", async () => {
  const h = await roomScopeFixture(),
    service = h.app.services.agents,
    actor = h.app.services.syncAgents()!;
  const releaseOld = service.claimAttachment(),
    releaseNew = service.claimAttachment();
  releaseOld();
  expect(get(actor.state).room?.id).toBe(h.room.id);
  expect(actor.current()).toBe(true);
  releaseNew();
  expect(get(actor.state).room).toBeNull();
  h.dispose();
});

test("notice deadline is scoped and an uncancelled old deadline cannot clear its replacement", async () => {
  const h = await roomScopeFixture();
  h.ignoreTimerCancellation();
  h.serverEvent({ t: "error", error: "First issue" });
  expect(get(h.owner.state)?.notice).toBe("First issue");
  h.app.timer.advance(1000);
  h.serverEvent({ t: "error", error: "Later issue" });
  h.app.timer.advance(6000);
  expect(get(h.owner.state)?.notice).toBe("Later issue");
  h.app.timer.advance(1000);
  expect(get(h.owner.state)?.notice).toBe("");
  h.dispose();
});

test("partial room metadata retains the signed-in user's own canonical mention name", async () => {
  const h = await roomScopeFixture();
  expect(h.room.names).toBeUndefined();
  expect(get(h.owner.state)?.chat?.vb.knownNames?.[h.room.me]).toBe("Me");
  h.dispose();
});

test("document resize pixels do not rebuild Chat or feature props", async () => {
  const h = await roomScopeFixture(),
    before = get(h.owner.state);
  h.resizeDocument(400);
  h.resizeDocument(410);
  h.resizeDocument(420);
  expect(get(h.owner.state)).toBe(before);
  h.dispose();
});

test("idle clocks do not rebuild Chat or feature props", async () => {
  const h = await roomScopeFixture();
  h.app.timer.advance(60_000);
  const before = get(h.owner.state);
  h.app.timer.advance(180_000);
  expect(get(h.owner.state)).toBe(before);
  h.dispose();
});

test("the agent clock rebuilds the view when the status it shows changes, and only then", async () => {
  const h = await roomScopeFixture(),
    actor = h.app.services.syncAgents()!,
    seen = 1_000_000;
  // A session opened by hand that was seen at `seen`: working for 30 minutes, then off.
  actor.state.update((value) => ({
    ...value,
    data: {
      claude_on: false,
      sandboxes: [],
      agents: [
        {
          id: "s_1",
          email: h.room.me,
          who: "Claude",
          repo: null,
          seen_at: seen,
          listening: false,
          all_rooms: false,
          context: null,
        },
      ],
    },
    now: seen + 60_000,
  }));
  const tick = (now: number) => {
    const before = get(h.owner.state);
    actor.state.update((value) => ({ ...value, now }));
    return get(h.owner.state) !== before;
  };
  expect(tick(seen + 10 * 60_000)).toBe(false);
  expect(tick(seen + 31 * 60_000)).toBe(true);
  expect(tick(seen + 32 * 60_000)).toBe(false);
  h.dispose();
});

test("CID-only OAuth return opens a fresh Apps catalog without selecting or invoking any tool", async () => {
  const h = await roomScopeFixture("/b/aaaaaa#app:abcdef123456");
  await settle();
  expect(get(h.app.services.state).pane).toBe("apps");
  expect(get(h.owner.state)?.toolbar.pane).toBe("apps");
  const apps = get(h.owner.state)!.apps.owner;
  expect(get(apps.state).target).toBeNull();
  expect(h.requests.filter((url) => url.includes("/connections"))).toHaveLength(
    1,
  );
  expect(h.requests.every((url) => url.endsWith("/connections"))).toBe(true);
  h.dispose();
});

test("tool app route remains exact, while deferred catalog return cannot mutate a departed scope", async () => {
  const h = await roomScopeFixture("/b/aaaaaa#app:room/report-v2");
  await settle();
  expect(get(get(h.owner.state)!.apps.owner.state).target).toEqual({
    connection: "room",
    tool: "report-v2",
  });
  h.hold();
  h.app.services.actions.navigate("/b/aaaaaa#app:abcdef123456");
  h.owner.dispose();
  h.app.services.actions.home();
  h.release();
  expect(get(h.owner.state)).toBeNull();
  expect(h.app.services.rootRoom.read().room).toBeNull();
  h.dispose();
});

test("legacy document hashes select the real epic and never open a deleted epic as the main document", async () => {
  const h = await roomScopeFixture("/b/aaaaaa#doc:other");
  expect(h.app.services.rootRoom.read().thread).toBe("other");
  expect(get(get(h.owner.state)!.document.owner.state).target?.epicId).toBe(
    "other",
  );
  expect(new URL(h.app.href()).searchParams.get("t")).toBe("other");
  h.owner.actions.setPane("files");
  h.app.services.actions.navigate("/b/aaaaaa#doc:deleted");
  expect(h.app.services.rootRoom.read().thread).toBe("main");
  expect(get(h.app.services.state).pane).toBe("files");
  expect(get(h.owner.state)?.notice).toBeTruthy();
  expect(
    h.app.roomCommands.some(
      (command) => command.t === "doc.get" && command.epic === "deleted",
    ),
  ).toBe(false);
  h.dispose();
});

test("Put in doc uses the actual scoped DocumentSession and old thread callbacks cannot write another document", async () => {
  const h = await roomScopeFixture();
  h.room.doc = "Room introduction";
  h.publish();
  const rendered = get(h.owner.state)!;
  rendered.apps.putInDocument?.({ connection: "room", tool: "demo" });
  const view = get(rendered.document.owner.state);
  expect(view.text).toBe("Room introduction\n\n[[app:room/demo|m]]\n");
  expect(view.fallbackPending).toBe(true);
  expect(view.target?.epicId).toBeNull();
  h.owner.actions.setThread("other");
  const next = get(h.owner.state)!;
  const before = get(next.document.owner.state).text;
  rendered.apps.putInDocument?.({ connection: "room", tool: "stale" });
  expect(get(next.document.owner.state).text).toBe(before);
  h.dispose();
});

test("actual composer submit carries the currently viewed canonical version, including historical selection", async () => {
  for (const historical of [false, true]) {
    const h = await roomScopeFixture();
    try {
      const old = {
        id: "aa",
        name: "page.html",
        type: "text/html",
        size: 4,
        ts: 1,
        author: h.room.me,
      };
      const latest = { ...old, id: "bb", ts: 2 };
      h.room.files = [old];
      h.publish();
      h.owner.actions.openSideFile(old);
      const rendered = get(h.owner.state)!.composer!;
      h.room.files = [latest, old];
      h.publish();
      if (historical) {
        const side = get(h.owner.state)!.sideFile.owner;
        side.select(side.target()!, "aa");
      }
      // The earlier rendered request port reads the current target, not its old projection.
      await rendered.request({ t: "msg", thread: "main", text: "this page" });
      const sent = h.app.roomCommands
        .filter((command) => command.t === "msg")
        .at(-1)!;
      expect(sent.t === "msg" && sent.viewing).toBe(historical ? "aa" : "bb");
      const entry = h.resources.composer.entry({
        account: h.room.me,
        roomId: h.room.id,
        thread: "main",
      });
      entry.edit("actual submit with viewing");
      await entry.submit();
      const submitted = h.app.roomCommands
        .filter((command) => command.t === "msg")
        .at(-1)!;
      expect(submitted.t === "msg" && submitted.viewing).toBe(
        historical ? "aa" : "bb",
      );
    } finally {
      h.dispose();
    }
  }
});
test("closing the side file clears viewing and stale or mismatched composer thread ports cannot dispatch", async () => {
  const h = await roomScopeFixture();
  try {
    const file = {
      id: "aa",
      name: "page.html",
      type: "text/html",
      size: 4,
      ts: 1,
      author: h.room.me,
    };
    h.room.files = [file];
    h.publish();
    h.owner.actions.openSideFile(file);
    const rendered = get(h.owner.state)!.composer!;
    get(h.owner.state)!.sideFile.close();
    await rendered.request({
      t: "msg",
      thread: "main",
      text: "closed context",
      viewing: "stale",
    });
    const sent = h.app.roomCommands
      .filter((command) => command.t === "msg")
      .at(-1)!;
    expect(sent.t === "msg" && sent.viewing).toBeUndefined();
    const before = h.app.roomCommands.filter(
      (command) => command.t === "msg",
    ).length;
    expect(
      (
        await rendered.request({
          t: "msg",
          thread: "other",
          text: "wrong thread",
        })
      ).ok,
    ).toBe(false);
    h.owner.actions.setThread("other");
    expect(
      (await rendered.request({ t: "msg", thread: "main", text: "stale main" }))
        .ok,
    ).toBe(false);
    h.owner.dispose();
    expect(
      (await rendered.request({ t: "msg", thread: "main", text: "departed" }))
        .ok,
    ).toBe(false);
    expect(
      h.app.roomCommands.filter((command) => command.t === "msg"),
    ).toHaveLength(before);
  } finally {
    h.dispose();
  }
});

test("while the doc hides the chat, the composer writes to the doc's own thread (Gui #11950)", async () => {
  const h = await roomScopeFixture();
  try {
    const composer = () => get(h.owner.state)!.composer!;
    const doc = get(h.owner.state)!.document.owner;
    h.owner.actions.setThread("other");
    doc.chooseRoom(true);
    // Beside the chat (a computer), the composer is the chat's, whatever the doc.
    h.layout.update((view) => ({ ...view, documentVisible: true }));
    expect(composer().thread).toBe("other");
    // A phone's doc covers the chat: the room's doc is the main thread's, the thread's doc is the thread's.
    h.layout.update((view) => ({ ...view, mobile: true, sheet: "doc" }));
    expect(composer().thread).toBe("main");
    const sent = await composer().request({
      t: "msg",
      thread: "main",
      text: "from the room doc",
    });
    expect(sent.ok).toBe(true);
    const command = h.app.roomCommands
      .filter((item) => item.t === "msg")
      .at(-1)!;
    expect(command.t === "msg" && command.from_doc).toBe(true);
    doc.chooseRoom(false);
    expect(composer().thread).toBe("other");
    expect(composer().hidden).toBe(false);
    // The doc's editor has the phone's keyboard; the composer comes back after it.
    doc.mode("edit");
    expect(composer().hidden).toBe(true);
    doc.mode("preview");
    expect(composer().hidden).toBe(false);
    // Closed: the chat's composer, and its messages are not from the doc.
    h.layout.update((view) => ({ ...view, sheet: null }));
    await composer().request({ t: "msg", thread: "other", text: "chat" });
    const last = h.app.roomCommands.filter((item) => item.t === "msg").at(-1)!;
    expect(last.t === "msg" && last.from_doc).toBeUndefined();
  } finally {
    h.dispose();
  }
});

test("openApp events select Apps behind navigation guards and remote events require a reader grant", async () => {
  const h = await roomScopeFixture();
  h.publish({ ...h.room, doc: "[[app:abcdef123456/screen]]\n" });
  h.hold();
  h.serverEvent({ t: "openApp", ref: "abcdef123456/screen" });
  expect(get(h.app.services.state).pane).toBe("doc");
  h.release();
  expect(get(h.app.services.state).pane).toBe("apps");
  const owner = get(h.owner.state)!.apps.owner;
  expect(get(owner.state).target).toEqual({
    connection: "abcdef123456",
    tool: "screen",
  });
  expect(get(owner.state).requireOpeningConsent).toBe(true);
  h.serverEvent({ t: "openApp", ref: "room/demo" });
  expect(get(owner.state).target).toEqual({ connection: "room", tool: "demo" });
  expect(get(owner.state).requireOpeningConsent).toBe(false);
  const revision = get(owner.state).frameRevision;
  for (const ref of ["abcdef123456", "evil/screen", "room/demo/extra"])
    h.serverEvent({ t: "openApp", ref });
  expect(get(owner.state).frameRevision).toBe(revision);
  h.hold();
  h.serverEvent({ t: "openApp", ref: "abcdef123456/stale" });
  h.owner.dispose();
  h.app.services.actions.home();
  h.release();
  expect(get(h.owner.state)).toBeNull();
  h.dispose();
});

test("openDoc selects the exact epic doc, or the room doc beside the current conversation, after pending navigation", async () => {
  const h = await roomScopeFixture();
  h.owner.actions.setPane("files");
  h.hold();
  h.serverEvent({ t: "openDoc", epic: "other" });
  expect(h.app.services.rootRoom.read().thread).toBe("main");
  expect(get(h.app.services.state).pane).toBe("files");
  h.release();
  expect(h.app.services.rootRoom.read().thread).toBe("other");
  expect(get(h.app.services.state).pane).toBe("doc");
  const doc = get(h.owner.state)!.document.owner;
  expect(doc.target()?.epicId).toBe("other");
  h.serverEvent({ t: "openDoc", epic: "" });
  expect(h.app.services.rootRoom.read().thread).toBe("other");
  expect(doc.target()?.epicId).toBeNull();
  h.serverEvent({ t: "openDoc", epic: "missing" });
  expect(doc.target()?.epicId).toBeNull();
  expect(h.app.services.rootRoom.read().thread).toBe("other");
  h.dispose();
});

test("queued openDoc rechecks removed targets and cannot cross account/room departure", async () => {
  const h = await roomScopeFixture();
  h.hold();
  h.serverEvent({ t: "openDoc", epic: "other" });
  h.publish({ ...h.room, epics: [] });
  h.release();
  expect(h.app.services.rootRoom.read().thread).toBe("main");
  expect(get(h.owner.state)!.document.owner.target()?.epicId).toBeNull();
  h.hold();
  h.serverEvent({ t: "openDoc", epic: "" });
  h.app.services.actions.home();
  h.release();
  expect(get(h.owner.state)).toBeNull();
  expect(h.app.services.rootRoom.read().room).toBeNull();
  h.dispose();
});

test("uploaded Apps already legally embedded in the current doc stay there, with deferred source revalidation", async () => {
  const h = await roomScopeFixture();
  h.publish({ ...h.room, doc: "[[app:room/demo|m]]\n" });
  h.owner.actions.setPane("files");
  const apps = get(h.owner.state)!.apps.owner;
  h.serverEvent({ t: "openApp", ref: "room/demo" });
  expect(get(h.app.services.state).pane).toBe("doc");
  expect(get(apps.state).target).toBeNull();
  h.hold();
  h.serverEvent({ t: "openApp", ref: "room/demo" });
  h.publish({ ...h.room, doc: "Marker removed while navigation was pending" });
  h.release();
  expect(get(h.app.services.state).pane).toBe("apps");
  expect(get(apps.state).target).toEqual({ connection: "room", tool: "demo" });
  h.dispose();
});

test("a new thread opens before its create is answered; a refused create brings the tab back to its message", async () => {
  const h = await roomScopeFixture(),
    view = get(h.owner.state)!;
  let refuse!: () => void;
  h.app.answerRoom(
    () =>
      new Promise((resolve) => {
        refuse = () => resolve({ ok: false, error: "unknown message" });
      }),
  );
  const created = view.chat!.actions.request({
    t: "epic",
    title: "New",
    from: 1,
    id: "abcdef12",
  });
  view.chat!.actions.openThread!("abcdef12");
  expect(h.app.services.rootRoom.read().thread).toBe("abcdef12");
  refuse();
  await created;
  await settle();
  expect(
    h.app.services.rootRoom.read().room?.epics.map((epic) => epic.id),
  ).toEqual(["other"]);
  expect(h.app.services.rootRoom.read().thread).toBe("other");
  expect(get(h.owner.state)?.notice).toBe("Couldn't create the thread.");
  h.dispose();
});

test("a canonical send echo settles its outbox after switching threads", async () => {
  const h = await roomScopeFixture();
  try {
    const entry = h.resources.composer.entry({
      account: h.room.me,
      roomId: h.room.id,
      thread: "main",
    });
    const detach = entry.attachFocus(() => {});
    entry.edit("One message");
    await entry.submit();
    const [item] = get(entry.outbox);
    expect(item?.status).toBe("sending");
    detach();
    h.owner.actions.setThread("other");
    expect(h.app.services.rootRoom.read().thread).toBe("other");
    expect(h.app.services.rootRoom.read().phase).toBe("live");
    const message = {
      id: 2,
      thread: "main",
      author: h.room.me,
      ts: 2,
      text: item.text,
      client_id: item.clientId,
    };
    h.serverEvent({ t: "msg", m: message });
    expect(get(entry.outbox)).toEqual([]);
    expect(
      h.app.roomCommands.filter((command) => command.t === "msg"),
    ).toHaveLength(1);
  } finally {
    h.dispose();
  }
});

test("a #doc link shows the thread's own doc, even over Decisões or the room's doc", async () => {
  const h = await roomScopeFixture();
  try {
    h.owner.actions.setThread("other");
    const view = get(h.owner.state)!,
      doc = view.document.owner;
    for (const leftOn of ["decisions", "room doc"]) {
      if (leftOn === "decisions") docDecisionsOpen.set(true);
      else doc.chooseRoom(true);
      // a message's or a card's `[doc do épico](#doc:other)`
      view.document.props.actions.navigateRich!({
        kind: "document",
        id: "other",
      });
      expect(get(docDecisionsOpen)).toBe(false);
      expect(get(doc.state).roomDocument).toBe(false);
      expect(get(h.app.services.state).pane).toBe("doc");
    }
    // a bare `#doc` (a card's LinkButton) is the room's doc, also over Decisões and from the thread's doc
    docDecisionsOpen.set(true);
    view.document.props.actions.navigateRich!({ kind: "document" });
    expect(get(docDecisionsOpen)).toBe(false);
    expect(get(doc.state).roomDocument).toBe(true);
  } finally {
    h.dispose();
  }
});

test("a full history window slides once and keeps the viewport's anchor projection", async () => {
  const h = await roomScopeFixture();
  const messages = (start: number, n: number) =>
    Array.from({ length: n }, (_, i) => ({
      ...h.room.messages[0]!,
      thread: "main",
      id: start + i,
    }));
  const metrics = { top: 0, client: 400, height: 5500 };
  let offset = 40;
  const create = spyOn(surface, "createChatSurface").mockReturnValue({
    connected: () => true,
    metrics: () => metrics,
    top: (value) => {
      metrics.top = value;
    },
    anchor: () => ({ id: 82, offset }),
    offset: (id) => (id === 82 ? offset : undefined),
    message: () => null,
    listen: () => () => {},
  });
  try {
    h.publish({ ...h.room, messages: messages(282, 20) });
    for (const start of [182, 82])
      h.serverEvent({
        t: "older",
        thread: "main",
        messages: messages(start, 100),
        more: true,
      });
    h.owner.attachChat({ isConnected: true } as HTMLElement);
    const starts: number[] = [];
    const stop = h.owner.state.subscribe((value) => {
      const rows = value?.chat?.list;
      if (rows?.length === 300) starts.push(rows[0]!.id);
    });
    h.serverEvent({
      t: "older",
      thread: "main",
      messages: messages(1, 81),
      more: false,
    });
    stop();
    // The page adds 1000 px above the reader and removes 116 px from the other end.
    offset += 1000;
    metrics.height += 884;
    h.owner.chatRendered(get(h.owner.state)!.chatRevision);
    expect(metrics.top).toBe(1000);
    expect(starts).toEqual([1]);
  } finally {
    create.mockRestore();
    h.dispose();
  }
});
