import { encodeCall } from "../shared/jsonRpc";
import { slide, type Window } from "./mcpCap";
import { DurableObject } from "cloudflare:workers";
import type { Env } from "./index";
import { PersonEventSchemas, type PersonEvent } from "../shared/person";
import { SESSION_ENDED, socketUntil, UNTIL_TAG } from "../shared/sessionEnd";
import * as z from "zod/mini";
import { type Announced, type ContactPresence, isOnline, planPresence } from "./presence";
import { applyLiveSessions, expireRoomListeners, markMachineDown, type HubSocket } from "./agentPresence";
import { applyRunnerReport, desiredFor, killFor, parseReport } from "./desiredState";
import { machineBack, settleSwitches } from "./switchSettle";
import { startLine } from "../shared/presenceLine";
import type { Lang } from "./lang";
import { MeFlights } from "./meFlights";
import { putKind } from "./meKeep";

/** The app's sockets (/ws-me) carry this tag besides their wire: presence counts only them, never a CLI hub. */
const APP = "app";
/** A CLI hub that keeps room replicas (cli/hubReplica.ts) asks for the room events too (/mcp?rooms=1): its socket
 *  carries this tag. It gets the content-free {t:"room"} events, never the live ones, and is never presence. */
const HUB = "hub";
const KEEP_ME_CACHE = "x-person-keep-me-cache";
/** The poke says only room activity changed (a message, an unread, a read): see ME_PEOPLE_AT. */
const ME_ACTIVITY = "x-person-me-activity";
export const ME_CACHE_LANGUAGE = "x-me-language";
/** On a /me miss after an activity poke: when the kept structure (`people`, each room's `members`) was read from D1.
 *  The 404's body is the kept answer, whose structure /api/me reuses instead of its costliest queries (src/meKeep.ts,
 *  src/services.ts meFor). On a PUT: the age of the structure it carries. */
export const ME_PEOPLE_AT = "x-me-people-at";
/** The longest a reused `people` list lives, the same as a whole cached answer. */
const ME_TTL = 5 * 60e3;
/** The longest a /api/me miss waits for the read already in flight for its generation (src/meFlights.ts). */
const ME_FLIGHT_MS = 3_000;
/** The structure generation (src/meKeep.ts): bumped by a poke that may change who is in your rooms. */
export const ME_PGEN = "x-pgen";
/** stale: an activity poke came after it. Then it is no hit, but its structure (read at peopleAt) stays usable.
 *  gen: the generation it was read at, so an older read never replaces it (src/meKeep.ts putKind). */
type MeCache = { body: string; at: number; lang?: Lang; stale?: true; peopleAt?: number; gen?: number };
/** The app's own socket: /realtime, and /ws-me, its old name (older tabs). */
export const isAppSocketPath = (path: string) => path === "/realtime" || path === "/ws-me";
/** How many room events the Person DO keeps for /ws-me?since= (the ws-me data flow). */
export const ROOM_LOG = 200;
type RoomLogEvent = Extract<PersonEvent, { t: "room" }>;
const logKey = (seq: number) => `e:${String(seq).padStart(15, "0")}`;
/** The Worker's header on an app socket's upgrade: when the browser session ends (ms, src/auth.ts sessionUntil). */
export const SESSION_UNTIL = "x-session-until";
/** A CLI hub's socket carries `m:<machine id>` (src/agent.ts checks that the machine is the person's). */
const MACHINE_TAG = "m:";
const machineOf = (tags: string[]) => tags.find((t) => t.startsWith(MACHINE_TAG))?.slice(MACHINE_TAG.length);
/** One contact's state, sent from their Person DO to yours (POST /presence). `reply`: an answer to your own news. */
const PresenceNotice = z.object({ email: z.string(), online: z.boolean(), at: z.number(), reply: z.optional(z.boolean()) });

/** One per person (idFromName(email)): the app's push channel for what lives outside an open room (the rail's unread
 * dots and ✻, "esperando você", the room's Claudes and sandboxes). Sockets hibernate; a poke tells every open tab
 * "this changed, fetch it once" ({t:"me"} → /api/me, {t:"agents", book} → that room's /api/books/:id/agents).
 * It also keeps the last /api/me answer: served from here (no D1) until a poke marks it stale, or 5 min.
 * Presence: it tells the Person DOs of your DM contacts when your app opens or closes (src/presence.ts), keeps theirs
 * (`p:<email>`) and sends them to your app as {t:"presence"}: the full list when a socket opens, then each change. */
