import { TINTS, type AgentsResult } from "../../../shared/schemas";
import { agentTagOf } from "../../../shared/refs";
import { callableOf } from "../agents/model";

/**
 * "Ícone da sala" (Pamela, mock 4, deco.chat room b1e9be13fb69, thread 13af137f): the ideas the app draws for a room
 * by itself (an emoji or the room's initials on one of the room colors), when the banner of a new room shows, and the
 * message that asks your own agent to draw three options. Pure: the dialog draws the tiles and `images.ts` makes the
 * PNG.
 */
export type IconTint = (typeof TINTS)[number];
export type IconIdea =
  | Readonly<{ kind: "emoji"; text: string; tint: IconTint }>
  | Readonly<{ kind: "initials"; text: string; tint: IconTint }>;

/** Words of a room's name (folded: no accents, lower case) and the emoji that each one suggests. */
const WORDS: readonly (readonly [readonly string[], string])[] = [
  [["lancamento", "launch", "release", "estreia"], "🚀"],
  [["design", "ui", "ux", "marca", "brand", "identidade"], "🎨"],
  [
    ["financeiro", "financas", "finance", "pagamento", "billing", "orcamento"],
    "💰",
  ],
  [["suporte", "support", "atendimento", "help", "ajuda", "sac"], "🛟"],
  [["marketing", "campanha", "campaign", "growth", "midia"], "📣"],
  [["produto", "produtos", "product", "roadmap"], "📦"],
  [["vendas", "sales", "comercial", "deals", "crm"], "📈"],
  [["loja", "store", "shop", "ecommerce", "site"], "🛍️"],
  [["dev", "engenharia", "engineering", "codigo", "code", "api", "app"], "💻"],
  [["dados", "data", "analytics", "metricas", "relatorio", "report"], "📊"],
  [["casa", "home", "familia", "family"], "🏠"],
  [["viagem", "trip", "travel", "ferias"], "✈️"],
  [["musica", "music", "podcast"], "🎵"],
  [["comida", "food", "receita", "recipe", "jantar"], "🍳"],
  [["pessoas", "rh", "hr", "time", "team", "people", "contratacao"], "🤝"],
  [["juridico", "legal", "contrato", "contratos"], "⚖️"],
  [["evento", "eventos", "event", "festa", "party"], "🎉"],
  [["escola", "estudo", "aula", "curso", "study", "school"], "📚"],
  [["saude", "health", "treino"], "🩺"],
  [["bug", "bugs", "incidente", "incident", "qa"], "🐞"],
  [["ideias", "ideas", "brainstorm", "pesquisa", "research"], "💡"],
  [["mobile", "ios", "android", "celular"], "📱"],
  [["video", "videos", "filme", "youtube"], "🎬"],
  [["foto", "fotos", "photo", "photos"], "📷"],
];
/** Emoji for any room, after the ones its name suggests. */
const ANY = [
  "✨",
  "🌱",
  "🧭",
  "🎯",
  "🪐",
  "🌊",
  "🔥",
  "⭐",
  "🍀",
  "🧩",
  "🌈",
  "🦊",
];
/** Small words that are not the room's subject: no initial and no emoji from them. */
const SMALL = new Set([
  "a",
  "o",
  "as",
  "os",
  "e",
  "de",
  "da",
  "do",
  "das",
  "dos",
  "em",
  "na",
  "no",
  "pra",
  "para",
  "com",
  "the",
  "of",
  "and",
  "for",
  "to",
  "in",
]);
const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
/** The words of a name, as written (letters and digits only). */
const words = (title: string) =>
  title.match(/[\p{L}\p{N}]+/gu)?.filter((word) => !SMALL.has(fold(word))) ??
  [];
