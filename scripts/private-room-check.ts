// End-to-end check of "Sala privada" (shared/privateRoom.ts) against a local `bun run dev` (DEV_EMAIL set): a unique
// word written in the room is found only by the search inside it, every way in but the owner's confirmed invite is
// refused, and everyone in the room sees who joined and who invited. Test data only (test.chat.decocms.com).
//   DEV_LOG=<the dev server's log> bun scripts/private-room-check.ts [http://127.0.0.1:8797]
// Part 2 reads the local stores (.wrangler/state/v3, or DEV_STATE): run it from the folder of the dev server.
import { Database } from "bun:sqlite";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join as pathJoin } from "node:path";
import { TEST_EMAIL_DOMAIN } from "../shared/testPeople";

const BASE = process.argv[2] ?? "http://127.0.0.1:8797";
const REDIRECT = "http://127.0.0.1:9/cb";
let failures = 0;
const check = (ok: unknown, what: string) => {
  console.log(`${ok ? "✓" : "✗"} ${what}`);
  if (!ok) failures++;
};

const stamp = Date.now().toString(36);
const ana = `ana-${stamp}@${TEST_EMAIL_DOMAIN}`;
const bruno = `bruno-${stamp}@${TEST_EMAIL_DOMAIN}`;
const caio = `caio-${stamp}@${TEST_EMAIL_DOMAIN}`;
const WORD = `zebralimao${stamp}`;

/** A request as `email` (dev_as works only on a loopback host). */
const as = (email: string, path: string, init: RequestInit = {}) =>
  fetch(`${BASE}${path}`, {
    ...init,
    redirect: "manual",
    headers: {
      cookie: `dev_as=${encodeURIComponent(email)}`,
      origin: BASE,
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...init.headers,
    },
  });
const json = async (r: Response) => (await r.json().catch(() => null)) as any;
const post = (email: string, path: string, body: unknown) =>
  as(email, path, { method: "POST", body: JSON.stringify(body) });
const rpc = async (email: string, method: string, params: unknown) =>
  json(await post(email, "/api/rpc", { jsonrpc: "2.0", id: 1, method, params }));

const b64url = (b: ArrayBuffer | Uint8Array) =>
  Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString("base64url");
const cookieJar = (res: Response) => res.headers.getSetCookie().map((c) => c.split(";")[0]);
/** One agent (an MCP session) of `email`, connected over OAuth as scripts/agent-check.ts does. */
async function agentOf(email: string) {
  const reg = await fetch(`${BASE}/oauth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_name: "Claude Code (test)", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"] }),
  }).then((r) => r.json() as Promise<{ client_id: string }>);
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const q = new URLSearchParams({ response_type: "code", client_id: reg.client_id, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: "S256", state: "s1", scope: "rooms offline_access", resource: `${BASE}/mcp` });
  const me = `dev_as=${encodeURIComponent(email)}`;
  const page = await fetch(`${BASE}/api/authorize/context?${q}`, { headers: { cookie: me }, redirect: "manual" });
  const handle = ((await page.json().catch(() => ({}))) as { handle?: string }).handle ?? "";
  const ok = await fetch(`${BASE}/authorize?${q}`, {
    method: "POST",
    headers: { cookie: [me, ...cookieJar(page)].join("; "), "content-type": "application/x-www-form-urlencoded", origin: BASE },
    body: new URLSearchParams({ handle, decision: "approve" }),
    redirect: "manual",
  });
  const code = new URL(ok.headers.get("location") ?? REDIRECT).searchParams.get("code") ?? "";
  const tok = (await fetch(`${BASE}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: reg.client_id, code_verifier: verifier, resource: `${BASE}/mcp` }),
  }).then((r) => r.json())) as { access_token?: string };
  let id = 0,
    sid = "";
  const call = async (method: string, params: Record<string, unknown> = {}) => {
    const r = await fetch(`${BASE}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${tok.access_token}`, ...(sid ? { "mcp-session-id": sid } : {}) },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
    });
    sid = r.headers.get("mcp-session-id") ?? sid;
    return r.status === 200 ? ((await r.json()) as { result?: any; error?: any }) : { error: { status: r.status } };
  };
  await call("initialize", { protocolVersion: "2025-06-18" });
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await call("tools/call", { name, arguments: args });
    return { out: r.result?.structuredContent, error: r.result?.isError ? String(r.result.content?.[0]?.text ?? "") : r.error ? JSON.stringify(r.error) : "" };
  };
  return Object.assign(tool, { sid: () => sid });
}

