// Channel bots (src/channelBot.ts): install, list, uninstall and the reply route, over the room fixture.
import { expect, test } from "bun:test";
import { Hono } from "hono";
import {
  channelBotEmail,
  CHANNEL_KIND,
  fixture,
  install,
  other,
  person,
  room,
  seats,
} from "./channel-bot-fixture";
const { botAvatar, botKey, checkBotUrl, getBot } =
  await import("../src/channelBot");
const { botsApi, meApi } = await import("../src/api");
const { botOps } = await import("../src/channelBot");
const botOpsFor = (f: ReturnType<typeof fixture>) =>
  botOps(f.env as never, person);
const { channelBotId } = await import("../shared/channelBot");
const CREATOR_NAME = "Maria";

test("install: a bot seat with a synthetic email, kind channel, no machine, on; the token is shown once and only its hash is kept", async () => {
  const f = fixture();
  const b = await install(f);
  expect(b.token).toMatch(/^[\w-]{43}$/);
  expect(b.signing_secret).toMatch(/^[\w-]{43}$/);
  expect(b.token).not.toBe(b.signing_secret);
  expect(seats(f)).toEqual([
    {
      email: channelBotEmail(b.id),
      book_id: room,
      kind: CHANNEL_KIND,
      machine_id: null,
      on_: 1,
      removed_at: null,
    },
  ]);
  expect(channelBotId(channelBotEmail(b.id))).toBe(b.id);
  expect(channelBotEmail(b.id)).toMatch(/@channel\.invalid$/);
  expect(b.name).toBe("slack");
  const stored = [...f.kv.values()].join("");
  expect(f.kv.has(botKey(b.id))).toBe(true);
  // Neither secret is in the store in the clear; the token is not there at all.
  expect(stored).not.toContain(b.token!);
  expect(stored).not.toContain(b.signing_secret!);
  const rec = await getBot(f.env as never, b.id);
  expect(rec).toMatchObject({
    url: "https://hooks.example.com/deco",
    created_by: person,
    gen: 1,
  });
  expect(rec!.hash).toMatch(/^[0-9a-f]{64}$/);
  // It is in no room's members: nothing that works on people reaches it.
  expect(f.d1.query(`SELECT count(*) AS n FROM members`).get()).toEqual({
    n: 0,
  });
});

test("list shows the room's bots with no secret; another room sees none", async () => {
  const f = fixture();
  const b = await install(f);
  const l = await f.ops.list(room);
  expect(l.bots).toEqual([
    {
      id: b.id,
      agent_id: b.agent_id,
      name: "slack",
      url: "https://hooks.example.com/deco",
      created_by: person,
      created_by_name: CREATOR_NAME,
      created_at: expect.any(Number),
      status: "active",
      avatar_url: null,
    },
  ]);
  expect(JSON.stringify(l)).not.toContain(b.token!);
  expect((await f.ops.list(other)).bots).toEqual([]);
});

// Gimenes (msg 12290): the bot's card says who made it by display name, never by email.
test("list names each bot's creator by users.name, else their @handle, else nothing", async () => {
  const f = fixture();
  await install(f);
  const name = async () => (await f.ops.list(room)).bots[0]!.created_by_name;
  f.d1
    .query(`UPDATE users SET name = '  ', handle = 'maria' WHERE email = ?`)
    .run(person);
  expect(await name()).toBe("maria");
  f.d1.query(`DELETE FROM users WHERE email = ?`).run(person);
  expect(await name()).toBeNull();
});

test("the same bot in a second room needs its token; the email is the same and a wrong token is refused", async () => {
  const f = fixture();
  const b = await install(f);
  expect(await f.ops.install(other, { name: "x", bot_id: b.id })).toMatchObject(
    { status: 404 },
  );
  expect(
    await f.ops.install(other, { name: "x", bot_id: b.id, token: "wrong" }),
  ).toMatchObject({ status: 404 });
  expect(
    await f.ops.install(other, {
      name: "x",
      bot_id: "0123456789abcdef",
      token: b.token,
    }),
  ).toMatchObject({ status: 404 });
  const again = await f.ops.install(other, {
    name: "Slack",
    bot_id: b.id,
    token: b.token,
  });
  expect(again).toMatchObject({ id: b.id });
  expect("token" in again && again.token).toBeFalsy();
  expect(seats(f).map((s) => [s.email, s.book_id])).toEqual([
    [channelBotEmail(b.id), room],
    [channelBotEmail(b.id), other],
  ]);
  expect(
    await f.ops.install(other, { name: "Slack", bot_id: b.id, token: b.token }),
  ).toMatchObject({ status: 409 });
});

test("uninstall removes the seat; the key stays while another room has the bot and goes with the last seat", async () => {
  const f = fixture();
  const b = await install(f);
  await f.ops.install(other, { name: "Slack", bot_id: b.id, token: b.token });
  expect(await f.ops.uninstall(room, b.id)).toEqual({ ok: true });
  expect(seats(f)[0]!.removed_at).not.toBeNull();
  expect((await f.ops.list(room)).bots).toEqual([]);
  expect(f.kv.has(botKey(b.id))).toBe(true);
  expect(await f.ops.uninstall(room, b.id)).toMatchObject({ status: 404 });
  expect(await f.ops.uninstall(other, b.id)).toEqual({ ok: true });
  expect(f.kv.has(botKey(b.id))).toBe(false);
  expect(await f.ops.uninstall(room, "not-an-id")).toMatchObject({
    status: 404,
  });
});