/** A number from the name, the same each time: the order of the colors and of the other emoji. */
function hash(text: string) {
  let h = 2166136261;
  for (const char of text) {
    h ^= char.codePointAt(0) ?? 0;
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** The room's initials: the first letters of its first two words ("Aurora Casa · lançamento" → "AC"), or the first
 *  two letters of a name with one word ("Financeiro" → "Fi"). */
export function roomInitials(title: string): string {
  const list = words(title);
  const first = list[0];
  if (!first) return "#";
  const second = list[1];
  if (second) return (first[0]! + second[0]!).toLocaleUpperCase();
  const letters = [...first];
  return (
    letters[0]!.toLocaleUpperCase() + (letters[1] ?? "").toLocaleLowerCase()
  );
}

/** The emoji for a room: the ones that its name suggests first, then the others in an order that its name decides. */
export function roomEmojis(title: string): string[] {
  const folded = new Set(words(title).map(fold));
  const named = WORDS.filter(([keys]) =>
    keys.some((key) => folded.has(key)),
  ).map(([, emoji]) => emoji);
  const start = hash(fold(title)) % ANY.length;
  const rest = [...ANY.slice(start), ...ANY.slice(0, start)];
  return [...new Set([...named, ...rest])];
}

/** The three ideas of round `round` ("Gerar outras" adds one): an emoji, the initials, another emoji. The initials
 *  of round 0 are on the room's own color, when it has one. Each idea has another color. */
export function iconIdeas(
  title: string,
  tint: string | null | undefined,
  round = 0,
): [IconIdea, IconIdea, IconIdea] {
  const emojis = roomEmojis(title);
  const own = (TINTS as readonly string[]).indexOf(tint ?? "");
  const base = own >= 0 ? own : hash(fold(title)) % TINTS.length;
  const color = (step: number) =>
    TINTS[(base + round * 3 + step) % TINTS.length]!;
  const emoji = (at: number) => emojis[at % emojis.length]!;
  return [
    { kind: "emoji", text: emoji(round * 2), tint: color(1) },
    { kind: "initials", text: roomInitials(title), tint: color(0) },
    { kind: "emoji", text: emoji(round * 2 + 1), tint: color(2) },
  ];
}

/** The banner "Dê uma cara pra esta sala" shows for this long after the room was made. */
export const ICON_HINT_MS = 7 * 24 * 60 * 60 * 1000;
export type IconHintRoom = Readonly<{
  id: string;
  icon?: number | null;
  owner?: string | null;
  dm?: number | null;
  group?: number | null;
  created_at?: number | null;
}>;
/** The banner over a room's conversation: only for who made the room, a room (not a DM or a group) with no icon,
 *  in its first days, until its ✕ (`hidden`). */
export function showsIconHint(
  room: IconHintRoom | null | undefined,
  me: string | null | undefined,
  now: number,
  hidden: boolean,
): boolean {
  return (
    !!room &&
    !!me &&
    !hidden &&
    room.owner === me &&
    !room.dm &&
    !room.group &&
    !room.icon &&
    typeof room.created_at === "number" &&
    now - room.created_at >= 0 &&
    now - room.created_at < ICON_HINT_MS
  );
}

type Prefs = Pick<Storage, "getItem" | "setItem"> | null | undefined;
const HINT_KEY = "vb.roomIconHint";
const HINT_KEEP = 200;
const hintId = (email: string, room: string) => `${email} ${room}`;
const hintList = (storage: Prefs): string[] => {
  try {
    const raw = JSON.parse(storage?.getItem(HINT_KEY) ?? "[]");
    return Array.isArray(raw)
      ? raw.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
};
/** The ✕ of the banner hid it for this person in this room, on this device. */
export const iconHintHidden = (storage: Prefs, email: string, room: string) =>
  hintList(storage).includes(hintId(email, room));
/** Hides the banner for good for this person in this room, on this device (the newest 200). */
export function hideIconHint(storage: Prefs, email: string, room: string) {
  const id = hintId(email, room);
  const list = [...hintList(storage).filter((item) => item !== id), id];
  try {
    storage?.setItem(HINT_KEY, JSON.stringify(list.slice(-HINT_KEEP)));
  } catch {
    /* Blocked site data: the banner comes back on the next visit. */
  }
}

/** The tag (`ana-claude`, no `@`) of your agent that gets the request: one that is switched on here, a listening one
 *  first. Null when no agent of yours is on in the room. */
export function requestAgentTag(
  data: Parameters<typeof callableOf>[0] & Pick<AgentsResult, "roster">,
  me: string,
): string | null {
  const mine = callableOf(data, me)
    .filter((row) => row.email === me && row.on)
    .sort((a, b) => Number(b.listening) - Number(a.listening));
  const row = mine[0];
  if (!row) return null;
  const listed = data.roster?.find(
    (agent) => agent.agent_id === row.id && !agent.removed,
  );
  return listed?.handle || agentTagOf(row.name, row.email, {});
}

/** The message that the person sends to their own agent: three square options, drawn on their machine, posted as a
 *  choice, then `set_room_icon` with the picked one. */
export function iconRequestText(
  lang: "pt" | "en",
  tag: string,
  title: string,
): string {
  const name = title.trim() || (lang === "en" ? "this room" : "esta sala");
  return lang === "en"
    ? `@${tag} make 3 icon options for this room ("${name}"): square, 256 px PNG, at most 256 KB each, drawn on my machine. Upload the 3 here and ask me to pick one; when I pick, set it with set_room_icon (file_id).`
    : `@${tag} cria 3 opções de ícone pra esta sala ("${name}"): quadradas, PNG de 256 px, até 256 KB cada, desenhadas aí na minha máquina. Envia as 3 aqui e me pede pra escolher; quando eu escolher, aplica com set_room_icon (file_id).`;
}
