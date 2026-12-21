import { classify } from "../optimistic";
import type { Attachment } from "../../../shared/room";
import type { ChatMessage } from "../../app/chatTypes";
/**
 * The messages you sent that the room did not echo yet (optimistic send, like Discord). Each one shows at once at the
 * end of its thread, dimmed with "enviando…", until the room's copy (same client_id) takes its place. A send that
 * failed stays there as "Não enviada", with "Tentar de novo" (the same client_id: the room never stores it twice,
 * docs/architecture.md "One send, one message") and "Apagar". Only on this device: nobody else sees them.
 */
export type OutboxItem = {
  /** The send's client_id: the same on each retry. */
  clientId: string;
  thread: string;
  /** The text as sent (a typed answer to a permission is already "Negar: …"). */
  text: string;
  /** The files, already uploaded: the message shows them as the room's copy will. */
  files: Attachment[];
  replyId?: number;
  invite?: string[];
  /** When it was sent: its time in the chat until the room's copy replaces it. */
  ts: number;
  /** The room's newest message id when it was sent (the content match of an old server, and its pop-in). */
  baseline: number;
  status: "sending" | "failed";
  error?: string;
  /** The one automatic retry (after a reload or a reconnect) was used. */
  retried?: boolean;
};
/** The outbox of each composer draft, kept in the browser so a reload brings back what did not go. */
export type OutboxStore = {
  read(key: string): OutboxItem[];
  write(key: string, items: readonly OutboxItem[]): void;
  /** Removes every stored outbox (sign-out). */
  clear(): void;
};
export const memoryOutbox: OutboxStore = {
  read: () => [],
  write: () => {},
  clear: () => {},
};
const PREFIX = "vb:outbox:";
/** At most this many unsent messages per thread are kept: a longer outbox drops its oldest. */
export const MAX_OUTBOX = 50;
const parseItem = (raw: unknown): OutboxItem | undefined => {
  if (!raw || typeof raw !== "object") return;
  const v = raw as Partial<OutboxItem>;
  if (
    typeof v.clientId !== "string" ||
    typeof v.thread !== "string" ||
    typeof v.text !== "string" ||
    typeof v.ts !== "number" ||
    typeof v.baseline !== "number" ||
    (v.status !== "sending" && v.status !== "failed")
  )
    return;
  return {
    clientId: v.clientId,
    thread: v.thread,
    text: v.text,
    files: Array.isArray(v.files)
      ? v.files.filter(
          (file): file is Attachment =>
            !!file &&
            typeof file.id === "string" &&
            typeof file.name === "string" &&
            typeof file.type === "string" &&
            typeof file.size === "number" &&
            typeof file.author === "string" &&
            typeof file.ts === "number",
        )
      : [],
    replyId:
      typeof v.replyId === "number" && Number.isInteger(v.replyId)
        ? v.replyId
        : undefined,
    invite: Array.isArray(v.invite)
      ? v.invite.filter((email): email is string => typeof email === "string")
      : undefined,
    ts: v.ts,
    baseline: v.baseline,
    status: v.status,
    error: typeof v.error === "string" ? v.error : undefined,
    retried: v.retried === true || undefined,
  };
};
/** An outbox store over a Storage (localStorage in the app); a blocked storage only loses persistence. */
export function storageOutbox(storage: Storage | undefined): OutboxStore {
  return {
    read(key) {
      try {
        const raw = storage?.getItem(PREFIX + key);
        const list = raw ? (JSON.parse(raw) as unknown) : [];
        return Array.isArray(list)
          ? list.flatMap((item) => parseItem(item) ?? [])
          : [];
      } catch {
        return [];
      }
    },
    write(key, items) {
      try {
        if (!storage) return;
        if (items.length)
          storage.setItem(
            PREFIX + key,
            JSON.stringify(items.slice(-MAX_OUTBOX)),
          );
        else storage.removeItem(PREFIX + key);
      } catch {}
    },
    clear() {
      try {
        for (let i = (storage?.length ?? 0) - 1; i >= 0; i--) {
          const k = storage!.key(i);
          if (k?.startsWith(PREFIX)) storage!.removeItem(k);
        }
      } catch {}
    },
  };
}
/** The app's store: localStorage when the browser allows it. */
export function browserOutbox(): OutboxStore {
  let storage: Storage | undefined;
  try {
    storage = globalThis.localStorage;
  } catch {
    storage = undefined;
  }
  return storageOutbox(storage);
}
/** A failed send that goes again by itself after a reconnect: its answer was lost (optimistic/index.ts: it may have
 *  run, and the same client_id makes a resend safe), it never left (offline), or a conflict (resent under a new
 *  client_id). Any other refusal stays failed in the thread too, for "Tentar de novo" or "Apagar" (only `backToBox`
 *  goes back to the composer). */
export const retryable = (error: string | undefined) =>
  error === "offline" ||
  error === "idempotency conflict" ||
  classify({ ok: false, error }) === "lost";
/** The one refusal that goes back to the composer: the secret filter (`blocked: …`), whose text must change before it
 *  can go. Every other failed send stays in the thread as "Não enviada · Tentar de novo · Apagar" (the warnings
 *  standard: no red line under the composer for a send; the reason goes to the console only). */
export const backToBox = (error: string | undefined) =>
  !!error && error.startsWith("blocked:");
/** The chat row of an unsent message: a message of yours with a negative id, never a room id. */
export function outboxMessage(
  item: OutboxItem,
  me: string,
  index: number,
): ChatMessage {
  return {
    id: -(index + 1),
    thread: item.thread,
    author: me,
    kind: null,
    text: item.text,
    ts: item.ts,
    files: item.files.length ? item.files : undefined,
    reply_to: item.replyId ?? null,
    client_id: item.clientId,
    outgoing: {
      clientId: item.clientId,
      status: item.status,
      error: item.error,
      baseline: item.baseline,
    },
  };
}
/** The thread's rows with its unsent messages at the end, without one the room already has (its client_id). */
export function withOutbox(
  list: readonly ChatMessage[],
  items: readonly OutboxItem[],
  me: string,
): ChatMessage[] {
  if (!items.length) return list as ChatMessage[];
  const echoed = new Set(
    list.flatMap((message) =>
      message.client_id && message.author === me && message.kind !== "agent"
        ? [message.client_id]
        : [],
    ),
  );
  return [
    ...list,
    ...items
      .filter((item) => !echoed.has(item.clientId))
      .map((item, index) => outboxMessage(item, me, index)),
  ];
}
/** The key of a chat row: your own sends by client_id, so the room's copy takes the place of the unsent row (the
 *  same DOM: no flicker and no second pop-in); every other row by its id. */
export const rowKey = (message: ChatMessage, me: string): string | number =>
  message.outgoing
    ? `c:${message.outgoing.clientId}`
    : message.client_id && message.author === me && message.kind !== "agent"
      ? `c:${message.client_id}`
      : message.id;
