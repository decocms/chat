import type { Room } from "../../../shared/room";
import type { ChatMessage } from "../../app/chatTypes";

const me = "ana@example.test",
  marina = "marina@example.test";
export const NAMES = { [me]: "Ana", [marina]: "Marina" };

/** Words with pauses, from quiet to `loud`. */
const words = (loud: number, count = 64) =>
  Array.from({ length: count }, (_, i) =>
    i % 17 > 14
      ? 5
      : Math.round(
          5 +
            (loud - 5) *
              Math.abs(Math.sin(i * 1.9)) *
              (0.5 + 0.5 * Math.abs(Math.sin(i / 7))),
        ),
  );
/** The means of a long message: almost the same. */
const long = Array.from({ length: 64 }, (_, i) =>
  Math.round(72 + 4 * Math.sin(i * 2.3) + 2 * Math.sin(i / 5)),
);
const said =
  "Testei a gravação no celular. A onda responde logo quando eu falo, e depois dá para ouvir antes de enviar. Se estiver tudo certo, a gente mostra para o time na segunda, com o áudio longo que a Bia gravou.";

/** The room of the page: voice messages in each state. */
export function voiceRoom() {
  const today = new Date();
  let id = 100;
  const spoken = (
    author: string,
    ms: number,
    wave: number[],
    text = "",
    outgoing?: Partial<NonNullable<ChatMessage["outgoing"]>>,
  ): ChatMessage => {
    const file = {
      id: `voice-${++id}`,
      name: "voz.m4a",
      type: "audio/mp4",
      size: 1000,
      voice: { ms, wave },
    };
    return {
      id,
      thread: "main",
      author,
      text,
      ts: new Date(today).setHours(14, id - 100, 0, 0),
      files: [file],
      ...(outgoing
        ? {
            outgoing: {
              clientId: file.id,
              baseline: 105,
              status: "sending",
              ...outgoing,
            },
          }
        : {}),
    } as unknown as ChatMessage;
  };
  const messages = [
    spoken(marina, 10_000, words(90), said),
    spoken(me, 6000, words(35), "Boa!"),
    spoken(marina, 277_000, long, said),
    spoken(marina, 2000, words(85, 20)),
    spoken(me, 9000, words(80), "", { transcribing: true }),
    spoken(me, 4000, words(75, 40), "", { status: "failed", error: "offline" }),
  ];
  const room = {
    id: "sala",
    me,
    book: { id: "sala", title: "Site novo", owner: me },
    members: [me, marina],
    online: [],
    names: {},
    messages,
    typing: {},
    suggestions: [],
    epics: [],
    acks: [],
    receipts: [],
  } as unknown as Room;
  return { room, messages };
}