// ---- Ana makes a Sala privada. The text names Bruno: nobody is invited, and no model gives the title.
for (const email of [ana, bruno, caio]) await as(email, "/api/me");
const made = json(await post(ana, "/api/books/start", { text: `RH ${stamp}: salários com o Bruno`, private: true }));
const { id: room, invited } = await made;
check(room && Array.isArray(invited) && invited.length === 0, "a private room is made, and Bruno, named in its text, is not invited");
const meBook = (await json(await as(ana, "/api/me"))).books.find((b: { id: string }) => b.id === room);
check(meBook?.private === 1, "/api/me marks it private");
const title: string = meBook?.title ?? "";
check(title.startsWith(`RH ${stamp}`), `its title is the text's start, not a model's (${title})`);
const sent = await json(await post(ana, `/api/books/${room}/post`, { text: `o código é ${WORD}`, thread: "main" }));
check(sent?.ok, "Ana writes the unique word in the room");
const snap = await rpc(ana, "room.get", { room });
check(snap?.result?.book?.private === true, "room.get says the room is private (its badge)");

// ---- Search: only the search inside the room finds it.
const search = async (email: string) => json(await as(email, `/api/search?q=${WORD}`));
check((await search(ana)).messages?.length === 0, "Cmd+K (GET /api/search) of the owner does not find the word");
const inside = await json(await as(ana, `/api/books/${room}/search?q=${WORD}`));
check(inside?.messages?.length === 1, "the search inside the room finds it");
const anaAgent = await agentOf(ana);
const anaSearch = await anaAgent("search", { query: WORD });
check(anaSearch.out && !anaSearch.out.messages?.length, "the owner's agent (not on in the room): search does not find it");
const anaInbox = await anaAgent("inbox");
check(anaInbox.out?.rooms && !JSON.stringify(anaInbox.out).includes(room), "the owner's agent: inbox does not list the room, not even by title");
const work = await anaAgent("my_work");
check(work.out && !JSON.stringify(work.out).includes(room) && !JSON.stringify(work.out).includes(WORD), "my_work does not list the room");
const read = await anaAgent("read_room", { room_id: room });
check((read.out || read.error) && !JSON.stringify(read).includes(WORD), "read_room gives an agent that is not on there nothing of the room");