test("{bot_id} in the URL: filled with the new id in the path and the query (every copy), final URL stored and returned; none keeps the URL; not in the host; SSRF check on the final URL", async () => {
  const f = fixture();
  const url = (r: unknown) => (r as { url: string }).url;
  const plain = (await f.ops.install(room, {
    name: "a",
    url: "https://hooks.example.com/events/x",
  })) as { id: string; url: string };
  expect(plain.url).toBe("https://hooks.example.com/events/x");
  const path = (await f.ops.install(room, {
    name: "b",
    url: "https://hooks.example.com/events/{bot_id}",
  })) as { id: string; url: string };
  expect(path.url).toBe(`https://hooks.example.com/events/${path.id}`);
  const twice = (await f.ops.install(room, {
    name: "c",
    url: "https://hooks.example.com/{bot_id}?b={bot_id}&x={BOT_ID}",
  })) as { id: string; url: string };
  expect(twice.url).toBe(
    `https://hooks.example.com/${twice.id}?b=${twice.id}&x={BOT_ID}`,
  );
  expect(url(await f.ops.list(room).then((l) => l.bots[2]))).toBe(twice.url);
  expect(JSON.parse(f.kv.get(botKey(path.id))!).url).toBe(path.url);
  const n = seats(f).length;
  for (const bad of [
    "https://{bot_id}.hooks.example.com/",
    "https://hooks.example.com:{bot_id}/",
    "https://hooks.example.com{bot_id}/",
    "https://x@{bot_id}.example.com/",
    "{bot_id}://hooks.example.com/",
    "https://{bot_id}",
    "https://{bot_id}\\.example.com/",
  ])
    expect(
      await f.ops.install(room, { name: "d", url: bad }),
      bad,
    ).toMatchObject({ status: 400, error: expect.stringContaining("host") });
  // The final URL is checked: the id can't make a bad URL good.
  expect(
    await f.ops.install(room, {
      name: "d",
      url: "http://hooks.example.com/{bot_id}",
    }),
  ).toMatchObject({ status: 400 });
  expect(
    await f.ops.install(room, {
      name: "d",
      url: `https://hooks.example.com/${"{bot_id}".repeat(200)}`,
    }),
  ).toMatchObject({ status: 400, error: expect.stringContaining("longa") });
  expect(seats(f).length).toBe(n);
});

test("a DM cannot have a bot", async () => {
  const f = fixture();
  expect(
    await f.ops.install(`dm${"a".repeat(20)}`, {
      name: "x",
      url: "https://hooks.example.com/",
    }),
  ).toMatchObject({ status: 400 });
  expect(seats(f)).toEqual([]);
});

test("bad input: reserved or long name, empty or oversized room, and every URL that is not a public https name on 443", async () => {
  const f = fixture();
  for (const name of ["", " ", "chat", "vibe", "@AI", "x".repeat(41)])
    expect(
      await f.ops.install(room, { name, url: "https://hooks.example.com/" }),
    ).toMatchObject({ status: 400 });
  expect(await f.ops.install(room, { name: "ok" })).toMatchObject({
    status: 400,
  });
  for (const url of [
    "http://hooks.example.com/",
    "https://localhost/",
    "https://127.0.0.1/",
    "https://169.254.169.254/latest/meta-data/",
    "https://10.0.0.5/",
    "https://192.168.1.1/",
    "https://[::1]/",
    "https://[fd00::1]/",
    "https://hooks.example.com:8443/",
    "https://hooks.example.com:80/",
    "https://user:pass@hooks.example.com/",
    "https://intranet/",
    "https://db.internal/",
    "https://printer.local/",
    "https://2130706433/",
    "ftp://hooks.example.com/",
    "javascript:alert(1)",
    "not a url",
    `https://hooks.example.com/${"a".repeat(2000)}`,
  ])
    expect(checkBotUrl(url), url).toHaveProperty("error");
  expect(checkBotUrl("https://hooks.example.com:443/x")).toHaveProperty("url");
  expect(seats(f)).toEqual([]);
  expect(f.kv.size).toBe(0);
  for (let i = 0; i < 10; i++) await install(f, `bot${"abcdefghij"[i]}`);
  expect(
    await f.ops.install(room, {
      name: "eleven",
      url: "https://hooks.example.com/",
    }),
  ).toMatchObject({ status: 400 });
});

test("the management API: a member lists, installs and uninstalls; a non-member gets 403 on all of it; a cross-origin call is refused", async () => {
  const f = fixture();
  const as = (member: boolean, sameOrigin = true) => {
    const app = new Hono();
    app.use("*", async (c, next) => {
      c.set(
        "svc" as never,
        { isMember: async () => member, sameOrigin, bots: f.ops } as never,
      );
      await next();
    });
    app.route("/", botsApi as never);
    return (method: string, path: string, body?: unknown) =>
      app.fetch(
        new Request(`https://chat.test/api/books/${room}/bots${path}`, {
          method,
          headers: { "content-type": "application/json" },
          body: body ? JSON.stringify(body) : undefined,
        }),
        {},
        // The install route says `installed` to the bot after answering (waitUntil).
        {
          waitUntil: (p: Promise<unknown>) => void p.catch(() => {}),
          passThroughOnException() {},
        } as never,
      );
  };
  const outsider = as(false);
  for (const [method, path, body] of [
    ["GET", ""],
    ["POST", "", { name: "x", url: "https://hooks.example.com/" }],
    ["DELETE", "/0123456789abcdef"],
  ] as const)
    expect((await outsider(method, path, body)).status).toBe(403);
  expect(seats(f)).toEqual([]);
  expect(
    (
      await as(true, false)("POST", "", {
        name: "x",
        url: "https://hooks.example.com/",
      })
    ).status,
  ).toBe(403);
  const member = as(true);
  const res = await member("POST", "", {
    name: "CI",
    url: "https://hooks.example.com/",
  });
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("private, no-store");
  const made = (await res.json()) as { id: string; token: string };
  expect((await (await member("GET", "")).json()).bots).toHaveLength(1);
  expect(
    (await member("POST", "", { name: "CI", url: "http://hooks.example.com/" }))
      .status,
  ).toBe(400);
  expect((await member("DELETE", `/${made.id}`)).status).toBe(200);
  expect((await member("DELETE", `/${made.id}`)).status).toBe(404);
});

const png = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 5, 6, 7, 8,
]);
const avatarApp = (f: ReturnType<typeof fixture>, member = true) => {
  const app = new Hono();
  app.use("*", async (c, next) => {
    c.set(
      "svc" as never,
      {
        isMember: async () => member,
        sameOrigin: true,
        allowUpload: async () => true,
        bots: f.ops,
      } as never,
    );
    await next();
  });
  app.route("/", botsApi as never);
  return (method: string, id: string, body?: Uint8Array, type = "image/png") =>
    app.fetch(
      new Request(`https://chat.test/api/books/${room}/bots/${id}/avatar`, {
        method,
        headers: { "content-type": type },
        body: body as BodyInit | undefined,
      }),
    );
};

