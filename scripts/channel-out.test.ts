// Channel bots, the way out (src/channelOut.ts): a real Book over in-memory SQLite stores the line, and the real
// delivery runs with `fetch` replaced by a recorder (DNS over HTTPS answers and the bot's endpoint both go through it).
import { afterAll, afterEach, expect, test } from "bun:test";
import {
  channelBotEmail,
  fixture,
  install,
  other,
  person,
  room,
} from "./channel-bot-fixture";
const { deliver, isPrivateIp, signEvent, verifyEvent } =
  await import("../src/channelOut");
const { link } = await import("../shared/inline/mention");

type Call = { url: string; init: RequestInit };
const real = globalThis.fetch;
let calls: Call[] = [];
let dns: Record<string, string[]> = {};
let endpoint: (c: Call) => Response | Promise<Response> = () =>
  new Response("ok", { status: 200 });
globalThis.fetch = (async (
  input: RequestInfo | URL,
  init: RequestInit = {},
) => {
  const url = String(input);
  if (url.startsWith("https://cloudflare-dns.com/dns-query")) {
    const q = new URL(url);
    const host = q.searchParams.get("name")!;
    const type = q.searchParams.get("type");
    const ips = (dns[host] ?? ["93.184.216.34"]).filter(
      (ip) => (type === "A") === !ip.includes(":"),
    );
    return Response.json({
      Answer: ips.map((data) => ({ type: type === "A" ? 1 : 28, data })),
    });
  }
  const call = { url, init };
  calls.push(call);
  return endpoint(call);
}) as typeof fetch;
afterEach(() => {
  calls = [];
  dns = {};
  endpoint = () => new Response("ok", { status: 200 });
});
const settle = () => new Promise((r) => setTimeout(r, 60));
const URL_A = "https://hooks.example.com/deco";
const header = (c: Call, k: string) => new Headers(c.init.headers).get(k);

/** A room with one bot "slack" (and its secrets) and one of the person's agents with a machine. */
const ready = async (name = "Slack") => {
  const f = fixture();
  const b = await install(f, name, URL_A);
  f.d1
    .query(
      `INSERT INTO agents (id, email, client, kind, machine_id) VALUES ('a_claude', ?, 'claude', 'claude', 'mac1')`,
    )
    .run(person);
  f.d1
    .query(
      `INSERT INTO room_agents (id, email, book_id, agent_id, name, kind, on_) VALUES ('ra1', ?, ?, 'a_claude', 'claude', 'claude', 1)`,
    )
    .run(person, room);
  const say = async (
    text: string,
    extra: Record<string, unknown> = {},
    author = person,
  ) => {
    const m = f.book.addMessage("main", author, text, extra);
    await settle();
    return m;
  };
  const agentSays = async (
    text: string,
    agentId = "a_claude",
    kind = "claude",
  ) => {
    const r = await f.book.agentPost(
      room,
      person,
      text,
      "main",
      [],
      "",
      false,
      false,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      "claude",
      kind,
      false,
      false,
      agentId,
    );
    await settle();
    return r;
  };
  return { f, b, say, agentSays };
};

test("a mention by name sends one signed event; the signature, timestamp and delivery id are the ones the docs say, and nothing secret or personal is in it", async () => {
  const { b, say } = await ready();
  const m = await say("@slack olha o deploy");
  expect(calls).toHaveLength(1);
  const c = calls[0]!;
  expect(c.url).toBe(URL_A);
  expect(c.init.method).toBe("POST");
  expect(c.init.redirect).toBe("manual");
  expect(c.init.signal).toBeInstanceOf(AbortSignal);
  const body = String(c.init.body);
  const event = JSON.parse(body);
  expect(event).toEqual({
    event_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    type: "message",
    room,
    thread: "main",
    agent_id: b.agent_id,
    message: {
      id: m.id,
      text: "@slack olha o deploy",
      ts: expect.any(Number),
      reply_to: null,
      from: { kind: "person", name: "Maria" },
    },
  });
  expect(header(c, "x-deco-delivery-id")).toBe(event.event_id);
  const ts = header(c, "x-deco-timestamp")!;
  expect(ts).toMatch(/^\d{10}$/);
  expect(Math.abs(Date.now() / 1000 - Number(ts))).toBeLessThan(10);
  const sig = header(c, "x-deco-signature")!;
  expect(sig).toMatch(/^v1=[0-9a-f]{64}$/);
  expect(await verifyEvent(b.signing_secret!, ts, body, sig)).toBe(true);
  // No email, no token, no signing secret anywhere in what leaves.
  const all = body + JSON.stringify([...new Headers(c.init.headers)]);
  for (const secret of [person, b.token!, b.signing_secret!, "@example.test"])
    expect(all).not.toContain(secret);
});