/** How often a machine's runner reports may run the settle (src/switchSettle.ts), for its relaunches. */
const SETTLE_EVERY = 30_000;

export class Person extends DurableObject<Env> {
  /** When each machine's reports last ran the settle (in memory: a woken object settles at the next report). */
  private settledAt = new Map<string, number>();
  private mcpWindow: Window | undefined;
  private meFlights = new MeFlights(ME_FLIGHT_MS);
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // The CLI hub's keepalive (every 45s): answered without waking the object, so an idle socket stays free.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }
  async fetch(req: Request) {
    if (req.headers.get("upgrade") === "websocket") {
      const url = new URL(req.url);
      const [client, server] = Object.values(new WebSocketPair());
      const app = isAppSocketPath(url.pathname);
      const machine = app ? null : req.headers.get("x-hub-machine");
      if (app) {
        const until = Number(req.headers.get(SESSION_UNTIL));
        await this.openAppSocket(server, url, until > 0 ? until : null);
        await this.appOpened(server, req.headers.get("x-person"));
      } else {
        const rooms = !!machine && req.headers.get("x-hub-rooms") === "1";
        this.ctx.acceptWebSocket(server, [socketWire(url), ...(machine ? [`${MACHINE_TAG}${machine}`, `at:${Date.now()}`] : []), ...(rooms ? [HUB] : [])]);
        if (machine) await this.rememberEmail(req.headers.get("x-person"));
      }
      return new Response(null, { status: 101, webSocket: client });
    }
    const url = new URL(req.url);
    const path = url.pathname;
    // The person's /mcp calls in the last 60 s, reported in batches by every isolate (src/mcpCap.ts). Memory only: an
    // evicted object starts over, which is fine for a cap.
    if (path === "/mcp-count" && req.method === "POST") {
      const r = slide(this.mcpWindow, Date.now(), Math.max(1, Math.min(100, Number(new URL(req.url).searchParams.get("n")) || 1)));
      this.mcpWindow = r.w;
      return Response.json({ over: r.over });
    }
    // The machines' hub sockets, for the app's list (src/agentPresence.ts machineDown).
    if (path === "/hubs") return Response.json(this.hubSockets());
    if (path === "/events") return Response.json(await this.eventsAfter(Math.max(0, Number(new URL(req.url).searchParams.get("since")) || 0)));
    if (path === "/presence" && req.method === "POST") {
      const notice = PresenceNotice.safeParse(await req.json().catch(() => null));
      if (notice.success) await this.contactPresence(notice.data);
      return new Response(null, { status: 204 });
    }
    if (path === "/me") {
      // gen: bumped on invalidation, so an answer computed before a change never lands after it.
      if (req.method === "PUT") {
        const body = await req.text();
        const gen = (await this.ctx.storage.get<number>("gen")) ?? 0;
        const pgen = (await this.ctx.storage.get<number>("pgen")) ?? 0;
        const lang = req.headers.get(ME_CACHE_LANGUAGE);
        const readGen = Number(req.headers.get("x-gen"));
        const readPgen = req.headers.get(ME_PGEN);
        // The misses that waited for this read get it, even if a poke came since: they asked before that poke too.
        this.meFlights.land(readGen, { body, lang: lang === "pt" || lang === "en" ? lang : null });
        const kind = putKind(
          { gen: readGen, pgen: readPgen === null || readPgen === "" ? null : Number(readPgen) },
          { gen, pgen },
          await this.ctx.storage.get<MeCache>("me"),
        );
        if (kind !== "drop") {
          const now = Date.now();
          const peopleAt = Number(req.headers.get(ME_PEOPLE_AT));
          await this.ctx.storage.put<MeCache>("me", {
            body,
            at: now,
            ...(lang === "pt" || lang === "en" ? { lang } : {}),
            peopleAt: peopleAt > 0 && peopleAt <= now ? peopleAt : now,
            gen: readGen,
            ...(kind === "structure" ? { stale: true as const } : {}),
          });
        }
        return new Response(null, { status: 204 });
      }
      const gen = (await this.ctx.storage.get<number>("gen")) ?? 0;
      const pgen = String((await this.ctx.storage.get<number>("pgen")) ?? 0);
      let me = await this.ctx.storage.get<MeCache>("me");
      // The generation rides on hits too: a hit the Worker can't use (written by an older deploy, off today's schema) is
      // recomputed and replaced under the same race guard, instead of costing D1 reads until it expires.
      const hit = (body: string, lang: string | null | undefined) =>
        new Response(body, { headers: { "content-type": "application/json", "x-gen": String(gen), ...(lang ? { [ME_CACHE_LANGUAGE]: lang } : {}) } });
      let now = Date.now();
      if (me && !me.stale && now - me.at < ME_TTL) return hit(me.body, me.lang);
      // A miss while another request already reads D1 for this generation: wait for its answer (src/meFlights.ts).
      const flight = this.meFlights.join(gen, now);
      if (flight) {
        const answer = await flight;
        if (answer) return hit(answer.body, answer.lang);
        me = await this.ctx.storage.get<MeCache>("me");
        now = Date.now();
      }
      // A miss after activity pokes only: who is in your rooms did not change, so the 404 carries the kept answer for
      // its structure (src/meKeep.ts).
      const peopleAt = me?.stale ? (me.peopleAt ?? me.at) : 0;
      if (me && now - peopleAt < ME_TTL)
        return new Response(me.body, { status: 404, headers: { "content-type": "application/json", "x-gen": String(gen), [ME_PGEN]: pgen, [ME_PEOPLE_AT]: String(peopleAt) } });
      return new Response(null, { status: 404, headers: { "x-gen": String(gen), [ME_PGEN]: pgen } });
    }
    const body = await req.text();
    // A Book's data flow outbox (pokeBatch): its events, in order, in one call.
    if (body.startsWith("[")) {
      let events: unknown[] = [];
      try { events = JSON.parse(body) as unknown[]; } catch {}
      for (const event of events)
        if (event && typeof event === "object") await this.deliver(JSON.stringify(event)).catch((e) => console.error("person deliver", String(e)));
    } else {
      const keepMeCache =
        url.hostname === "person" &&
        path === "/poke" &&
        req.method === "POST" &&
        body === '{"t":"me"}' &&
        req.headers.get(KEEP_ME_CACHE) === "1";
      await this.deliver(body, keepMeCache, req.headers.get(ME_ACTIVITY) === "1");
    }
    return new Response(null, { status: 204 });
  }
  /** One poke: logged when it is a room event, then sent to the sockets. */
  private async deliver(raw: string, keepMeCache = false, activity = false) {
    this.closeEnded();
    let msg = raw;
    // A room's message event (the ws-me data flow): numbered, kept for /realtime?since=, and sent to the app only.
    // A live event is neither numbered nor kept.
    const room = msg.includes('"t":"room"') || msg.startsWith('{"t":"live"');
    if (msg.includes('"t":"room"') && !msg.startsWith('{"t":"live"')) msg = await this.logRoomEvent(msg);
    // A change of the person's agents (a switch, an agent added, renamed or removed, a listener): each machine's hub
    // gets its desired list again (src/desiredState.ts), so its runner opens and closes what the server says.
    if (msg.includes('"t":"agents"')) this.ctx.waitUntil(this.pushDesired());
    if (!keepMeCache && msg.includes('"t":"me"')) { // stale: the next /api/me reads D1
      // A new message ({t:"me", msg:1}) or an unread/read (an activity poke) changes the rooms and the waits, never who
      // shares a room with you: the answer is kept, marked stale, so the next /api/me reuses its `people`. Any other
      // poke (a join, a leave, a profile) drops it.
      if (activity || isMessagePoke(msg)) {
        const me = await this.ctx.storage.get<MeCache>("me");
        if (me && !me.stale) await this.ctx.storage.put<MeCache>("me", { ...me, stale: true });
      } else {
        // A read in flight now must not keep its structure either (src/meKeep.ts putKind).
        await this.ctx.storage.delete("me");
        await this.ctx.storage.put("pgen", ((await this.ctx.storage.get<number>("pgen")) ?? 0) + 1);
      }
      await this.ctx.storage.put("gen", ((await this.ctx.storage.get<number>("gen")) ?? 0) + 1);
    }
    let rpc: string | undefined;
    // A room event (not a live one) also goes to the hubs that keep replicas; {t:"wake"} (a message's wake set after
    // the router) is for the CLI hubs only.
    const hubsOnly = msg.startsWith('{"t":"wake"');
    const sockets = !room ? this.ctx.getWebSockets().filter((x) => !hubsOnly || !!machineOf(this.ctx.getTags(x))) : msg.startsWith('{"t":"live"') ? this.ctx.getWebSockets(APP) : [...this.ctx.getWebSockets(APP), ...this.ctx.getWebSockets(HUB)];
    for (const ws of sockets)
      try { ws.send(this.ctx.getTags(ws)[0] === "jsonrpc" ? (rpc ??= encodeCall(JSON.parse(msg) as PersonEvent)) : msg); } catch {}
  }
  /** The ws-me data flow's log: the newest ROOM_LOG room events, `e:<seq>`, so a socket that comes back with
   *  ?since=<seq> gets what it missed. The answer is the event with its seq. */
  private async logRoomEvent(raw: string) {
    const parsed = PersonEventSchemas.room.safeParse(JSON.parse(raw));
    if (!parsed.success) return raw;
    const seq = ((await this.ctx.storage.get<number>("seq")) ?? 0) + 1;
    const event = { ...parsed.data, seq };
    const old = seq - ROOM_LOG;
    await this.ctx.storage.put({ seq, [logKey(seq)]: event });
    if (old > 0) await this.ctx.storage.delete(logKey(old));
    return JSON.stringify(event);
  }
  /** An app socket opens. The catch-up goes first, and nothing else runs in between: the log read, the accept and its
   *  sends are one step, so a room event that comes now lands after them, never between or twice (the app also drops
   *  a seq it has). Without since: {t:"seq"}, where the log is now. */
  async openAppSocket(server: WebSocket, url: URL, until: number | null = null) {
    const since = url.searchParams.get("since");
    await this.ctx.blockConcurrencyWhile(async () => {
      const after = since !== null && /^\d{1,15}$/.test(since) ? await this.eventsAfter(Number(since)) : null;
      const seq = (await this.ctx.storage.get<number>("seq")) ?? 0;
      this.ctx.acceptWebSocket(server, [socketWire(url), APP, ...(until ? [`${UNTIL_TAG}${until}`] : [])]);
      const send = (event: PersonEvent) => { try { server.send(encodeCall(event)); } catch {} };
      // The old name (/ws-me) is the app without the data flow: it gets none of this.
      if (url.pathname !== "/realtime") return;
      if (!after) send({ t: "seq", seq });
      else if (after.reset) send({ t: "resync", seq: after.seq });
      else for (const event of after.events) send(event);
    });
  }
  /** The log after `since` (also the content API's events.since). reset: the log no longer has them all, or `since`
   *  is from the future (a reset DO). */
  async eventsAfter(since: number): Promise<{ events: RoomLogEvent[]; seq: number; reset: boolean }> {
    const seq = (await this.ctx.storage.get<number>("seq")) ?? 0;
    if (since === seq) return { events: [], seq, reset: false };
    if (since > seq || seq - since > ROOM_LOG) return { events: [], seq, reset: true };
    const kept = await this.ctx.storage.list<RoomLogEvent>({ start: logKey(since + 1), end: logKey(seq + 1) });
    if (kept.size !== seq - since) return { events: [], seq, reset: true };
    return { events: [...kept.values()], seq, reset: false };
  }
  /** The app only listens. A CLI hub sends its machine's live sessions when they change ({t:"sessions", ids}), asks for
   *  its machine's desired list when its socket opens ({t:"desired?"}), and relays its runner's report ({t:"runner"}). */
  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const machine = machineOf(this.ctx.getTags(ws));
    if (!machine || typeof raw !== "string" || raw.length > 50_000) return;
    let m: unknown;
    try { m = JSON.parse(raw); } catch { return; }
    const msg = m as { t?: unknown; ids?: unknown; report?: unknown; listeners?: unknown };
    const email = await this.ctx.storage.get<string>("email");
    if (!email) return;
    if (msg?.t === "sessions") {
      // A Claude that exited ends its agent; a switch whose agent ran and ended goes off (src/switchSettle.ts), and the
      // machine's runner gets its desired list without it.
      if (await applyLiveSessions(this.env.DB, email, machine, msg.ids).catch(() => 0)) {
        await this.pokeAgents();
        await this.sendDesired(email, machine, this.ctx.getWebSockets(`${MACHINE_TAG}${machine}`));
      }
    } else if (msg?.t === "listeners-stopped" && Array.isArray(msg.listeners)) {
      const stops = await expireRoomListeners(this.env.DB, email, machine, msg.listeners);
      const rooms = [...new Set(stops.map((s) => s.book))];
      await Promise.all(rooms.map((book) => pokeRoom(this.env, book, { t: "agents", book })));
      await Promise.all(stops.map((s) => listenLine(this.env, s.agent, email, s.book, false)));
      if (rooms.length) await this.sendDesired(email, machine, this.ctx.getWebSockets(`${MACHINE_TAG}${machine}`));
    } else if (msg?.t === "desired?") {
      // The hub's socket opened: a machine that was away (it slept) starts its agents' stages again (src/switchSettle.ts).
      if (await machineBack(this.env.DB, email, machine).catch((e) => (console.error("rearm", String(e)), 0))) await this.pokeAgents();
      await this.sendDesired(email, machine, [ws]);
    }
    else if (msg?.t === "runner") {
      const report = parseReport(msg.report);
      if (report && (await applyRunnerReport(this.env.DB, email, machine, report).catch((e) => (console.error("runner report", String(e)), false)))) {
        await this.pokeAgents();
        // A removed agent reported killed leaves the kill list: the hub gets the list without it. One it gave up on
        // stays (its switch is its person's intent): the settle relaunches it later (src/switchSettle.ts).
        if (report.agents.some((a) => a.state === "killed")) await this.sendDesired(email, machine, [ws]);
      }
      // The runner reports on each pass: at most every SETTLE_EVERY, the settle relaunches the agents due (retry_at)
      // even when no app reads the room's agents.
      const last = this.settledAt.get(machine) ?? 0;
      if (Date.now() - last >= SETTLE_EVERY) {
        this.settledAt.set(machine, Date.now());
        if (await settleSwitches(this.env.DB, { email, machine }, Date.now(), { via: "hub" }).catch((e) => (console.error("settle", String(e)), 0))) await this.pokeAgents();
      }
    }
  }
  /** Each machine's hub sockets get that machine's desired list (src/desiredState.ts). */
  private async pushDesired() {
    const email = await this.ctx.storage.get<string>("email");
    if (!email) return;
    const byMachine = new Map<string, WebSocket[]>();
    for (const ws of this.ctx.getWebSockets()) {
      const machine = machineOf(this.ctx.getTags(ws));
      if (machine) byMachine.set(machine, [...(byMachine.get(machine) ?? []), ws]);
    }
    for (const [machine, sockets] of byMachine) await this.sendDesired(email, machine, sockets);
  }
  private async sendDesired(email: string, machine: string, sockets: WebSocket[]) {
    let agents, kill;
    try {
      // First the switches of this machine whose agent does not listen past its time limit get their status, and the ones
      // due are relaunched (src/switchSettle.ts).
      if (await settleSwitches(this.env.DB, { email, machine }, Date.now(), { via: "hub" }).catch((e) => (console.error("settle", String(e)), 0))) await this.pokeAgents();
      [agents, kill] = await Promise.all([desiredFor(this.env.DB, email, machine), killFor(this.env.DB, email, machine)]);
    } catch (e) {
      console.error("desired", String(e));
      return;
    }
    // kill: the removed agents whose process tree the runner kills at once (an older hub or runner ignores it).
    const event = { t: "desired", machine, agents, kill, at: Date.now() } satisfies PersonEvent;
    for (const ws of sockets)
      try { ws.send(this.ctx.getTags(ws)[0] === "jsonrpc" ? encodeCall(event) : JSON.stringify(event)); } catch {}
  }
  async webSocketClose(ws: WebSocket) {
    try { ws.close(); } catch {}
    const tags = this.ctx.getTags(ws);
    if (tags.includes(APP)) await this.applyPresence("close", this.appSockets(ws));
    // The machine's last hub socket closed: its agents are down.
    const machine = machineOf(tags);
    if (machine && !this.ctx.getWebSockets(`${MACHINE_TAG}${machine}`).some((x) => x !== ws)) {
      const email = await this.ctx.storage.get<string>("email");
      if (email && (await markMachineDown(this.env.DB, email, machine).catch(() => 0))) await this.pokeAgents();
    }
  }
  private hubSockets(): HubSocket[] {
    return this.ctx.getWebSockets().flatMap((ws) => {
      const tags = this.ctx.getTags(ws);
      const machine = machineOf(tags);
      if (!machine) return [];
      const at = Number(tags.find((t) => t.startsWith("at:"))?.slice(3)) || null;
      return [{ machine, pongAt: this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? null, openedAt: at }];
    });
  }
  private async rememberEmail(person: string | null) {
    const email = person?.toLowerCase();
    if (email && (await this.ctx.storage.get<string>("email")) !== email) await this.ctx.storage.put("email", email);
  }
  /** The person's open apps refetch their rooms' agents. */
  private async pokeAgents() {
    const event = encodeCall({ t: "agents", book: "*" } satisfies PersonEvent);
    for (const ws of this.ctx.getWebSockets(APP)) try { ws.send(event); } catch {}
  }
  async webSocketError(ws: WebSocket) { await this.webSocketClose(ws); }
  /** The end of the grace period, or the periodic refresh while online. */
  async alarm() {
    this.closeEnded();
    await this.applyPresence("alarm", this.appSockets());
  }
  /** App sockets whose browser session ended (30 days after sign-in, src/auth.ts) close with SESSION_ENDED: the
   *  upgrade checked the session once, and a socket must not outlive it. Runs before each delivery and presence alarm. */
  private closeEnded() {
    const now = Date.now();
    // webSocketClose (when the app answers the close) updates presence, as for any other close.
    for (const ws of this.ctx.getWebSockets(APP)) {
      const until = socketUntil(this.ctx.getTags(ws));
      if (until !== null && until <= now) try { ws.close(SESSION_ENDED, "session ended"); } catch {}
    }
  }

  /** The open app sockets, without the one that is closing now. */
  private appSockets(closing?: WebSocket) {
    return this.ctx.getWebSockets(APP).filter((ws) => ws !== closing).length;
  }
  private async appOpened(ws: WebSocket, person: string | null) {
    const email = person?.toLowerCase();
    if (email && (await this.ctx.storage.get<string>("email")) !== email) await this.ctx.storage.put("email", email);
    // The new tab's first presence: everything this DO knows about the contacts, a stale "online" read as offline.
    const now = Date.now();
    const known = await this.ctx.storage.list<ContactPresence>({ prefix: "p:", limit: 500 });
    const people = [...known].map(([key, state]) => ({ email: key.slice(2), online: isOnline(state, now) }));
    try { ws.send(encodeCall({ t: "presence", people, all: 1 } satisfies PersonEvent)); } catch {}
    // The contacts hear about it off the upgrade's path.
    this.ctx.waitUntil(this.applyPresence("open", this.appSockets()));
  }
  private async applyPresence(event: "open" | "close" | "alarm", sockets: number) {
    const announced = await this.ctx.storage.get<Announced>("announced");
    const plan = planPresence(event, sockets, announced, Date.now());
    if (plan.alarm === null) await this.ctx.storage.deleteAlarm();
    else if (plan.alarm !== undefined) await this.ctx.storage.setAlarm(plan.alarm);
    if (plan.announce !== undefined) await this.announce(plan.announce);
  }
  /** Tell your DM contacts' Person DOs. The grace period coalesces flaps: a reload or a drop under 30 s sends nothing. */
  private async announce(online: boolean) {
    const email = await this.ctx.storage.get<string>("email");
    if (!email) return;
    const at = Date.now();
    await this.ctx.storage.put("announced", { online, at } satisfies Announced);
    await sendPresence(this.env, await dmContacts(this.env, email), { email, online, at });
  }
  /** A contact's news: keep it, show it on the open app sockets, and answer a contact this DO did not know yet
   *  with its own state (a new DM learns both dots without a wait for the next change). */
  private async contactPresence(notice: z.infer<typeof PresenceNotice>) {
    const contact = notice.email.toLowerCase();
    const key = `p:${contact}`;
    const before = await this.ctx.storage.get<ContactPresence>(key);
    if (before && before.at > notice.at) return; // an older message that came late
    await this.ctx.storage.put(key, { online: notice.online, at: notice.at } satisfies ContactPresence);
    const event = encodeCall({ t: "presence", people: [{ email: contact, online: isOnline(notice, Date.now()) }] } satisfies PersonEvent);
    for (const ws of this.ctx.getWebSockets(APP)) try { ws.send(event); } catch {}
    if (before || notice.reply) return;
    const [mine, announced] = await Promise.all([this.ctx.storage.get<string>("email"), this.ctx.storage.get<Announced>("announced")]);
    if (mine && mine !== contact && announced?.online && this.appSockets() > 0)
      await sendPresence(this.env, [contact], { email: mine, online: true, at: announced.at, reply: true });
  }
}