test("the picture: one object for the bot, version in its KV record, shown in every room, cleared for all", async () => {
  const f = fixture();
  const b = await install(f);
  await f.ops.install(other, { name: "Slack", bot_id: b.id, token: b.token });
  const put = avatarApp(f);
  const set = await put("PUT", b.id, png);
  expect(set.status).toBe(200);
  expect(set.headers.get("cache-control")).toBe("private, no-store");
  const bot = (await set.json()) as { avatar_url: string };
  expect(bot.avatar_url).toMatch(
    new RegExp(`^/api/books/${room}/bot-avatar/${b.id}\\?v=\\d+$`),
  );
  expect([...f.files.keys()]).toEqual([`bot-avatars/${b.id}`]);
  expect(f.files.get(`bot-avatars/${b.id}`)?.type).toBe("image/png");
  expect((await getBot(f.env as never, b.id))!.avatar).toEqual(
    expect.any(Number),
  );
  // The same picture in the other room; a member of that room may serve it and change it.
  expect((await f.ops.list(room)).bots[0]!.avatar_url).toBe(bot.avatar_url);
  expect((await f.ops.list(other)).bots[0]!.avatar_url).toMatch(
    new RegExp(`^/api/books/${other}/bot-avatar/${b.id}\\?v=\\d+$`),
  );
  expect(
    (
      (await botAvatar(f.env as never, other, b.id)) as never as {
        type: string;
      }
    )?.type,
  ).toBe("image/png");
  expect((await botAvatar(f.env as never, "zzzzzz", b.id)) ?? null).toBeNull();
  expect(await botAvatar(f.env as never, room, "not-an-id")).toBeNull();
  const cleared = await put("DELETE", b.id);
  expect((await cleared.json()).avatar_url).toBeNull();
  expect(f.files.size).toBe(0);
  expect((await f.ops.list(other)).bots[0]!.avatar_url).toBeNull();
});

test("the picture: type, size, content, non-member and removed bot are refused", async () => {
  const f = fixture();
  const b = await install(f);
  const put = avatarApp(f);
  const svg = new TextEncoder().encode("<svg onload=alert(1)/>");
  expect((await put("PUT", b.id, svg, "image/svg+xml")).status).toBe(415);
  expect((await put("PUT", b.id, svg, "image/png")).status).toBe(415);
  expect((await put("PUT", b.id, new Uint8Array(256_001))).status).toBe(413);
  expect((await put("PUT", b.id, new Uint8Array(0))).status).toBe(413);
  expect((await put("PUT", "0".repeat(16), png)).status).toBe(404);
  expect((await avatarApp(f, false)("PUT", b.id, png)).status).toBe(403);
  expect((await avatarApp(f, false)("DELETE", b.id)).status).toBe(403);
  expect(f.files.size).toBe(0);
  await put("PUT", b.id, png);
  await f.ops.uninstall(room, b.id);
  // The last seat takes the picture with it; a removed bot cannot be changed or read.
  expect(f.files.size).toBe(0);
  expect((await put("PUT", b.id, png)).status).toBe(404);
  expect((await put("DELETE", b.id)).status).toBe(404);
  expect(await botAvatar(f.env as never, room, b.id)).toBeNull();
});

test("a room where the bot is not seated cannot read its picture; uninstalling from one room keeps it for another", async () => {
  const f = fixture();
  const b = await install(f);
  await f.ops.setAvatar(room, b.id, { type: "image/png", body: png.buffer });
  expect(await botAvatar(f.env as never, other, b.id)).toBeNull();
  await f.ops.install(other, { name: "Slack", bot_id: b.id, token: b.token });
  await f.ops.uninstall(room, b.id);
  expect(await botAvatar(f.env as never, room, b.id)).toBeNull();
  expect(await botAvatar(f.env as never, other, b.id)).not.toBeNull();
  expect(f.files.has(`bot-avatars/${b.id}`)).toBe(true);
});

// ---- The reply route (POST /bot/:id/rooms/:room/post) ----
const path = (id: string, r = room) => `/bot/${id}/rooms/${r}/post`;
const ready = async () => {
  const f = fixture();
  const b = await install(f);
  return { f, b, url: path(b.id), token: b.token! };
};

test("a good token posts one line as the bot itself: its email, kind channel, its seat's name and agent id, not quiet", async () => {
  const { f, b, url, token } = await ready();
  const res = await f.post(url, { text: "oi da Slack" }, token);
  expect(res.status).toBe(200);
  expect(res.headers.get("referrer-policy")).toBe("no-referrer");
  expect(await res.json()).toEqual({ ok: true, id: expect.any(Number) });
  expect(f.lines()).toEqual([
    {
      id: expect.any(Number),
      thread: "main",
      author: channelBotEmail(b.id),
      kind: "agent",
      agent_name: "slack",
      agent_kind: CHANNEL_KIND,
      agent_id: b.agent_id,
      text: "oi da Slack",
      reply_to: null,
      quiet_line: null,
      private_to: null,
      for_who: null,
    },
  ]);
  // Not a person and not @vibe.
  expect(f.lines()[0]!.author).not.toBe("ai");
});

test("only the Authorization header carries the token: not the URL, not a query, not a cookie; wrong, empty and malformed are the same 404", async () => {
  const { f, b, url, token } = await ready();
  const wrong = await f.post(url, { text: "a" }, "x".repeat(43));
  const none = await f.post(url, { text: "a" });
  const unknownBot = await f.post(path("0".repeat(16)), { text: "a" }, token);
  const badId = await f.post(path("not-an-id"), { text: "a" }, token);
  expect([wrong.status, none.status, unknownBot.status, badId.status]).toEqual([
    404, 404, 404, 404,
  ]);
  const body = await wrong.text();
  for (const r of [none, unknownBot, badId]) expect(await r.text()).toBe(body);
  expect((await f.post(`${url}?token=${token}`, { text: "a" })).status).toBe(
    404,
  );
  expect((await f.post(`${url}/${token}`, { text: "a" }, token)).status).toBe(
    404,
  );
  expect(
    (await f.post(url, { text: "a" }, undefined, { cookie: `token=${token}` }))
      .status,
  ).toBe(404);
  expect(
    (
      await f.post(url, { text: "a" }, undefined, {
        authorization: `Basic ${token}`,
      })
    ).status,
  ).toBe(404);
  expect(f.lines()).toEqual([]);
  // A leaked token is a token: rotating is a new bot (the old key and seats go).
  expect((await f.post(url, { text: "a" }, token)).status).toBe(200);
  await f.ops.uninstall(room, b.id);
  expect((await f.post(url, { text: "a" }, token)).status).toBe(404);
});

