// Native notifications for the iOS app: Apple Push Notification service (APNs), HTTP/2 provider API with token
// authentication. Pure Web Crypto, no deps (like src/fcm.ts). Device tokens are in D1 apns_tokens. Apple makes a key for
// one environment, so each environment has its own pair of secrets; without a pair, nothing is sent to its devices.
// APNs speaks only HTTP/2: local workerd cannot reach it (docs/workflow.md).
import * as z from "zod/mini";
import { b64url, eachLimited, pemToPkcs8, utf8 } from "./fcm";
import type { Env } from "./index";
import type { Push } from "./webpush";

/** The iOS app (decocms/chat-ios): its bundle id is the push topic, its team signs the provider token. */
export const IOS_BUNDLE_ID = "cx.deco.ios";
export const IOS_TEAM_ID = "V8H62PWVV9";
const TTL_S = 4 * 3600; // like web push

type KeyEnv = Partial<Pick<Env, "APNS_KEY" | "APNS_KEY_ID" | "APNS_SANDBOX_KEY" | "APNS_SANDBOX_KEY_ID">>;
/** `sandbox`: a build that Xcode installed. `production`: TestFlight and the App Store. */
export type ApnsEnvironment = "production" | "sandbox";
const HOST: Record<ApnsEnvironment, string> = { production: "api.push.apple.com", sandbox: "api.sandbox.push.apple.com" };
type Key = { pem: string; id: string };

function apnsKey(env: KeyEnv, environment: ApnsEnvironment): Key | null {
  const [pem, id] = environment === "sandbox" ? [env.APNS_SANDBOX_KEY, env.APNS_SANDBOX_KEY_ID] : [env.APNS_KEY, env.APNS_KEY_ID];
  return pem?.includes("BEGIN PRIVATE KEY") && id?.trim() ? { pem, id: id.trim() } : null;
}
/** The environments that the server can send to. */
export const apnsOn = (env: KeyEnv) => ({ production: apnsKey(env, "production") !== null, sandbox: apnsKey(env, "sandbox") !== null });

/** The provider token: a JWT (ES256) that Apple accepts for 1 hour. */
export async function providerJwt(key: Key, nowS: number): Promise<string> {
  const k = await crypto.subtle.importKey("pkcs8", pemToPkcs8(key.pem), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = b64url(utf8(JSON.stringify({ alg: "ES256", kid: key.id })));
  const body = b64url(utf8(JSON.stringify({ iss: IOS_TEAM_ID, iat: nowS })));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, utf8(`${head}.${body}`)));
  return `${head}.${body}.${b64url(sig)}`;
}

// Apple refuses a connection that gets a new provider token more than once in 20 minutes, and Cloudflare can share a
// connection between isolates (each room is a Durable Object). So all of them use one token, through KV, for 50 minutes.
const TOKEN_MS = 50 * 60_000;
type Token = { jwt: string; until: number };
const cached = new Map<string, { token: Promise<Token>; until: number }>();
export const forgetApnsTokens = () => cached.clear();

async function sharedToken(env: Env, key: Key, name: string): Promise<Token> {
  const shared = await env.OAUTH_KV.get<Token>(name, "json").catch(() => null);
  if (shared && shared.until > Date.now()) return shared;
  const fresh = { jwt: await providerJwt(key, Math.floor(Date.now() / 1000)), until: Date.now() + TOKEN_MS };
  await env.OAUTH_KV.put(name, JSON.stringify(fresh), { expirationTtl: TOKEN_MS / 1000 }).catch((e) => console.error("apns token kv", String(e)));
  return fresh;
}

async function providerToken(env: Env, key: Key): Promise<string> {
  // The name changes with the key, so a new secret gets a new token.
  const digest = await crypto.subtle.digest("SHA-256", utf8(`${key.id}\n${key.pem}`));
  const name = `apns-jwt:${b64url(new Uint8Array(digest))}`;
  let entry = cached.get(name);
  if (!entry || entry.until <= Date.now()) {
    // In the map before the first await: pushes at the same time wait for the same token.
    const mine = (entry = { token: sharedToken(env, key, name), until: Date.now() + TOKEN_MS });
    cached.set(name, mine);
    mine.token.then((t) => void (mine.until = t.until), () => cached.delete(name));
  }
  return (await entry.token).jwt;
}

/** The notification for one device. iOS shows `aps` itself; the app opens `book`, `thread` and `msg` (absent on the
 *  test push, like in src/fcm.ts). `badge` is the red number; left out, the icon keeps its number. */
export function apnsPayload(p: Push, badge?: number) {
  return {
    aps: {
      alert: { title: p.title.slice(0, 120), body: p.body.slice(0, 240) },
      sound: "default",
      "thread-id": p.tag,
      ...(badge === undefined ? {} : { badge }),
    },
    url: p.url,
    tag: p.tag,
    ...(p.book ? { book: p.book } : {}),
    ...(p.thread ? { thread: p.thread } : {}),
    ...(p.msg === undefined ? {} : { msg: p.msg }),
  };
}