// ---- Every way in but the owner's confirmed invite.
const selfOn = await anaAgent("switch_claude", { room_id: room, on: true });
check(/private room/.test(selfOn.error), "an agent cannot switch itself on there (switch_claude)");
// Ana switches her agent on in the app (the agents list): now it reads the room, and its search inside it works.
const on = await post(ana, `/api/books/${room}/delivery`, { agent: anaAgent.sid(), on: true });
check(on.status === 200, "the owner switches her agent on in the app");
const onSearch = await anaAgent("search", { query: WORD, room_id: room });
check(onSearch.out?.messages?.length === 1, "the agent that is on finds the word inside the room");
const onGlobal = await anaAgent("search", { query: WORD });
check(onGlobal.out && !onGlobal.out.messages?.length, "and still not in its search of every room");
const agentInvite = await anaAgent("invite", { room_id: room, emails: [caio] });
check(/private room/.test(agentInvite.error), "the invite tool refuses (the owner's own agent, on in the room)");
const noName = await post(ana, `/api/books/${room}/members`, { email: bruno });
check(noName.status === 400 && (await json(noName))?.code === "private_confirm", "an invite without the typed name is refused (an older client)");
const wrongName = await post(ana, `/api/books/${room}/members`, { email: bruno, confirm: "outra sala" });
check(wrongName.status === 400, "an invite with another name is refused");
const ask = await post(caio, `/api/books/${room}/request`, {});
check(ask.status === 404, `an access request finds nothing (${ask.status})`);
const page = await as(caio, `/b/${room}`);
check(page.status === 404 && !(await page.text()).includes(title), "the room's link is 'not found' for someone outside, with no name");
const out = await json(await as(caio, `/auth/room/${room}`));
check(out?.state === "missing" && !out?.title, "GET /auth/room/:id: missing, no title");
const signedOut = await json(await fetch(`${BASE}/auth/room/${room}`));
check(!signedOut?.title, "signed out, the link shows no title");
const open = await post(ana, `/api/books/${room}/org`, { open: true });
check(open.status === 400 && (await json(open))?.code === "private_room", "it never opens to the company's domain");
const openOrg = await post(ana, `/api/books/${room}/org-open`, { open: true });
check(openOrg.status === 400, "nor to an organization");
const caioIn = (await rpc(caio, "room.get", { room }))?.error;
check(caioIn, "room.get refuses someone outside");
const pending = await json(await as(caio, "/api/me"));
check(!pending.invites?.some((i: { book_id: string }) => i.book_id === room), "nobody outside got an invite");

// ---- The owner's confirmed invite works; everyone sees who came in and who invited.
const yes = await post(ana, `/api/books/${room}/members`, { email: bruno, confirm: title.toLowerCase() });
check(yes.status === 200, "the owner's invite with the room's name (case aside) is sent");
const accept = await post(bruno, `/api/books/${room}/invite`, { yes: true });
check(accept.status === 200, "Bruno accepts");
const brunoMe = (await json(await as(bruno, "/api/me"))).books.find((b: { id: string }) => b.id === room);
check(brunoMe?.private === 1, "Bruno is a member, and sees it as private");
await Bun.sleep(500);
const lines = ((await rpc(bruno, "room.get", { room }))?.result?.messages ?? []) as { text?: string; tag?: string }[];
const join = lines.find((m) => m.tag === "presence" && /a convite de|invited by/.test(m.text ?? ""));
check(join, `the room says who joined and who invited (${join?.text})`);
check(lines.some((m) => (m.text ?? "").includes(WORD)), "Bruno reads the whole history (the word from before he came)");
const brunoInvite = await post(bruno, `/api/books/${room}/members`, { email: caio, confirm: title });
check(brunoInvite.status === 403 && (await json(brunoInvite))?.code === "private_owner_only", "a member who is not the owner cannot invite");
check((await search(bruno)).messages?.length === 0, "Bruno's Cmd+K does not find the word either");
const brunoAgent = await agentOf(bruno);
const brunoSearch = await brunoAgent("search", { query: WORD });
check(brunoSearch.out && !brunoSearch.out.messages?.length, "Bruno's agent (not on): search does not find it");

// ---- Part 2: no trace outside the room. Bruno writes the word too, Ana's agent (on) puts it in a doc and an app.
await post(bruno, `/api/books/${room}/post`, { text: `Ana, veja ${WORD} no doc`, thread: "main" });
const doc = await anaAgent("update_doc", { room_id: room, markdown: `# Notas\n\n${WORD}` });
check(!doc.error, `Ana's agent writes the word in the room's doc ${doc.error}`);
// A text file (an HTML app passes the model's safety check first, which local dev may not have).
const up = await anaAgent("upload_file", { room_id: room, filename: "notas.txt", content_type: "text/plain", text: WORD });
check(!up.error, `Ana's agent puts the word in a file (${up.error})`);
// The share refuses before it looks at the file: any id shows the rule.
const share = await post(ana, "/api/share", { book: room, fid: "f1" });
check(share.status === 400 && (await json(share))?.code === "private_share", "a private room's app never gets a public link");
const mail = await anaAgent("preview_mention_email", { room_id: room });
check(mail.out?.ok, `the mention email goes (${mail.error})`);
await Bun.sleep(1500);