test("the token is bound to the room where the bot has a seat; an uninstalled seat cuts at once, even with the KV key still there", async () => {
  const { f, b, token } = await ready();
  // Never installed in `other`: the right token, another room.
  expect((await f.post(path(b.id, other), { text: "a" }, token)).status).toBe(
    404,
  );
  await f.ops.install(other, { name: "Slack", bot_id: b.id, token });
  expect((await f.post(path(b.id, other), { text: "a" }, token)).status).toBe(
    200,
  );
  await f.ops.uninstall(room, b.id);
  expect(f.kv.has(botKey(b.id))).toBe(true);
  expect((await f.post(path(b.id, room), { text: "a" }, token)).status).toBe(
    404,
  );
  expect((await f.post(path(b.id, other), { text: "a" }, token)).status).toBe(
    200,
  );
  // A seat removed some other way (the agents pane) cuts too.
  f.d1
    .query(`UPDATE room_agents SET removed_at = 1 WHERE book_id = ?`)
    .run(other);
  expect((await f.post(path(b.id, other), { text: "a" }, token)).status).toBe(
    404,
  );
});

test("a DM is never reachable, even if a seat were forced into it", async () => {
  const { f, b, token } = await ready();
  const dm = `dm${"a".repeat(20)}`;
  f.d1
    .query(
      `INSERT INTO room_agents (id, email, book_id, agent_id, name, kind, on_) VALUES ('x', ?, ?, 'a_x', 'slack', 'channel', 1)`,
    )
    .run(channelBotEmail(b.id), dm);
  expect((await f.post(path(b.id, dm), { text: "a" }, token)).status).toBe(404);
});

test("over the rate limit is 429 with Retry-After; the key is bot:<id> (AGENT_LIMIT)", async () => {
  const { f, url, token } = await ready();
  const keys: string[] = [];
  (
    f.env as {
      AGENT_LIMIT: {
        limit: (o: { key: string }) => Promise<{ success: boolean }>;
      };
    }
  ).AGENT_LIMIT.limit = async (o) => (keys.push(o.key), { success: false });
  const res = await f.post(url, { text: "a" }, token);
  expect(res.status).toBe(429);
  expect(res.headers.get("retry-after")).toBe("60");
  expect(keys).toEqual([expect.stringMatching(/^bot:[0-9a-f]{16}$/)]);
  expect(f.lines()).toEqual([]);
});

test("a body over 16 KB is 413 (also by length alone), a bad body is 400, a secret is 422; nothing is stored", async () => {
  const { f, url, token } = await ready();
  expect(
    (await f.post(url, { text: "x".repeat(17 * 1024) }, token)).status,
  ).toBe(413);
  expect(
    (await f.post(url, "{", token, { "content-length": "999999" })).status,
  ).toBe(413);
  expect((await f.post(url, "not json", token)).status).toBe(400);
  expect((await f.post(url, { text: "   " }, token)).status).toBe(400);
  expect((await f.post(url, { nope: 1 }, token)).status).toBe(400);
  expect((await f.post(url, { text: "a", reply_to: "1" }, token)).status).toBe(
    400,
  );
  expect((await f.post(url, { text: "a", client_id: "x" }, token)).status).toBe(
    400,
  );
  expect(
    (
      await f.post(
        url,
        { text: "key: sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789" },
        token,
      )
    ).status,
  ).toBe(422);
  expect(f.lines()).toEqual([]);
});

test("a retry with the same client_id is one line", async () => {
  const { f, url, token } = await ready();
  const a = await (
    await f.post(url, { text: "uma vez", client_id: "abcdefgh1" }, token)
  ).json();
  const b = await (
    await f.post(url, { text: "uma vez", client_id: "abcdefgh1" }, token)
  ).json();
  expect(b).toMatchObject({ ok: true, id: a.id, repeat: true });
  expect(f.lines()).toHaveLength(1);
});

test("a bot may mention people: the text is stored as it came, with no zero-width space on the @", async () => {
  const { f, b, url, token } = await ready();
  const other = await f.ops.install(room, {
    name: "Outro",
    url: "https://hooks.example.com/b",
  });
  if ("error" in other) throw Error(other.error);
  await f.post(
    url,
    {
      text: `@${other.name} @vibe @all cc @member@example.test [x](https://chat.test/agent/${other.agent_id})`,
    },
    token,
  );
  const text = String(f.lines()[0]!.text);
  expect(text).not.toContain("\u200b");
  expect(text).toContain("@member@example.test");
  expect(b.id).not.toBe(other.id);
});

test("it answers in a thread, and as a reply to a public line; a reply to a private, a for-one-person or an unknown line is 404", async () => {
  const { f, url, token } = await ready();
  const epic = f.book.createEpic("Release", [], [person]);
  const pub = f.book.addMessage("main", person, "alguém aí?", {}).id;
  const priv = f.book.addMessage("main", person, "só eu", {
    forWho: person,
  }).id;
  f.store
    .query(`UPDATE messages SET private_to = ? WHERE id = ?`)
    .run(person, f.book.addMessage("main", person, "privado", {}).id);
  const hidden = Number(
    (
      f.store.query(`SELECT max(id) AS id FROM messages`).get() as {
        id: number;
      }
    ).id,
  );
  expect(
    (await f.post(url, { text: "no thread", thread: epic }, token)).status,
  ).toBe(200);
  expect(f.lines().at(-1)).toMatchObject({ thread: epic });
  const ok = await f.post(url, { text: "respondendo", reply_to: pub }, token);
  expect(ok.status).toBe(200);
  expect(f.lines().at(-1)).toMatchObject({ reply_to: pub });
  const before = f.lines().length;
  for (const reply_to of [priv, hidden, 99999])
    expect((await f.post(url, { text: "x", reply_to }, token)).status).toBe(
      404,
    );
  expect(
    (await f.post(url, { text: "x", thread: "deadbeef" }, token)).status,
  ).toBe(410);
  expect(f.lines()).toHaveLength(before);
});

test("a deleted line cannot be answered", async () => {
  const { f, url, token } = await ready();
  const id = f.book.addMessage("main", person, "apaguei", {}).id;
  f.store.query(`UPDATE messages SET deleted = 1 WHERE id = ?`).run(id);
  expect((await f.post(url, { text: "x", reply_to: id }, token)).status).toBe(
    404,
  );
});