/** The devices of one person that a push goes to (the newest ones), and the requests of one push in all. */
export const APNS_DEVICES_PER_PUSH = 5;
export const APNS_MAX_PER_PUSH = 200;
const CONCURRENCY = 6; // a Worker keeps at most 6 connections open

/** The red number of each of these people: NEEDS_YOU_SQL (src/rooms.ts) as one total per person. */
const BADGES_SQL = `SELECT w.email, count(*) AS n FROM waits w JOIN members m ON m.book_id = w.book_id AND m.email = w.email
  WHERE w.email IN (SELECT value FROM json_each(?)) AND m.archived_at IS NULL AND w.ref LIKE 'u%' GROUP BY w.email`;

type Row = { token: string; email: string; env: ApnsEnvironment };
const Reason = z.object({ reason: z.string() });

/** Send to the newest iOS devices of each of these people (with `token`, to that one only). Answers how many APNs
 *  accepted. One request per device, no retry. `counted`: wait for it before the badge is read (the room's own write of
 *  the conversation that this push is about). */
export async function apnsTo(env: Env, emails: string[], p: Push, opts: { token?: string; counted?: () => Promise<unknown> } = {}): Promise<number> {
  const keys = { production: apnsKey(env, "production"), sandbox: apnsKey(env, "sandbox") };
  if ((!keys.production && !keys.sandbox) || !emails.length) return 0;
  try {
    const only = opts.token ? ` AND token = ?` : "";
    const all = (await env.DB.prepare(`SELECT token, email, env FROM apns_tokens WHERE email IN (SELECT value FROM json_each(?))${only} ORDER BY created_at DESC`).bind(JSON.stringify(emails), ...(opts.token ? [opts.token] : [])).all<Row>()).results;
    const per = new Map<string, number>();
    // Each person's newest device goes first, so the cap drops second devices before it drops a person.
    const rows = all
      .filter((r) => keys[r.env])
      .map((r) => {
        const rank = per.get(r.email) ?? 0;
        per.set(r.email, rank + 1);
        return { ...r, rank };
      })
      .filter((r) => r.rank < APNS_DEVICES_PER_PUSH)
      .sort((a, b) => a.rank - b.rank)
      .slice(0, APNS_MAX_PER_PUSH);
    if (!rows.length) return 0;
    await opts.counted?.();
    const badges = await env.DB.prepare(BADGES_SQL).bind(JSON.stringify([...new Set(rows.map((r) => r.email))])).all<{ email: string; n: number }>()
      .then((r) => new Map(r.results.map((b) => [b.email, Number(b.n)])))
      .catch((e) => void console.error("apns badge", String(e))); // the push is worth more than its number
    const expires = String(Math.floor(Date.now() / 1000) + TTL_S);
    const refused = new Set<ApnsEnvironment>(); // Apple refuses the key or does not answer: so for the other devices too
    let sent = 0;
    await eachLimited(rows, CONCURRENCY, async (r) => {
      if (refused.has(r.env)) return;
      try {
        const jwt = await providerToken(env, keys[r.env]!).catch((e) => (refused.add(r.env), Promise.reject(e)));
        const res = await fetch(`https://${HOST[r.env]}/3/device/${r.token}`, {
          method: "POST",
          signal: AbortSignal.timeout(10_000),
          headers: {
            authorization: `bearer ${jwt}`,
            "content-type": "application/json",
            "apns-topic": IOS_BUNDLE_ID,
            "apns-push-type": "alert",
            "apns-priority": "10",
            "apns-expiration": expires,
            ...(p.tag.length <= 64 ? { "apns-collapse-id": p.tag } : {}), // APNs refuses a longer one
          },
          body: JSON.stringify(apnsPayload(p, badges && (badges.get(r.email) ?? 0))),
        });
        if (res.ok) return void sent++;
        const parsed = Reason.safeParse(await res.json().catch(() => null));
        const reason = parsed.success ? parsed.data.reason : "";
        if (res.status === 410 || reason === "BadDeviceToken") return void (await env.DB.prepare(`DELETE FROM apns_tokens WHERE token = ?`).bind(r.token).run());
        if (res.status === 403 || reason === "TooManyProviderTokenUpdates") refused.add(r.env);
        console.error("apns", r.env, res.status, reason);
      } catch (e) {
        if (e instanceof Error && e.name === "TimeoutError") refused.add(r.env); // Apple does not answer: do not wait for each device
        console.error("apns", r.env, String(e));
      }
    });
    return sent;
  } catch (e) {
    // Never fail the other channels (web push, FCM) that go with this one.
    console.error("apns", String(e));
    return 0;
  }
}