// The email that went out, from the dev server's log (wrangler writes each local email to a file).
const LOG = process.env.DEV_LOG;
if (LOG) {
  // wrangler logs each local email: its headers, then the paths of its text and HTML.
  const block = (await Bun.file(LOG).text()).split("send_email binding called").at(-1) ?? "";
  const paths = [...block.matchAll(/^(?:Text|HTML): (\S+)$/gm)].map((m) => m[1]!);
  const last = paths[0];
  const eml = [block.split(/^Text: /m)[0], ...(await Promise.all(paths.map((f) => Bun.file(f).text())))].join("\n");
  check(eml.includes("Nova mensagem em uma sala privada") || eml.includes("New message in a private room"), `the email says only "Nova mensagem em uma sala privada" (${last ?? "no email file"})`);
  check(eml && !eml.includes(WORD) && !eml.includes(title) && !eml.includes("bruno"), "the email has no text, room title or author");
} else console.log("- DEV_LOG not set: the email is not checked");

// Every row of every local store (D1, the Durable Objects, R2's index), and R2's files.
const STATE = process.env.DEV_STATE ?? ".wrangler/state/v3";
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => (statSync(pathJoin(dir, f)).isDirectory() ? files(pathJoin(dir, f)) : [pathJoin(dir, f)]));
/** Where the word is: "<file> <table>.<column>" for each SQLite row, "<file>" for each other file. */
const traces = (word: string, under: string) =>
  files(pathJoin(STATE, under)).flatMap((f) => {
    if (/-(wal|shm)$/.test(f)) return []; // its rows are read through the .sqlite
    if (!f.endsWith(".sqlite")) return readFileSync(f).includes(word) ? [f] : [];
    const db = new Database(f); // read only here (a WAL file needs its -shm, so not { readonly })
    try {
      const tables = db.query(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[];
      return tables.flatMap(({ name }) =>
        (db.query(`PRAGMA table_info("${name}")`).all() as { name: string }[]).flatMap((c) => {
          try {
            const n = (db.query(`SELECT count(*) AS n FROM "${name}" WHERE CAST("${c.name}" AS TEXT) LIKE ?`).get(`%${word}%`) as { n: number }).n;
            return n ? [`${f} ${name}.${c.name}`] : [];
          } catch {
            return [];
          }
        }),
      );
    } finally {
      db.close();
    }
  });
const inD1 = traces(WORD, "d1");
check(inD1.length === 0, `no shared table (D1) has the word ${inD1.join(", ")}`);
const inRoom = traces(WORD, "do");
check(inRoom.length > 0, `the room's own storage has it (${inRoom.length} places)`);
check(traces(`${room}/`, "r2").length > 0, "R2 has the room's file");

// ---- Ana deletes the room: no row with the word stays anywhere, and no file of the room in R2.
const del = await as(ana, `/api/books/${room}`, { method: "DELETE" });
check(del.status === 200, `Ana deletes the room (${del.status})`);
await Bun.sleep(3000);
const left = [...traces(WORD, "d1"), ...traces(WORD, "do"), ...traces(WORD, "r2")];
check(left.length === 0, `after the delete, the word is nowhere ${left.join(", ")}`);
const r2Keys = traces(`${room}/`, "r2");
check(r2Keys.length === 0, `after the delete, R2 has no file of the room ${r2Keys.join(", ")}`);
const gone = await post(ana, `/api/books/${room}/post`, { text: "depois", thread: "main" });
check(gone.status >= 400, `the deleted room refuses a post (${gone.status})`);

console.log(failures ? `\n${failures} failed` : "\nall passed");
process.exit(failures ? 1 : 0);