test("from_room: a member of a room where the bot has a seat adds it to another room, with no token", async () => {
  const f = fixture();
  const b = await install(f);
  f.d1.exec(
    `INSERT INTO members (book_id, email) VALUES ('${room}', '${person}')`,
  );
  const r = await f.ops.install(other, {
    name: "Slack",
    bot_id: b.id,
    from_room: room,
  });
  expect(r).toMatchObject({ id: b.id });
  expect("token" in r && r.token).toBeFalsy();
  expect(seats(f).map((s) => s.book_id)).toEqual([room, other]);
  // already there: 409
  expect(
    await f.ops.install(other, {
      name: "Slack",
      bot_id: b.id,
      from_room: room,
    }),
  ).toMatchObject({ status: 409 });
});

test("from_room: not a member, a room without the bot's seat, a DM or a bad id are the same 404 as a wrong token", async () => {
  const f = fixture();
  const b = await install(f);
  const add = (from_room: string) =>
    f.ops.install(other, { name: "x", bot_id: b.id, from_room });
  expect(await add(room)).toMatchObject({ status: 404 }); // not a member of `room`
  f.d1.exec(
    `INSERT INTO members (book_id, email) VALUES ('${room}', '${person}'), ('zzzzzz', '${person}')`,
  );
  expect(await add("zzzzzz")).toMatchObject({ status: 404 }); // member, but no seat there
  expect(await add("zzzzzz")).toEqual(
    await f.ops.install(other, { name: "x", bot_id: b.id, token: "wrong" }),
  );
  expect(await add("dm0123456789abcdef0123")).toMatchObject({ status: 404 });
  expect(await add("../x")).toMatchObject({ status: 404 });
  expect(seats(f)).toHaveLength(1);
  // an uninstalled seat in `room` proves nothing
  await f.ops.uninstall(room, b.id);
  expect(await add(room)).toMatchObject({ status: 404 });
});

test("install race: an uninstall of the last seat between the proof and the seat leaves no seat and answers 404", async () => {
  const f = fixture();
  const b = await install(f);
  f.d1.exec(
    `INSERT INTO members (book_id, email) VALUES ('${room}', '${person}')`,
  );
  const realGet = f.env.OAUTH_KV.get;
  let n = 0;
  // The record is read for the proof, then gone when it is read again after the seat was made.
  f.env.OAUTH_KV.get = async (k: string) => (++n > 1 ? null : realGet(k));
  const r = await f.ops.install(other, {
    name: "Slack",
    bot_id: b.id,
    from_room: room,
  });
  expect(r).toMatchObject({ status: 404 });
  expect(seats(f).filter((s) => s.book_id === other && !s.removed_at)).toEqual(
    [],
  );
});

test("GET /api/me/bots: bots with a live seat in my non-archived rooms, grouped, with no url, secret or token; not other people's rooms, DMs or removed seats", async () => {
  const f = fixture();
  const b = await install(f); // room
  await f.ops.install(other, { name: "Slack", bot_id: b.id, token: b.token });
  const alien = "aaaaaa";
  const dm = "dm0123456789abcdef0123";
  f.d1.exec(
    `INSERT INTO books (id, title, dm) VALUES ('${room}', 'Alpha', NULL), ('${other}', 'Beta', NULL), ('${alien}', 'Alien', NULL), ('${dm}', 'pair', 'x');
     INSERT INTO members (book_id, email) VALUES ('${room}', '${person}'), ('${other}', '${person}'), ('${dm}', '${person}');`,
  );
  // the same bot seated in a room I am not in, and in a DM: neither is listed
  await f.ops.install(alien, { name: "Slack", bot_id: b.id, token: b.token });
  await botOpsFor(f).install(dm, { name: "x", bot_id: b.id, token: b.token });
  const res = await f.ops.mine();
  expect(res.bots).toHaveLength(1);
  expect(res.bots[0]).toMatchObject({ id: b.id, avatar_url: null });
  expect(res.bots[0]!.rooms).toEqual([
    { room, title: "Alpha", status: "active" },
    { room: other, title: "Beta", status: "active" },
  ]);
  const text = JSON.stringify(res);
  for (const leak of [
    "hooks.example.com",
    b.token!,
    b.signing_secret!,
    "hash",
    "sig_",
  ])
    expect(text).not.toContain(leak);
  // archived by me: gone from the list; removed seat: gone too
  f.d1.exec(`UPDATE members SET archived_at = 1 WHERE book_id = '${other}'`);
  expect((await f.ops.mine()).bots[0]!.rooms.map((r) => r.room)).toEqual([
    room,
  ]);
  await f.ops.uninstall(room, b.id);
  expect((await f.ops.mine()).bots).toEqual([]);
});

test("GET /api/me/bots over the route", async () => {
  const f = fixture();
  const app = new Hono();
  app.use("*", async (c, next) => {
    c.set("svc" as never, { bots: f.ops } as never);
    await next();
  });
  app.route("/", meApi as never);
  const res = await app.fetch(new Request("https://chat.test/api/me/bots"));
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("private, no-store");
  expect(await res.json()).toEqual({ bots: [] });
});

test("with 2 or more seats, rotations and the picture need the creator or the token (403); with one seat any member may", async () => {
  const f = fixture();
  const b = await install(f); // created by `person`
  const stranger = botOps(f.env as never, "other@example.test");
  // one seat: any member
  expect(await stranger.rotateSecret(room, b.id)).toMatchObject({
    signing_secret: expect.any(String),
  });
  await f.ops.install(other, { name: "Slack", bot_id: b.id, token: b.token });
  for (const call of [
    () => stranger.rotateToken(room, b.id),
    () => stranger.rotateSecret(room, b.id),
    () => stranger.setAvatar(room, b.id, null),
    () => stranger.rotateToken(room, b.id, "wrong"),
  ])
    expect(await call()).toMatchObject({
      status: 403,
      error: expect.stringContaining("more than one room"),
    });
  // the creator (any case) and someone with the token may
  expect(await f.ops.rotateSecret(room, b.id)).toMatchObject({
    signing_secret: expect.any(String),
  });
  expect(
    await botOps(f.env as never, "MEMBER@example.test").setAvatar(
      room,
      b.id,
      null,
    ),
  ).toMatchObject({ id: b.id });
  const rotated = await stranger.rotateToken(room, b.id, b.token);
  expect(rotated).toMatchObject({ token: expect.any(String) });
  // back to one seat: any member again
  await f.ops.uninstall(other, b.id);
  expect(await stranger.rotateSecret(room, b.id)).toMatchObject({
    signing_secret: expect.any(String),
  });
});