test("a wrong secret, a changed body, an old or future timestamp (replay) and another scheme all fail verification", async () => {
  const body = '{"event_id":"e1"}';
  const now = 1_800_000_000_000;
  const ts = String(now / 1000);
  const sig = await signEvent("secret", ts, body);
  expect(await verifyEvent("secret", ts, body, sig, now)).toBe(true);
  expect(await verifyEvent("other-secret", ts, body, sig, now)).toBe(false);
  expect(await verifyEvent("secret", ts, body + " ", sig, now)).toBe(false);
  expect(
    await verifyEvent("secret", ts, body, sig.replace("v1=", "v2="), now),
  ).toBe(false);
  expect(
    await verifyEvent(
      "secret",
      ts,
      body,
      sig.slice(0, -1) + (sig.endsWith("0") ? "1" : "0"),
      now,
    ),
  ).toBe(false);
  expect(await verifyEvent("secret", ts, body, "", now)).toBe(false);
  // The same valid signature, replayed later or sent with a moved clock: outside the 5 minute window.
  expect(await verifyEvent("secret", ts, body, sig, now + 6 * 60_000)).toBe(
    false,
  );
  expect(await verifyEvent("secret", ts, body, sig, now - 6 * 60_000)).toBe(
    false,
  );
  expect(await verifyEvent("secret", ts, body, sig, now + 4 * 60_000)).toBe(
    true,
  );
  // Changing the timestamp changes the signature: an attacker cannot refresh an old capture.
  expect(
    await verifyEvent(
      "secret",
      String(now / 1000 + 600),
      body,
      sig,
      now + 600_000,
    ),
  ).toBe(false);
  expect(await verifyEvent("secret", "abc", body, sig, now)).toBe(false);
});

test("a mention link, and a reply to one of the bot's own lines, each send an event; a line that calls nobody sends none", async () => {
  const { f, b, say } = await ready();
  await say(`${link("agent", b.agent_id, "@bot-x-slack")} oi`);
  expect(calls).toHaveLength(1);
  calls = [];
  // The bot's line, then a person's reply to it, with no mention.
  const posted = f.book.addMessage(
    "main",
    channelBotEmail(b.id),
    "resposta do slack",
    {
      kind: "agent",
      agentName: "slack",
      agentKind: "channel",
      agentId: b.agent_id,
    },
  );
  await settle();
  expect(calls).toHaveLength(0); // the bot's own line goes to no bot
  await say("valeu, e o prazo?", { replyTo: posted.id });
  expect(calls).toHaveLength(1);
  expect(JSON.parse(String(calls[0]!.init.body)).message.reply_to).toBe(
    posted.id,
  );
  calls = [];
  await say("bom dia pessoal");
  await say("falando do slack sem arroba");
  await say("email@slack.com e foo@slackbot e @slack-two");
  expect(calls).toHaveLength(0);
});

test("only the bot that was called gets the event; two bots with a mention each get theirs", async () => {
  const { f, say } = await ready();
  const second = await f.ops.install(room, {
    name: "Discord",
    url: "https://discord.example.com/in",
  });
  if ("error" in second) throw Error(second.error);
  await say("@discord oi");
  expect(calls.map((c) => c.url)).toEqual(["https://discord.example.com/in"]);
  calls = [];
  await say("@slack e @discord");
  expect(calls.map((c) => c.url).sort()).toEqual([
    "https://discord.example.com/in",
    URL_A,
  ]);
  const ids = calls.map((c) => header(c, "x-deco-delivery-id"));
  expect(new Set(ids).size).toBe(2);
});

