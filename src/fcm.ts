// Native notifications for the Android app: Firebase Cloud Messaging, HTTP v1 API. Pure Web Crypto, no deps (like
// src/webpush.ts). The service account (FCM_SERVICE_ACCOUNT, JSON) signs a JWT (RS256) that Google's token endpoint
// swaps for a 1-hour access token. Device tokens are in D1 fcm_tokens. Without the secret, nothing is sent.
// The message is data only: the app draws the notification itself (its channels, its deep link to the message).
import * as z from "zod/mini";
import type { Env } from "./index";
import type { Push } from "./webpush";
import { SPEECH_MAX } from "./speech";
import type { FcmCap } from "../shared/schemas";

export const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const TTL_S = 4 * 3600; // like web push

const ServiceAccount = z.object({
  project_id: z.string().check(z.minLength(1)),
  client_email: z.string().check(z.minLength(1)),
  private_key: z.string().check(z.includes("PRIVATE KEY")),
});
export type ServiceAccount = z.infer<typeof ServiceAccount>;
const GoogleToken = z.object({ access_token: z.string().check(z.minLength(1)), expires_in: z.number() });
const FcmErrorBody = z.object({
  error: z.object({
    status: z.optional(z.string()),
    message: z.optional(z.string()),
    details: z.optional(z.array(z.object({ errorCode: z.optional(z.string()), fieldViolations: z.optional(z.array(z.object({ field: z.optional(z.string()) }))) }))),
  }),
});