test("the bot marks a public line it works on as doing, then done, under its own seat; an unknown line or status is refused", async () => {
  const { f, b, token } = await ready();
  const ack = `/bot/${b.id}/rooms/${room}/ack`;
  const pub = f.book.addMessage("main", person, "@slack me ajuda?", {}).id;
  const doing = await f.post(ack, { message_id: pub, status: "doing" }, token);
  expect(doing.status).toBe(200);
  expect(f.acks()).toEqual([
    {
      msg_id: pub,
      agent: b.agent_id,
      email: channelBotEmail(b.id),
      who: "slack",
      status: "doing",
      kind: CHANNEL_KIND,
    },
  ]);
  expect(
    (await f.post(ack, { message_id: pub, status: "done" }, token)).status,
  ).toBe(200);
  expect(f.acks()[0]).toMatchObject({ status: "done" });
  expect(
    (await f.post(ack, { message_id: 99999, status: "doing" }, token)).status,
  ).toBe(404);
  expect(
    (await f.post(ack, { message_id: pub, status: "blocked" }, token)).status,
  ).toBe(400);
  expect(
    (await f.post(ack, { message_id: pub, status: "doing" }, "x".repeat(43)))
      .status,
  ).toBe(404);
});

// ---- Opening a thread (POST /bot/:id/rooms/:room/thread) ----
const threadPath = (id: string, r = room) => `/bot/${id}/rooms/${r}/thread`;
const epicsOf = (f: ReturnType<typeof fixture>) =>
  f.store
    .query(`SELECT id, title, from_msg, owner, done, killed FROM epics ORDER BY ts`)
    .all() as {
    id: string;
    title: string;
    from_msg: number | null;
    owner: string | null;
    done: number | null;
    killed: unknown;
  }[];
/** A line the bot itself posted in main (its request), through its own route. */
const botLine = async (f: ReturnType<typeof fixture>, token: string, id: string, text = "📥 Novo chamado") => {
  const res = await f.post(path(id), { text }, token);
  return ((await res.json()) as { id: number }).id;
};
const linesIn = (f: ReturnType<typeof fixture>, thread: string) =>
  f.lines().filter((l) => l.thread === thread);

test("a bot opens a thread under its own line in main, with its first line inside; nobody owns a task", async () => {
  const f = fixture();
  const b = await install(f);
  const request = await botLine(f, b.token!, b.id);
  const res = await f.post(
    threadPath(b.id),
    {
      from_message_id: request,
      title: "Problema ao acessar o Studio — Gabriel",
      why: "Investigar e responder o pedido do cliente.",
      text: "📝 Rascunho pronto",
      client_id: "draft-0001",
    },
    b.token,
  );
  expect(res.status).toBe(200);
  const body = (await res.json()) as {
    ok: boolean;
    thread: string;
    url: string;
    link: string;
    created: boolean;
    id: number;
  };
  expect(body).toMatchObject({ ok: true, created: true, link: `#e${body.thread}` });
  expect(body.url).toContain(`/b/${room}?t=${body.thread}`);
  expect(epicsOf(f)).toEqual([
    expect.objectContaining({
      id: body.thread,
      title: "Problema ao acessar o Studio — Gabriel",
      from_msg: request,
      owner: null,
    }),
  ]);
  expect(f.lines().find((l) => l.id === body.id)).toMatchObject({
    thread: body.thread,
    author: channelBotEmail(b.id),
    agent_kind: CHANNEL_KIND,
    text: "📝 Rascunho pronto",
  });
  // A bot's lines wake no agent and ack nothing.
  expect(f.acks()).toEqual([]);
});

test("once per line: calling again returns the same thread and posts no text again, with or without client_id", async () => {
  const f = fixture();
  const b = await install(f);
  const request = await botLine(f, b.token!, b.id);
  const first = (await (
    await f.post(threadPath(b.id), { from_message_id: request, title: "Pedido", text: "rascunho" }, b.token)
  ).json()) as { thread: string };
  const before = linesIn(f, first.thread).length;
  for (const extra of [{}, { client_id: "retry-0001" }]) {
    const again = await f.post(
      threadPath(b.id),
      { from_message_id: request, title: "outra", text: "rascunho", ...extra },
      b.token,
    );
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ thread: first.thread, created: false });
  }
  expect(linesIn(f, first.thread)).toHaveLength(before);
  expect(epicsOf(f)).toHaveLength(1);
});

test("a thread a person closed stays closed (done: true); a thread a person killed is 410 and gets nothing", async () => {
  const f = fixture();
  const b = await install(f);
  const request = await botLine(f, b.token!, b.id);
  const { thread } = (await (
    await f.post(threadPath(b.id), { from_message_id: request, title: "Pedido", text: "primeira" }, b.token)
  ).json()) as { thread: string };
  f.book.setDone(thread, true);
  const again = await f.post(threadPath(b.id), { from_message_id: request, title: "Pedido", text: "primeira" }, b.token);
  expect(await again.json()).toMatchObject({ thread, created: false, done: true });
  expect(epicsOf(f)[0]!.done).toBe(1);

  f.store
    .query(`UPDATE epics SET killed = ?, killed_by = ? WHERE id = ?`)
    .run(Date.now(), person, thread);
  const before = f.lines().length;
  const killed = await f.post(
    threadPath(b.id),
    { from_message_id: request, title: "Pedido", text: "não deve entrar" },
    b.token,
  );
  expect(killed.status).toBe(410);
  expect(await killed.json()).toMatchObject({ code: "killed" });
  expect(f.lines()).toHaveLength(before);
});

test("a thread someone else opened from the bot's line (a person's, an answer or auto thread) is never taken: 409 taken, with it", async () => {
  const f = fixture();
  const b = await install(f);
  const request = await botLine(f, b.token!, b.id);
  const theirs = f.book.createEpic("Resposta de alguém", ["x"], [person], "", undefined, {
    from: request,
    by: { author: person, kind: "person" },
  });
  const res = await f.post(threadPath(b.id), { from_message_id: request, title: "Pedido", text: "rascunho" }, b.token);
  expect(res.status).toBe(409);
  expect(await res.json()).toMatchObject({ code: "taken", thread: theirs });
  expect(f.lines().filter((l) => l.text === "rascunho")).toEqual([]);
  expect(epicsOf(f)).toHaveLength(1);
});