test("loops: a bot never sends an event to a bot (not for its own line, not for another bot's), nor does @vibe, a webhook or an agent without a machine", async () => {
  const { f, b, agentSays } = await ready();
  const second = await f.ops.install(room, {
    name: "Discord",
    url: "https://discord.example.com/in",
  });
  if ("error" in second) throw Error(second.error);
  const secondEmail = channelBotEmail(second.id);
  // A bot's line that names the other bot, as a mention link (the route would have defused the "@", this is the worst case).
  const lines = [
    f.book.addMessage(
      "main",
      channelBotEmail(b.id),
      `${link("agent", second.agent_id, "@x")} oi`,
      {
        kind: "agent",
        agentName: "slack",
        agentKind: "channel",
        agentId: b.agent_id,
      },
    ),
    f.book.addMessage("main", secondEmail, "@slack oi", {
      kind: "agent",
      agentName: "discord",
      agentKind: "channel",
      agentId: second.agent_id,
    }),
    f.book.addMessage("main", "ai", "@slack oi", {}),
    f.book.addMessage(
      "main",
      "hook-0123456789abcdef@webhook.invalid",
      "@slack oi",
      {
        kind: "agent",
        agentName: "deploys",
        agentKind: "webhook",
        agentId: "a_hook",
      },
    ),
  ];
  await settle();
  expect(lines).toHaveLength(4);
  expect(calls).toHaveLength(0);
  // An agent line for a seat no machine runs, and one whose kind is a bot's.
  f.d1
    .query(
      `INSERT INTO agents (id, email, client, kind, machine_id) VALUES ('a_nomachine', ?, 'claude', 'claude', NULL)`,
    )
    .run(person);
  await agentSays("@slack oi", "a_nomachine");
  f.d1
    .query(
      `INSERT INTO agents (id, email, client, kind, machine_id) VALUES ('a_chan', ?, 'channel', 'channel', 'mac1')`,
    )
    .run(person);
  await agentSays("@slack oi", "a_chan", "channel");
  await agentSays("@slack oi", "a_unknown");
  expect(calls).toHaveLength(0);
  // An agent that has a machine does call the bot.
  await agentSays("@slack o deploy passou");
  expect(calls).toHaveLength(1);
  expect(JSON.parse(String(calls[0]!.init.body)).message.from).toEqual({
    kind: "agent",
    name: "claude",
  });
});

test("through the reply route: the bot's own post that names bots never reaches any bot, so bot to bot has no first step", async () => {
  const { f, b } = await ready();
  const second = await f.ops.install(room, {
    name: "Discord",
    url: "https://discord.example.com/in",
  });
  if ("error" in second) throw Error(second.error);
  const res = await f.post(
    `/bot/${b.id}/rooms/${room}/post`,
    { text: `@discord @slack ${link("agent", second.agent_id, "@d")}` },
    b.token,
  );
  expect(res.status).toBe(200);
  await settle();
  expect(calls).toHaveLength(0);
});

test("a private line, a line for one person, a DM and a quiet line send nothing", async () => {
  const { f, b, say } = await ready();
  await say("@slack so para voce", { forWho: person });
  expect(calls).toHaveLength(0);
  await say("@slack quieto", { quiet: true });
  expect(calls).toHaveLength(0);
  // A private ask (the person's agent's hook question) is private_to its human: the Book stores it and never sends it out.
  await say(
    "⏸ Seu Claude pede permissão: @slack",
    {
      kind: "agent",
      choices: { options: ["Sim", "Não"], multi: false },
      agentName: "claude",
      agentId: "a_claude",
    },
    person,
  );
  expect(calls).toHaveLength(0);
  // A DM: even with the bot's seat forced in (install refuses it), the Book sends nothing.
  const dm = `dm${"b".repeat(20)}`;
  f.d1
    .query(
      `INSERT INTO room_agents (id, email, book_id, agent_id, name, kind, on_) VALUES ('x', ?, ?, 'a_x', 'slack', 'channel', 1)`,
    )
    .run(channelBotEmail(b.id), dm);
  f.book.set("book_id", dm);
  f.book.addMessage("main", person, "@slack no dm", {});
  await settle();
  expect(calls).toHaveLength(0);
  // Control: the same line in the real room does send, so the DM guard is what stopped it.
  f.book.set("book_id", room);
  f.book.addMessage("main", person, "@slack na sala", {});
  await settle();
  expect(calls).toHaveLength(1);
});

test("an uninstalled bot and a bot with no record get nothing", async () => {
  const { f, b, say } = await ready();
  await f.ops.uninstall(room, b.id);
  await say("@slack oi");
  expect(calls).toHaveLength(0);
  const again = await f.ops.install(room, { name: "Slack", url: URL_A });
  if ("error" in again) throw Error(again.error);
  f.kv.delete(`bot:${again.id}`);
  await say("@slack oi");
  expect(calls).toHaveLength(0);
});