/** The secret's JSON, or null when it is missing or is not a service account. */
export function serviceAccount(env: Pick<Env, "FCM_SERVICE_ACCOUNT">): ServiceAccount | null {
  if (!env.FCM_SERVICE_ACCOUNT) return null;
  try {
    const r = ServiceAccount.safeParse(JSON.parse(env.FCM_SERVICE_ACCOUNT));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}
export const fcmOn = (env: Pick<Env, "FCM_SERVICE_ACCOUNT">) => serviceAccount(env) !== null;

const b64url = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const utf8 = (s: string) => new Uint8Array(new TextEncoder().encode(s));

/** The DER bytes of a PKCS#8 PEM ("-----BEGIN PRIVATE KEY-----"). The JSON keeps the newlines as "\n". */
export function pemToPkcs8(pem: string): Uint8Array<ArrayBuffer> {
  const m = /-----BEGIN PRIVATE KEY-----([\s\S]+?)-----END PRIVATE KEY-----/.exec(pem.replace(/\\n/g, "\n"));
  if (!m) throw new Error("FCM_SERVICE_ACCOUNT: private_key is not a PKCS#8 PEM");
  const bin = atob(m[1].replace(/\s+/g, ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** The claims of the JWT that Google swaps for an access token (OAuth 2.0 for service accounts). */
export function jwtClaims(sa: ServiceAccount, nowS: number) {
  return { iss: sa.client_email, scope: FCM_SCOPE, aud: GOOGLE_TOKEN_URL, iat: nowS, exp: nowS + 3600 };
}

export async function signedJwt(sa: ServiceAccount, nowS: number): Promise<string> {
  const key = await crypto.subtle.importKey("pkcs8", pemToPkcs8(sa.private_key), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const head = b64url(utf8(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const body = b64url(utf8(JSON.stringify(jwtClaims(sa, nowS))));
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, utf8(`${head}.${body}`)));
  return `${head}.${body}.${b64url(sig)}`;
}

// One access token per isolate, used until 5 minutes before it expires. The key is the account, so a new secret gets a new token.
let cached: { who: string; token: string; until: number } | null = null;
export const forgetFcmToken = () => void (cached = null);

async function accessToken(sa: ServiceAccount): Promise<string> {
  const who = `${sa.project_id}/${sa.client_email}`;
  if (cached && cached.who === who && cached.until > Date.now()) return cached.token;
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: await signedJwt(sa, Math.floor(Date.now() / 1000)) }),
  });
  const parsed = GoogleToken.safeParse(await res.json().catch(() => null));
  if (!res.ok || !parsed.success) throw new Error(`FCM access token: ${res.status}`);
  cached = { who, token: parsed.data.access_token, until: Date.now() + (parsed.data.expires_in - 300) * 1000 };
  return cached.token;
}

/** The FCM v1 message for one device. Data only, all values strings; the Android app reads exactly these keys.
 *  `book`, `thread` and `msg` are absent when the push is not about a message (the test push), and so are
 *  room_title, thread_title, author, author_name, author_kind and dm. kind, ts and speech come with every push that
 *  sets them; silent is "1" or absent. An older app reads only the first seven keys. FCM refuses data over 4096 bytes:
 *  the caps keep the worst case (3 UTF-8 bytes for each UTF-16 unit) under it (scripts/fcm.test.ts). */
export function fcmMessage(token: string, p: Push) {
  const data: Record<string, string> = { title: p.title.slice(0, 120), body: p.body.slice(0, 240), url: p.url, tag: p.tag };
  if (p.book) data.book = p.book;
  if (p.thread) data.thread = p.thread;
  if (p.msg !== undefined) data.msg = String(p.msg);
  if (p.kind) data.kind = p.kind;
  if (p.ts !== undefined) data.ts = String(Math.round(p.ts));
  if (p.speech !== undefined) data.speech = p.speech.slice(0, SPEECH_MAX);
  if (p.room_title !== undefined) data.room_title = p.room_title.slice(0, 80);
  if (p.thread_title !== undefined) data.thread_title = p.thread_title.slice(0, 80);
  if (p.author) data.author = p.author.slice(0, 160);
  if (p.author_name !== undefined) data.author_name = p.author_name.slice(0, 60);
  if (p.author_kind) data.author_kind = p.author_kind;
  if (p.dm !== undefined) data.dm = p.dm ? "1" : "0";
  if (p.silent) data.silent = "1";
  return { message: { token, data, android: { priority: "HIGH" as const, ttl: `${TTL_S}s`, collapse_key: p.tag } } };
}

/** The device token no longer works (app uninstalled, token rotated, another Firebase project): drop its row.
 *  Only an error about the token counts: a 404 without UNREGISTERED (a wrong project_id) or a 400 about the message
 *  keeps the rows. */
export function deadToken(status: number, body: unknown): boolean {
  if (status !== 400 && status !== 403 && status !== 404) return false;
  const e = FcmErrorBody.safeParse(body);
  if (!e.success) return false;
  const codes = (e.data.error.details ?? []).map((d) => d.errorCode).concat(e.data.error.status);
  if (codes.includes("UNREGISTERED") || codes.includes("SENDER_ID_MISMATCH")) return true;
  if (!codes.includes("INVALID_ARGUMENT")) return false;
  const fields = (e.data.error.details ?? []).flatMap((d) => d.fieldViolations ?? []).map((v) => v.field);
  return fields.includes("message.token") || /registration token/i.test(e.data.error.message ?? "");
}

/** The devices of one person that a push goes to: the newest ones. Each device is one request, and a Durable Object
 *  has a subrequest limit, so a mention of many people must not send 20 requests for each of them. */
export const FCM_DEVICES_PER_PUSH = 5;
/** The FCM requests in flight at one time (a Worker keeps at most 6 connections open). */
export const FCM_CONCURRENCY = 6;

/** Run `fn` on each item, at most `limit` at one time. */
async function eachLimited<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await fn(items[next++]!);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

/** Send to the newest FCM_DEVICES_PER_PUSH Android devices of each of these people (with `token`, to that one only).
 *  With `need`, only to the devices that have each of those caps (the newest of those). Answers how many FCM accepted.
 *  No FCM_SERVICE_ACCOUNT = no-op (0). */
export async function fcmTo(env: Env, emails: string[], p: Push, token?: string, need: readonly FcmCap[] = []): Promise<number> {
  const sa = serviceAccount(env);
  if (!sa || !emails.length) return 0;
  const only = token ? ` AND token = ?` : "";
  const found = (await env.DB.prepare(`SELECT token, email, caps FROM fcm_tokens WHERE email IN (SELECT value FROM json_each(?))${only} ORDER BY created_at DESC`).bind(JSON.stringify(emails), ...(token ? [token] : [])).all<{ token: string; email: string; caps?: string | null }>()).results;
  const all = need.length ? found.filter((r) => need.every((c) => (r.caps ?? "").split(",").includes(c))) : found;
  const per = new Map<string, number>();
  const rows = all.filter((r) => {
    const n = per.get(r.email) ?? 0;
    per.set(r.email, n + 1);
    return n < FCM_DEVICES_PER_PUSH;
  });
  if (!rows.length) return 0;
  let bearer: string;
  try {
    bearer = await accessToken(sa);
  } catch (e) {
    console.error("fcm", String(e));
    return 0;
  }
  const url = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`;
  let sent = 0;
  await eachLimited(rows, FCM_CONCURRENCY, async (r) => {
    try {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${bearer}` }, body: JSON.stringify(fcmMessage(r.token, p)) });
      if (res.ok) return void sent++;
      if (res.status === 401) forgetFcmToken(); // the next push gets a new access token
      if (deadToken(res.status, await res.json().catch(() => null))) await env.DB.prepare(`DELETE FROM fcm_tokens WHERE token = ?`).bind(r.token).run();
      else console.error("fcm", res.status);
    } catch (e) { console.error("fcm", String(e)); }
  });
  return sent;
}
