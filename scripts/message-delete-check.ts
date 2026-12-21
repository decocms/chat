// Who can delete or edit a message (P0, Gimenes #2958), against a local `bun run dev` (DEV_EMAIL set): A posts in a
// room and in their DM with B (A opened the DM, so A is its owner). B tries to delete and edit A's messages on every
// path (the content RPC room.command = the socket's msg.delete / msg.edit, the agent tools delete_message and
// edit_message) and gets 403 with the message still there. A, as the DM owner, cannot delete B's DM message. B deletes
// their own message and their own agent's message. A thread with someone else's message is not deleted (epic.del).
//   bun scripts/message-delete-check.ts [http://127.0.0.1:8797]   (VB_RESOURCE=<origin>/mcp when the Worker sees another port;
//   on another port, start wrangler dev with --host 127.0.0.1:<port>)
const BASE = process.argv[2] ?? "http://127.0.0.1:8797";
const RESOURCE = process.env.VB_RESOURCE ?? `${BASE}/mcp`;
const RUN = Date.now().toString(36);
const A = `a-${RUN}@delcheck.test`;
const B = `b-${RUN}@delcheck.test`;
const REDIRECT = "http://127.0.0.1:9/cb";
let fails = 0;
const check = (ok: unknown, what: string, extra?: unknown) => {
  console.log(`${ok ? "✓" : "✗"} ${what}${ok ? "" : " " + JSON.stringify(extra ?? "")}`);
  if (!ok) fails++;
};
const b64url = (b: ArrayBuffer | Uint8Array) => Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString("base64url");
const jar = (res: Response) => res.headers.getSetCookie().map((c) => c.split(";")[0]);
async function token(email: string) {
  const reg = (await (await fetch(`${BASE}/oauth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "delete-check", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"] }) })).json()) as { client_id: string };
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const q = new URLSearchParams({ response_type: "code", client_id: reg.client_id, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: "S256", state: "s", scope: "rooms offline_access", resource: RESOURCE });
  const me = `dev_as=${encodeURIComponent(email)}`;
  const page = await fetch(`${BASE}/api/authorize/context?${q}`, { headers: { cookie: me } });
  const handle = ((await page.json()) as { handle?: string }).handle ?? "";
  const ok = await fetch(`${BASE}/authorize?${q}`, { method: "POST", headers: { cookie: [me, ...jar(page)].join("; "), "content-type": "application/x-www-form-urlencoded", origin: BASE }, body: new URLSearchParams({ handle, decision: "approve" }), redirect: "manual" });
  const code = new URL(ok.headers.get("location") ?? REDIRECT).searchParams.get("code") ?? "";
  const tok = (await (await fetch(`${BASE}/oauth/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: reg.client_id, code_verifier: verifier, resource: RESOURCE }) })).json()) as { access_token: string };
  return tok.access_token;
}
async function agent(email: string) {
  const tok = await token(email);
  let id = 0, sid = "";
  const rpc = async (method: string, params: Record<string, unknown> = {}) => {
    const r = await fetch(`${BASE}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${tok}`, ...(sid ? { "mcp-session-id": sid } : {}) }, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) });
    sid = r.headers.get("mcp-session-id") ?? sid;
    return (await r.json()) as { result?: any; error?: any };
  };
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await rpc("tools/call", { name, arguments: args });
    const text = r.result?.content?.[0]?.text;
    let out: any = null;
    try {
      out = JSON.parse(text ?? "null");
    } catch {
      out = text;
    }
    return { out, isError: !!r.result?.isError || !!r.error, raw: r };
  };
  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "delete-check", version: "1" } });
  return { tool, sid: () => sid };
}
function person(email: string) {
  const headers = { cookie: `dev_as=${encodeURIComponent(email)}`, origin: BASE };
  const api = async (path: string, body?: unknown) => {
    const r = await fetch(`${BASE}${path}`, body === undefined ? { headers } : { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: r.status, json: (await r.json().catch(() => null)) as any };
  };
  let n = 0;
  const command = async (room: string, cmd: Record<string, unknown>) => {
    const r = await api(`/api/rpc`, { jsonrpc: "2.0", id: ++n, method: "room.command", params: { room, command: cmd } });
    return r.json as { result?: unknown; error?: { code: number; message: string } };
  };
  const post = async (room: string, text: string, thread?: string) => {
    const r = await api(`/api/books/${room}/post`, { text, client_id: crypto.randomUUID(), ...(thread ? { thread } : {}) });
    return r.json?.id as number;
  };
  return { api, command, post };
}
const FORBIDDEN = -32001;
const pa = person(A), pb = person(B);
await pa.api("/api/me");
await pb.api("/api/me");
const room = (await pa.api("/api/books", { title: "delete check" })).json.id as string;
await pa.api(`/api/books/${room}/members`, { email: B });
await pb.api(`/api/books/${room}/invite`, { yes: true });
const dm = (await pa.api("/api/friends", { email: B })).json?.id as string;
check(room && dm, "room and DM made", { room, dm });

/** The message's row as a member reads it (null: gone; deleted: the tombstone). */
async function row(who: ReturnType<typeof person>, roomId: string, id: number) {
  const r = await who.api(`/api/rpc`, { jsonrpc: "2.0", id: 1, method: "messages.get", params: { room: roomId, id } });
  return r.json?.result?.item ?? null;
}
const alive = async (roomId: string, id: number) => {
  const m = await row(pa, roomId, id);
  return !!m && !m.deleted && typeof m.text === "string" && m.text.length > 0;
};

const agentA = await agent(A), agentB = await agent(B);
// A new room and a DM start with no agent on (src/delivery.ts): each person's agent sits on a machine of theirs (as a
// runner checks in, scripts/delivery-check.ts) and the person switches that machine on in both conversations.
for (const [p, a, email] of [[pa, agentA, A], [pb, agentB, B]] as const) {
  for (const roomId of [room, dm]) await a.tool("read_room", { room_id: roomId });
  const machine = "m_" + [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  await (await agent(email)).tool("claude_rooms", { machine: { id: machine, name: "check-mac", kind: "herdr" }, agents: [a.sid()] });
  for (const roomId of [room, dm]) await p.api(`/api/books/${roomId}/delivery`, { machine, on: true });
}
for (const [where, roomId] of [["room", room], ["DM", dm]] as const) {
  const aMsg = await pa.post(roomId, `A's message in the ${where}`);
  const aAgent = (await agentA.tool("post", { room_id: roomId, text: `A's agent in the ${where}` })).out?.id as number;
  check(aMsg && aAgent, `${where}: A and A's agent posted`, { aMsg, aAgent });
  for (const [label, id] of [["A's message", aMsg], ["A's agent's message", aAgent]] as const) {
    const del = await pb.command(roomId, { t: "msg.delete", id });
    check(del.error?.code === FORBIDDEN, `${where}: B deletes ${label} (msg.delete) → 403`, del);
    const edit = await pb.command(roomId, { t: "msg.edit", id, text: "hacked" });
    check(edit.error?.code === FORBIDDEN, `${where}: B edits ${label} (msg.edit) → 403`, edit);
    const tdel = await agentB.tool("delete_message", { room_id: roomId, message_id: id });
    check(tdel.out?.ok === false && tdel.out?.status === 403, `${where}: B's agent deletes ${label} (delete_message) → 403`, tdel.out);
    const tedit = await agentB.tool("edit_message", { room_id: roomId, message_id: id, text: "hacked" });
    check(tedit.out?.ok === false && tedit.out?.status === 403, `${where}: B's agent edits ${label} (edit_message) → 403`, tedit.out);
    check(await alive(roomId, id), `${where}: ${label} is still there, text unchanged`, await row(pa, roomId, id));
  }
  // A owns the DM (A opened it) and the room (A made it): still not B's messages.
  const bMsg = await pb.post(roomId, `B's message in the ${where}`);
  const ownerDel = await pa.command(roomId, { t: "msg.delete", id: bMsg });
  check(ownerDel.error?.code === FORBIDDEN, `${where}: A (the owner) deletes B's message → 403`, ownerDel);
  check(await alive(roomId, bMsg), `${where}: B's message is still there`);
  const missing = await pb.command(roomId, { t: "msg.delete", id: 99_999_999 });
  check(missing.error?.code === -32002, `${where}: deleting a message that does not exist → 404`, missing);
  // B deletes their own message and their own agent's message.
  const bAgent = (await agentB.tool("post", { room_id: roomId, text: `B's agent in the ${where}` })).out?.id as number;
  const own = await pb.command(roomId, { t: "msg.delete", id: bMsg });
  check(own.result && !own.error, `${where}: B deletes their own message`, own);
  check((await row(pa, roomId, bMsg))?.deleted, `${where}: B's message is a tombstone`);
  const ownAgent = await pb.command(roomId, { t: "msg.delete", id: bAgent });
  check(ownAgent.result && !ownAgent.error, `${where}: B deletes their own agent's message`, ownAgent);
  const bAgent2 = (await agentB.tool("post", { room_id: roomId, text: `B's agent again in the ${where}` })).out?.id as number;
  const agentOwn = await agentB.tool("delete_message", { room_id: roomId, message_id: bAgent2 });
  check(agentOwn.out?.ok === true, `${where}: B's agent deletes its own message (delete_message)`, agentOwn.out);
}

// A thread with someone else's message: epic.del (a crafted client; the app sends it only to undo a new thread).
const epic = "d0d0" + RUN.slice(-4).padStart(4, "0").replace(/[^0-9a-f]/g, "0");
const made = await pb.command(room, { t: "epic", title: "delete check thread", id: epic });
check(!made.error, "B opens a thread", made);
const inThread = await pa.post(room, "A in B's thread", epic);
const tdel = await pb.command(room, { t: "epic.del", id: epic });
check(tdel.error?.code === FORBIDDEN, "B deletes the thread with A's message (epic.del) → 403", tdel);
check(await alive(room, inThread), "A's message in the thread is still there");

console.log(fails ? `\n${fails} failed` : "\nall passed");
process.exit(fails ? 1 : 0);