/** The people you share a DM with that has a message: the same people whose DM list shows you (/api/me), and the
 *  only ones who get your presence. One D1 read, only on a transition. */
export async function dmContacts(env: Pick<Env, "DB">, email: string) {
  const r = await env.DB.prepare(
    `SELECT DISTINCT p.email FROM members m JOIN books b ON b.id = m.book_id AND b.dm IS NOT NULL AND b.last_msg_id IS NOT NULL
       JOIN members p ON p.book_id = b.id AND p.email != m.email WHERE m.email = ? LIMIT 200`,
  ).bind(email.toLowerCase()).all<{ email: string }>();
  return r.results.map((x) => x.email);
}
function sendPresence(env: Pick<Env, "PEOPLE">, emails: string[], notice: z.infer<typeof PresenceNotice>) {
  const body = JSON.stringify(notice);
  return Promise.all(
    emails.map((e) =>
      env.PEOPLE.get(env.PEOPLE.idFromName(e.toLowerCase())).fetch("https://person/presence", { method: "POST", body }).catch(() => {}),
    ),
  );
}

/** The format a socket gets. The app (/ws-me) and a CLI hub from 1.6.21 (/mcp?wire=jsonrpc) get JSON-RPC
 * notifications. An older CLI hub (/mcp) gets the tagged JSON that it reads. */