test("a first line that couldn't be posted goes on the retry, once; 410 when the thread is gone, 409 otherwise", async () => {
  const f = fixture();
  const b = await install(f);
  const request = await botLine(f, b.token!, b.id);
  const real = f.book.agentPost.bind(f.book);
  let fail: string | null = "busy";
  f.book.agentPost = (async (...a: Parameters<typeof real>) =>
    fail ? { ok: false, error: fail } : real(...a)) as typeof real;
  const first = await f.post(
    threadPath(b.id),
    { from_message_id: request, title: "Pedido", text: "rascunho", client_id: "draft-0002" },
    b.token,
  );
  expect(first.status).toBe(409);
  const body = (await first.json()) as { code: string; thread: string; created: boolean };
  expect(body).toMatchObject({ code: "text_not_posted", created: true });
  fail = "unknown thread";
  const gone = await f.post(threadPath(b.id), { from_message_id: request, title: "Pedido", text: "rascunho" }, b.token);
  expect(gone.status).toBe(410);
  expect(await gone.json()).toMatchObject({ code: "text_not_posted", created: false });
  fail = null;
  for (let n = 0; n < 2; n++) {
    const retry = await f.post(
      threadPath(b.id),
      { from_message_id: request, title: "Pedido", text: "rascunho", client_id: "draft-0002" },
      b.token,
    );
    expect(retry.status).toBe(200);
    expect(await retry.json()).toMatchObject({ thread: body.thread, created: false });
  }
  expect(linesIn(f, body.thread).filter((l) => l.text === "rascunho")).toHaveLength(1);
  f.book.agentPost = real;
});

test("agentEpic refusing is 409 failed, nothing made", async () => {
  const f = fixture();
  const b = await install(f);
  const request = await botLine(f, b.token!, b.id);
  const real = f.book.agentEpic.bind(f.book);
  f.book.agentEpic = (async () => ({ ok: false, error: "title is required" })) as never;
  const res = await f.post(threadPath(b.id), { from_message_id: request, title: "Pedido" }, b.token);
  expect(res.status).toBe(409);
  expect(await res.json()).toMatchObject({ code: "failed" });
  expect(epicsOf(f)).toEqual([]);
  f.book.agentEpic = real;
});

test("a seat removed while the thread opens: nothing more is written, the same 404", async () => {
  const f = fixture();
  const b = await install(f);
  const request = await botLine(f, b.token!, b.id);
  const real = f.book.botThread.bind(f.book);
  f.book.botThread = (async (...a: Parameters<typeof real>) => {
    const out = await real(...a);
    if (a[6] !== false) await botOpsFor(f).uninstall(room, b.id);
    return out;
  }) as typeof real;
  const res = await f.post(threadPath(b.id), { from_message_id: request, title: "Pedido", text: "rascunho" }, b.token);
  expect(res.status).toBe(404);
  expect(f.lines().filter((l) => l.text === "rascunho")).toEqual([]);
  f.book.botThread = real;
});

test("asking again for the thread it has spends no rate: only making one does", async () => {
  const f = fixture();
  const b = await install(f);
  const request = await botLine(f, b.token!, b.id);
  const other = await botLine(f, b.token!, b.id, "outro pedido");
  const { thread } = (await (
    await f.post(threadPath(b.id), { from_message_id: request, title: "Pedido" }, b.token)
  ).json()) as { thread: string };
  f.limit(false);
  const again = await f.post(threadPath(b.id), { from_message_id: request, title: "Pedido" }, b.token);
  expect(again.status).toBe(200);
  expect(await again.json()).toMatchObject({ thread, created: false });
  expect((await f.post(threadPath(b.id), { from_message_id: other, title: "Outro" }, b.token)).status).toBe(429);
  expect(epicsOf(f)).toHaveLength(1);
  f.limit(true);
});

test("only from the bot's own public line in main: another's line 403, a line in a thread 422, private or missing 404", async () => {
  const f = fixture();
  const b = await install(f);
  const someone = f.book.addMessage("main", person, "alguém aí?", {}).id;
  const priv = f.book.addMessage("main", person, "só eu", { forWho: person }).id;
  const own = await botLine(f, b.token!, b.id);
  const { thread } = (await (
    await f.post(threadPath(b.id), { from_message_id: own, title: "Pedido" }, b.token)
  ).json()) as { thread: string };
  const inThread = ((await (await f.post(path(b.id), { text: "dentro", thread }, b.token)).json()) as { id: number }).id;
  const go = (from_message_id: number) =>
    f.post(threadPath(b.id), { from_message_id, title: "x" }, b.token);
  const codes = async (r: Response) => [r.status, ((await r.json()) as { code?: string }).code];
  expect(await codes(await go(someone))).toEqual([403, "not_own"]);
  expect(await codes(await go(inThread))).toEqual([422, "not_main"]);
  expect((await go(priv)).status).toBe(404);
  expect((await go(99999)).status).toBe(404);
  expect(epicsOf(f)).toHaveLength(1);
});

test("same token and seat as its post; title 1-200; no secrets; its own rate limit refuses before anything is made", async () => {
  const f = fixture();
  const b = await install(f);
  const own = await botLine(f, b.token!, b.id);
  const ok = { from_message_id: own, title: "Pedido" };
  expect((await f.post(threadPath(b.id), ok)).status).toBe(404);
  expect((await f.post(threadPath(b.id), ok, "x".repeat(43))).status).toBe(404);
  expect((await f.post(threadPath(b.id, other), ok, b.token)).status).toBe(404);
  expect((await f.post(threadPath(b.id), { ...ok, title: "  " }, b.token)).status).toBe(400);
  expect((await f.post(threadPath(b.id), { ...ok, title: "t".repeat(201) }, b.token)).status).toBe(400);
  expect(
    (await f.post(threadPath(b.id), { ...ok, text: "token: sk-ant-api03-" + "a".repeat(80) }, b.token)).status,
  ).toBe(422);
  f.limit(false);
  expect((await f.post(threadPath(b.id), ok, b.token)).status).toBe(429);
  f.limit(true);
  expect(epicsOf(f)).toEqual([]);
  // Uninstalled: the seat goes, and so does the route.
  await botOpsFor(f).uninstall(room, b.id);
  expect((await f.post(threadPath(b.id), ok, b.token)).status).toBe(404);
  expect(epicsOf(f)).toEqual([]);
});