test("SSRF: a name that resolves to loopback, private, link-local, metadata, CGNAT or IPv6-embedded addresses is refused and nothing is sent", async () => {
  const { f, b, say } = await ready();
  for (const ip of [
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.9",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "::",
    "fc00::1",
    "fd12::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:a9fe:a9fe",
    "64:ff9b::a00:1",
    "2002:7f00:1::",
    "2001:db8::1",
    "ff02::1",
    "224.0.0.1",
    "not-an-ip",
  ]) {
    dns = { "hooks.example.com": [ip] };
    await say("@slack oi");
    expect(calls, ip).toHaveLength(0);
  }
  // One bad address among good ones (a rebinding trick) refuses too.
  dns = { "hooks.example.com": ["93.184.216.34", "10.0.0.1"] };
  await say("@slack oi");
  expect(calls).toHaveLength(0);
  // DNS gives nothing, or fails: closed.
  dns = { "hooks.example.com": [] };
  await say("@slack oi");
  expect(calls).toHaveLength(0);
  // So many refusals in a row paused the bot (src/channelOut.ts): a resume, then a public name goes.
  await f.ops.resume(room, b.id);
  dns = { "hooks.example.com": ["93.184.216.34", "2606:4700:4700::1111"] };
  await say("@slack oi");
  expect(calls).toHaveLength(1);
});

test("SSRF: isPrivateIp, and a record that was tampered with (non-https, another port, localhost, a bare IP, credentials) is refused before any lookup", async () => {
  for (const ip of [
    "93.184.216.34",
    "8.8.8.8",
    "1.1.1.1",
    "172.15.0.1",
    "172.32.0.1",
    "100.63.0.1",
    "100.128.0.1",
    "2606:4700:4700::1111",
    "2a00:1450:4001:81b::200e",
  ])
    expect(isPrivateIp(ip), ip).toBe(false);
  for (const ip of [
    "127.0.0.1",
    "127.255.255.254",
    "10.0.0.1",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.0.1",
    "169.254.169.254",
    "100.64.0.1",
    "100.127.255.255",
    "0.0.0.0",
    "255.255.255.255",
    "999.1.1.1",
    "::1",
    "fe80::1",
    "fc00::",
    "feff::",
    "::ffff:10.0.0.1",
    "[::1]",
  ])
    expect(isPrivateIp(ip), ip).toBe(true);
  let looked = 0;
  const deps = {
    fetch: (async () => new Response("ok")) as typeof fetch,
    resolve: async () => (looked++, ["93.184.216.34"]),
    now: () => 1_800_000_000_000,
    id: () => "e",
  };
  for (const url of [
    "http://hooks.example.com/",
    "https://hooks.example.com:8443/",
    "https://localhost/",
    "https://127.0.0.1/",
    "https://169.254.169.254/",
    "https://user:p@hooks.example.com/",
    "https://intranet/",
    "ftp://x.example.com/",
  ])
    expect(await deliver({ url }, "s", "e", "{}", deps), url).toEqual({
      ok: false,
      why: "url",
    });
  expect(looked).toBe(0);
});

test("redirects are never followed (a 301/302/307/308 is a failure), a non-2xx is a failure, 2xx is the ack, a timeout fails after 3 s", async () => {
  const { say } = await ready();
  for (const status of [301, 302, 307, 308]) {
    endpoint = () =>
      new Response(null, {
        status,
        headers: { location: "http://169.254.169.254/latest/meta-data/" },
      });
    await say("@slack oi");
    expect(calls.map((c) => c.url)).toEqual([URL_A]); // one request; the Location was not fetched
    expect(calls[0]!.init.redirect).toBe("manual");
    calls = [];
  }
  const deps = {
    fetch: ((_: unknown, i: RequestInit) => fetchWith(i)) as typeof fetch,
    resolve: async () => ["93.184.216.34"],
    now: () => 1_800_000_000_000,
    id: () => "e",
  };
  let respond: () => Promise<Response> = async () =>
    new Response("", { status: 500 });
  const fetchWith = (i: RequestInit) =>
    i.signal?.aborted ? Promise.reject(new Error("aborted")) : respond();
  expect(await deliver({ url: URL_A }, "s", "e", "{}", deps)).toEqual({
    ok: false,
    status: 500,
    why: "status",
  });
  respond = async () => new Response(null, { status: 204 });
  expect(await deliver({ url: URL_A }, "s", "e", "{}", deps)).toEqual({
    ok: true,
    status: 204,
  });
  respond = () => Promise.reject(new TypeError("fetch failed"));
  expect(await deliver({ url: URL_A }, "s", "e", "{}", deps)).toEqual({
    ok: false,
    why: "network",
  });
  const slow = {
    ...deps,
    fetch: ((_: unknown, i: RequestInit) =>
      new Promise<Response>((_res, rej) =>
        i.signal?.addEventListener("abort", () => rej(new Error("timeout"))),
      )) as typeof fetch,
  };
  const t0 = Date.now();
  expect(await deliver({ url: URL_A }, "s", "e", "{}", slow)).toEqual({
    ok: false,
    why: "network",
  });
  expect(Date.now() - t0).toBeGreaterThanOrEqual(2900);
  expect(Date.now() - t0).toBeLessThan(4500);
}, 12_000);