export function socketWire(url: URL): "jsonrpc" | "tagged" {
  return isAppSocketPath(url.pathname) || url.searchParams.get("wire") === "jsonrpc" ? "jsonrpc" : "tagged";
}

/** A {t:"me"} poke for a new message (msg:1): only room activity changed. */
function isMessagePoke(raw: string) {
  try {
    const event = JSON.parse(raw) as { t?: unknown; msg?: unknown };
    return event.t === "me" && event.msg === 1;
  } catch {
    return false;
  }
}

/** Tell these people's open apps that something changed. Fire and forget, ≤50 people per call.
 *  `activity`: a {t:"me"} poke for an unread or a read only (waits, counts): /api/me keeps the people you share rooms
 *  with (ME_PEOPLE_AT). */
export function poke(
  env: Env,
  emails: Iterable<string>,
  msg: PersonEvent,
  { keepMeCache = false, activity = false }: { keepMeCache?: boolean; activity?: boolean } = {},
) {
  const body = JSON.stringify(msg);
  const headers: Record<string, string> | undefined = keepMeCache ? { [KEEP_ME_CACHE]: "1" } : activity ? { [ME_ACTIVITY]: "1" } : undefined;
  return Promise.all(
    [...new Set(emails)].slice(0, 50).map((e) =>
      env.PEOPLE.get(env.PEOPLE.idFromName(e.toLowerCase())).fetch("https://person/poke", { method: "POST", body, headers }).catch(() => {}),
    ),
  );
}
/** A Book's data flow outbox for one person: its events, in order, in one Person call (src/book.ts enqueue). */
export function pokeBatch(env: Env, email: string, events: PersonEvent[]) {
  if (!events.length) return Promise.resolve();
  // Fire and forget: a failed call (or a missing binding) never breaks the room.
  return Promise.resolve()
    .then(() => env.PEOPLE.get(env.PEOPLE.idFromName(email.toLowerCase())).fetch("https://person/poke", { method: "POST", body: JSON.stringify(events) }))
    .then(() => {}, () => {});
}
/** Everyone in a room. */
export async function pokeRoom(env: Env, bookId: string, msg: PersonEvent) {
  const r = await env.DB.prepare(`SELECT email FROM members WHERE book_id = ?`).bind(bookId).all<{ email: string }>();
  return poke(env, r.results.map((x) => x.email), msg);
}