test("at most BOT_THREADS_PER_HOUR new threads an hour for a bot in a room (429, code limit); an existing one still answers", async () => {
  const f = fixture();
  const b = await install(f);
  const { BOT_THREADS_PER_HOUR } = await import("../src/book");
  const lines: number[] = [];
  for (let n = 0; n <= BOT_THREADS_PER_HOUR; n++) lines.push(await botLine(f, b.token!, b.id, `pedido ${n}`));
  for (const line of lines.slice(0, BOT_THREADS_PER_HOUR))
    expect((await f.post(threadPath(b.id), { from_message_id: line, title: "x" }, b.token)).status).toBe(200);
  const over = await f.post(threadPath(b.id), { from_message_id: lines.at(-1), title: "x" }, b.token);
  expect(over.status).toBe(429);
  expect(await over.json()).toMatchObject({ code: "limit" });
  expect(epicsOf(f)).toHaveLength(BOT_THREADS_PER_HOUR);
  const existing = await f.post(threadPath(b.id), { from_message_id: lines[0], title: "x" }, b.token);
  expect(existing.status).toBe(200);
});

// ---- Who is in the room (GET /bot/:id/rooms/:room/members) ----
const membersPath = (id: string, domains?: string, r = room) =>
  `/bot/${id}/rooms/${r}/members${domains === undefined ? "" : `?domains=${domains}`}`;
const addMembers = (f: ReturnType<typeof fixture>, ...emails: string[]) =>
  emails.forEach((e) =>
    f.d1.exec(`INSERT INTO members (book_id, email) VALUES ('${room}', '${e}')`),
  );

test("members: every person at a listed domain is true, and no email is in the answer", async () => {
  const { f, b, token } = await ready();
  addMembers(f, "ana@deco.cx", "Bia@DECOCMS.com", "zeca@deco.cx");
  const res = await f.get(membersPath(b.id, "deco.cx, decocms.com"), token);
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  const text = await res.text();
  expect(JSON.parse(text)).toEqual({ all_match: true });
  for (const leak of ["ana", "bia", "zeca", "@", "deco"])
    expect(text.toLowerCase()).not.toContain(leak);
});

test("members: one person outside the domains is false, and a lookalike domain does not match", async () => {
  const { f, b, token } = await ready();
  addMembers(f, "ana@deco.cx", "eva@gmail.com");
  const no = await f.get(membersPath(b.id, "deco.cx"), token);
  expect(await no.json()).toEqual({ all_match: false });
  f.d1.exec(`DELETE FROM members WHERE email = 'eva@gmail.com'`);
  addMembers(f, "x@notdeco.cx", "y@deco.cx.evil.com");
  expect(await (await f.get(membersPath(b.id, "deco.cx"), token)).json()).toEqual(
    { all_match: false },
  );
});

test("members: bots and webhooks (.invalid) are not readers", async () => {
  const { f, b, token } = await ready();
  addMembers(f, "ana@deco.cx", channelBotEmail(b.id), "hook-1@webhook.invalid");
  expect(await (await f.get(membersPath(b.id, "deco.cx"), token)).json()).toEqual(
    { all_match: true },
  );
});

test("members: a room with no person (only bots and webhooks) is false", async () => {
  const { f, b, token } = await ready();
  expect(await (await f.get(membersPath(b.id, "deco.cx"), token)).json()).toEqual(
    { all_match: false },
  );
  addMembers(f, channelBotEmail(b.id), "hook-1@webhook.invalid");
  expect(await (await f.get(membersPath(b.id, "deco.cx"), token)).json()).toEqual(
    { all_match: false },
  );
});

test("members: no live seat, wrong or no token, another room and a DM are the same 404", async () => {
  const { f, b, token } = await ready();
  addMembers(f, "ana@deco.cx");
  const answers = [
    await f.get(membersPath(b.id, "deco.cx", other), token),
    await f.get(membersPath(b.id, "deco.cx"), "x".repeat(43)),
    await f.get(membersPath(b.id, "deco.cx")),
    await f.get(membersPath("0".repeat(16), "deco.cx"), token),
  ];
  expect(answers.map((r) => r.status)).toEqual([404, 404, 404, 404]);
  await f.ops.uninstall(room, b.id);
  expect((await f.get(membersPath(b.id, "deco.cx"), token)).status).toBe(404);
});

test("members: domains missing, empty or malformed is 400", async () => {
  const { f, b, token } = await ready();
  for (const d of [undefined, "", ",,", "a b", "deco.cx/x", "-x.com"])
    expect((await f.get(membersPath(b.id, d), token)).status).toBe(400);
  const many = Array.from({ length: 11 }, (_, i) => `d${i}.com`).join(",");
  expect((await f.get(membersPath(b.id, many), token)).status).toBe(400);
});

test("members: over the rate it is 429 with Retry-After", async () => {
  const { f, b, token } = await ready();
  f.limit(false);
  const res = await f.get(membersPath(b.id, "deco.cx"), token);
  expect(res.status).toBe(429);
  expect(res.headers.get("retry-after")).toBe("60");
});

test('tone "draft" keeps the line\'s tag, so the room draws it as a draft; no tone keeps none; another tone is 400', async () => {
  const { f, url, token } = await ready();
  const tagOf = (id: number) =>
    (
      f.store.query(`SELECT tag FROM messages WHERE id = ?`).get(id) as {
        tag: string | null;
      }
    ).tag;
  const draft = (await (
    await f.post(url, { text: "📝 Rascunho pronto", tone: "draft" }, token)
  ).json()) as { id: number };
  expect(tagOf(draft.id)).toBe("draft");
  const plain = (await (
    await f.post(url, { text: "📥 Novo chamado" }, token)
  ).json()) as { id: number };
  expect(tagOf(plain.id)).toBeNull();
  expect(
    (await f.post(url, { text: "x", tone: "done" }, token)).status,
  ).toBe(400);
});

test('the thread\'s first line takes the same tone', async () => {
  const f = fixture();
  const b = await install(f);
  const request = await botLine(f, b.token!, b.id);
  const res = await f.post(
    threadPath(b.id),
    {
      from_message_id: request,
      title: "Pedido",
      text: "📝 Rascunho pronto",
      tone: "draft",
    },
    b.token,
  );
  const body = (await res.json()) as { id: number };
  expect(
    (f.store.query(`SELECT tag FROM messages WHERE id = ?`).get(body.id) as {
      tag: string | null;
    }).tag,
  ).toBe("draft");
});