test("over its outbound limit (AGENT_LIMIT, key botout:<id>) nothing is sent", async () => {
  const { f, b, say } = await ready();
  const keys: string[] = [];
  (
    f.env as {
      AGENT_LIMIT: {
        limit: (o: { key: string }) => Promise<{ success: boolean }>;
      };
    }
  ).AGENT_LIMIT.limit = async (o) => (keys.push(o.key), { success: false });
  await say("@slack oi");
  expect(calls).toHaveLength(0);
  expect(keys).toEqual([`botout:${b.id}`]);
});

test("the person's name comes from users, never the email; a person with no name is `member`", async () => {
  const { f, say } = await ready();
  f.d1.query(`UPDATE users SET name = NULL WHERE email = ?`).run(person);
  await say("@slack oi");
  expect(JSON.parse(String(calls[0]!.init.body)).message.from.name).toBe(
    "member",
  );
  void other;
});

afterAll(() => {
  globalThis.fetch = real;
});

test("installed: after an install the bot gets one signed `installed` event for that room; a bot with no seat there gets none", async () => {
  const f = fixture();
  const b = await install(f, "Slack", URL_A);
  const { botOps } = await import("../src/channelBot");
  const ops = botOps(f.env as never, person);
  expect(await ops.announce(room, b.id)).toEqual({ ok: true, why: undefined });
  expect(calls).toHaveLength(1);
  expect(calls[0].url).toBe(URL_A);
  const event = JSON.parse(String(calls[0].init.body));
  expect(event).toMatchObject({ type: "installed", room });
  expect(
    await verifyEvent(
      b.signing_secret!,
      header(calls[0], "x-deco-timestamp")!,
      String(calls[0].init.body),
      header(calls[0], "x-deco-signature")!,
    ),
  ).toBe(true);
  calls = [];
  expect((await ops.announce("other-room", b.id)).ok).toBe(false);
  expect(calls).toHaveLength(0);
});

test("only the room's resolver calls a bot: a person picked as @slack, or typed when they have that @handle, never sends the line out", async () => {
  // Old data: a person whose @handle is the bot's name (src/handles.ts keeps new ones apart).
  const { f, b, say } = await ready();
  const uid = "c".repeat(26);
  f.d1.exec(`ALTER TABLE users ADD COLUMN uid TEXT`);
  f.d1
    .query(
      `INSERT INTO users (email, handle, name, uid) VALUES ('slack.person@example.test', 'slack', 'Slack Person', ?)`,
    )
    .run(uid);
  f.d1
    .query(`INSERT INTO members (book_id, email) VALUES (?, ?), (?, ?)`)
    .run(room, person, room, "slack.person@example.test");
  // Picked from the @ list: a link to the person, whose label reads @slack.
  await say(`${link("person", uid, "@slack")} pode ver?`);
  // Typed: the person's exact @handle wins, and the stored text links them.
  await say("@slack pode ver?");
  expect(calls).toHaveLength(0);
  // A link to the bot still calls it.
  await say(`${link("agent", b.agent_id, "@slack")} oi`);
  expect(calls).toHaveLength(1);
});

test("the plain-tag read (linkText, D1) runs only when the room has a bot that the line does not call yet", async () => {
  const { channelEvents } = await import("../src/channelOut");
  const f = fixture();
  let reads = 0;
  let names: string[] = [];
  const line = (linked: string[]) => ({
    id: 1,
    thread: "main",
    author: person,
    kind: null,
    tag: null,
    text: "@slack oi",
    ts: Date.now(),
    reply_to: null,
    agent_id: null,
    agent_name: null,
    linked,
    named: async () => (reads++, names),
    reply_author: null,
  });
  // No bot in the room: nothing is read.
  expect(await channelEvents(f.env as never, room, line([]))).toEqual([]);
  expect(reads).toBe(0);
  const b = await install(f, "Slack", URL_A);
  // Its link already calls it: nothing is read.
  expect(
    await channelEvents(f.env as never, room, line([b.agent_id])),
  ).toHaveLength(1);
  expect(reads).toBe(0);
  // A plain tag left: read once, and what it names is called.
  names = [b.agent_id];
  expect(await channelEvents(f.env as never, room, line([]))).toHaveLength(1);
  expect(reads).toBe(1);
});