/** This person and everyone they share a room with, DMs included (one D1 query, ≤200 people): a changed picture
 * reaches the other people's rails, DM lists and room skeletons, which carry its version from their own /api/me. */
export async function pokeRoommates(env: Env, email: string, msg: PersonEvent) {
  const me = email.toLowerCase();
  const r = await env.DB.prepare(
    `SELECT DISTINCT y.email FROM members x JOIN members y ON y.book_id = x.book_id WHERE x.email = ? AND y.email != x.email LIMIT 200`,
  ).bind(me).all<{ email: string }>();
  const all = [me, ...r.results.map((x) => x.email)];
  const parts = [];
  for (let i = 0; i < all.length; i += 50) parts.push(poke(env, all.slice(i, i + 50), msg));
  return Promise.all(parts);
}

/** How recent a listener's last call must be to count as listening: the CLI's hub checks in at least every 10 min
 * (a long-poll listener every 50s). */
export const LISTEN_FRESH = 12 * 60_000;
/** A listener's long-poll call: presence for the room's Pessoas. Its first call after a gap (started listening) pokes
 * the room's apps so "ouvindo" and "Abrindo seu Claude…" update without polling, and, when the agent was gone, posts
 * the room's "started listening" line. */
export async function markListening(env: Env, agent: string, email: string, room: string, seen = false) {
  const now = Date.now();
  const was = await env.DB.prepare(`SELECT listening_at, listen_room FROM agents WHERE id = ?`).bind(agent).first<{ listening_at: number | null; listen_room: string | null }>();
  await env.DB.prepare(`UPDATE agents SET listening_at = ?, listen_room = ?${seen ? ", seen_at = ?1" : ""} WHERE id = ?`).bind(now, room || null, agent).run();
  if (room) {
    const previous = await env.DB.prepare(`SELECT listening_at FROM agent_listeners WHERE agent = ? AND book_id = ?`)
      .bind(agent, room).first<{ listening_at: number }>();
    await env.DB.prepare(`INSERT INTO agent_listeners (agent, book_id, listening_at) VALUES (?, ?, ?)
      ON CONFLICT(agent, book_id) DO UPDATE SET listening_at = max(listening_at, excluded.listening_at)`).bind(agent, room, now).run();
    // The chat's "started listening" line only for an agent that was gone (shared/presenceLine.ts startLine), not for
    // a Claude that listens again after it worked on a message (no stop came: its Claude lived).
    if (!previous || now - previous.listening_at > LISTEN_FRESH)
      await Promise.all([
        pokeRoom(env, room, { t: "agents", book: room }),
        startLine(previous?.listening_at ?? null, now) && listenLine(env, agent, email, room, true),
      ]);
  } else if (!was?.listening_at || now - was.listening_at > LISTEN_FRESH || was.listen_room) {
    await poke(env, [email], { t: "agents", book: "*" });
  }
}

/** An agent started or stopped listening to a room: the room's presence line (src/book.ts presenceLine), with the
 *  agent's @name there (room_agents), or "agent" for a session with no agent in the room. Never fails. */
async function listenLine(env: Env, agent: string, email: string, room: string, on: boolean) {
  try {
    const row = await env.DB.prepare(
      `SELECT ra.name FROM room_agents ra JOIN agents e ON e.id = ra.agent_id
       WHERE ra.book_id = ? AND ra.email = ? AND e.conn_id = ? AND ra.removed_at IS NULL LIMIT 1`,
    ).bind(room, email, agent).first<{ name: string }>();
    await env.BOOK.get(env.BOOK.idFromName(room)).presenceLine(room, { t: "listen", email, agent: row?.name || "agent", on });
  } catch (e) {
    console.error("presence line", String(e));
  }
}
