import type { Ack, Message, Room } from "../../../shared/room";
import type { galleryPage } from "./fixture";

export const NAMES: Record<string, string> = {
  "leo@test": "Leo",
  "caio@test": "Caio",
};
const AGENT = "a_fixture_claude";

/** The room of the page at `now`, in one of its states. */
export function resumeRoom(
  state: string,
  now: number,
  t: ReturnType<typeof galleryPage>["t"],
): Room {
  const ago = (minutes: number) => now - minutes * 60_000;
  let id = 100;
  const msg = (minutes: number, extra: Partial<Message>): Message => ({
    id: ++id,
    thread: "main",
    author: "leo@test",
    text: "",
    ts: ago(minutes),
    ...extra,
  });
  const first = msg(40, {
    text: "@leo-claude troca os 6 ícones do onboarding pelos do Figma novo e posta o antes/depois aqui",
  });
  const reply = msg(33, {
    kind: "agent",
    agent_name: "claude",
    agent_id: AGENT,
    via: "claude",
    reply_to: first.id,
    text: "Troquei 3 de 6 (início, salas, convite). Sigo com os outros 3.",
  });
  const request = msg(26, {
    text: "@leo-claude e o ícone de agents usa o cubo, não o robô",
  });
  const tryAt = (minutes: number) =>
    msg(minutes, {
      reply_to: request.id,
      text: t("@{agent} retoma isto?", { agent: "leo-claude" }),
    });
  const tries =
    state === "doing"
      ? [tryAt(1)]
      : state === "unanswered"
        ? [tryAt(16), tryAt(10)]
        : [];
  const messages: Message[] = [first, reply, request, ...tries];
  const ack = (msg_id: number, status: string, ts: number): Ack => ({
    msg_id,
    email: "leo@test",
    who: "claude",
    name: "claude",
    kind: "claude",
    agent_id: AGENT,
    status,
    ts,
  });
  const last = messages.at(-1)!.id;
  return {
    id: "fixture",
    me: "leo@test",
    book: { title: "Design", owner: "leo@test" },
    members: Object.keys(NAMES),
    online: [],
    messages,
    typing: {},
    suggestions: [],
    epics: [],
    handles: { "leo@test": "leo" },
    acks: [ack(first.id, "done", ago(33)), ack(request.id, "doing", ago(25))],
    receipts: [
      {
        email: "leo@test",
        who: "claude",
        name: "claude",
        kind: "claude",
        read: last,
        delivered: last,
      },
      {
        email: "caio@test",
        who: "Caio",
        person: true,
        read: last,
        delivered: last,
      },
    ],
  } as Room;
}
