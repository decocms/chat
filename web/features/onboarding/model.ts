import { HANDLE_RE, type MeResult } from "../../../shared/schemas";
import type { OrgRoom } from "../../../shared/schemas";
import { reservedHandle } from "../../../shared/mention";
/** The guided onboarding, the same as the deco.chat app's (decocms/chat-desktop src/onboarding.rs, PR #111):
 * 1. "Antes de começar": your name and your @, 2. the rooms of your company, 3. a tour over the app's areas. */
export type OnboardingStep = "welcome" | "rooms";
/** What the person did on a step. */
export type OnboardingAction = "continue" | "skip" | "back";
export const ONBOARDING_DONE = "vb.obDone";
/** The room's own welcome (agents/room.ts), shown once per account: the onboarding's tour stands for it. */
export const roomWelcomedKey = (account: string) => `vb.welcomed.${account}`;
/** A new person (no room yet) who did not finish or skip it on this browser. */
export const onboardingEligible = (me: MeResult | null, dismissed: boolean) =>
  !!me && !me.books.length && !dismissed;

/** Where the dialog goes next. `rooms`: there is something to join, or no room yet. null = the dialog ends and the
 * tour starts. */
export function nextStep(
  step: OnboardingStep,
  action: OnboardingAction,
  rooms: boolean,
): OnboardingStep | null {
  switch (step) {
    case "welcome":
      if (action === "back") return "welcome";
      return rooms ? "rooms" : null;
    case "rooms":
      return action === "back" ? "welcome" : null;
    default: {
      const never: never = step;
      throw new Error(`Unknown onboarding step ${String(never)}`);
    }
  }
}

// ---- the @ (the server's rules, src/profile.ts setHandle) ----

/** Why an @ can't be yours. `reserved`: deco.chat's own words and the agents' names (shared/mention.ts). */
export type HandleNote = "invalid" | "taken" | "reserved";
/** Lowercase without the accents (the server's NFD and dropping U+0300–U+036F). */
const plain = (text: string) =>
  text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
/** What the server makes of what you typed: trimmed, no leading @, lowercase, no accents. */
export const normalizeHandle = (typed: string) =>
  plain(typed.trim().replace(/^@/, ""));
/** `HANDLE_RE` on the normalized @; a reserved one (@todos, @vibe, an agent's name: shared/mention.ts) is refused here,
 *  as the server does. */
export function checkHandle(
  typed: string,
): { ok: true; handle: string } | { ok: false; note: HandleNote } {
  const handle = normalizeHandle(typed);
  if (!HANDLE_RE.test(handle)) return { ok: false, note: "invalid" };
  if (reservedHandle(handle)) return { ok: false, note: "reserved" };
  return { ok: true, handle };
}
/** The name as POST /api/me keeps it: one line, at most 60; null = it can't be saved. */
export function cleanName(name: string): string | null {
  const value = name.split(/\s+/).filter(Boolean).join(" ");
  return value && value.length <= 60 ? value : null;
}

// ---- the rooms ----

/** A room's Entrar. */
export type JoinState = "joining" | "joined" | "failed";
/** The rooms the search finds: every word of it in the title, without case or accents. */
export function matchingRooms(
  rooms: readonly OrgRoom[],
  search: string,
): OrgRoom[] {
  const words = plain(search).split(/\s+/).filter(Boolean);
  return rooms.filter((room) => {
    const title = plain(room.title);
    return words.every((word) => title.includes(word));
  });
}
/** The field of a new room: always without company rooms, after "Criar uma sala" with them. */
export const roomFieldOpen = (view: {
  rooms: readonly OrgRoom[] | null;
  creating: boolean;
}) => view.rooms !== null && (!view.rooms.length || view.creating);
/** More rooms than this get a search field. */
export const ROOM_SEARCH_FROM = 7;

// ---- the tour ----

type TourStop = {
  id: string;
  /** Where the area is on the page (the first that is on screen). */
  selectors: readonly string[];
  /** The area is every match together (the room tiles), not the first. */
  union?: boolean;
  title: string;
  body: string;
};
/** The app's areas, in order: the inbox, the rooms, the room's topics, the composer, the doc, Nova sala, Buscar,
 * the guide. A stop that is not on screen is passed. */
export const TOUR_STOPS: readonly TourStop[] = [
  {
    id: "inbox",
    selectors: ['[data-tour="inbox"]'],
    title: "Caixa de entrada",
    body: "Menções, pedidos e respostas dos agents, de todas as salas, chegam aqui.",
  },
  {
    id: "rooms",
    selectors: ['[data-tour="rooms"] [data-rail-item]'],
    union: true,
    title: "Suas salas",
    body: "Cada quadrado é uma sala. Clique com o botão direito pra editar, mover pra uma pasta ou arquivar.",
  },
  {
    id: "topics",
    selectors: ["aside[data-room-sidebar]"],
    title: "Tópicos",
    body: "Cada assunto da sala vira um tópico, com dono e status.",
  },
  {
    id: "composer",
    selectors: ["[data-composer-field]"],
    title: "Escreva aqui",
    body: "Sua mensagem vai pra sala toda. Com @, você chama uma pessoa ou um agent.",
  },
  {
    id: "doc",
    selectors: ["[data-room-document]"],
    title: "O doc da sala",
    body: "O que a sala decidiu fica escrito aqui. Pessoas e agents editam o mesmo doc.",
  },
  {
    id: "new",
    selectors: ['[data-tour="new"]'],
    title: "Nova sala",
    body: "Um projeto novo começa aqui. Quem você citar recebe o convite.",
  },
  {
    id: "search",
    selectors: ['[data-tour="search"]'],
    title: "Buscar",
    body: "Procure salas, mensagens e pessoas. Atalho: {key}K.",
  },
  {
    id: "guide",
    selectors: ['[data-tour="guide"]'],
    title: "Guia e tour",
    body: "Aqui ficam o guia do deco.chat e este tour, se quiser ver de novo.",
  },
];
export const tourStop = (at: number) => TOUR_STOPS[at];
/** The tour's next stop from `at` (`on[i]`: stop i is on screen); null = the tour ends. */
export function tourNext(at: number, on: readonly boolean[]): number | null {
  for (let i = at + 1; i < on.length; i++) if (on[i]) return i;
  return null;
}
/** The stop before `at` that is on screen; the first stop stays. */
export function tourBack(at: number, on: readonly boolean[]): number {
  for (let i = at - 1; i >= 0; i--) if (on[i]) return i;
  return at;
}
export type Box = { x: number; y: number; width: number; height: number };
/** The card beside the area, kept on the screen: above a wide area, else on the side with more room. */
export function placeCard(
  hole: Box,
  card: { width: number; height: number },
  screen: { width: number; height: number },
  gap = 12,
  margin = 12,
): { x: number; y: number } {
  const clamp = (value: number, min: number, max: number) =>
    Math.max(min, Math.min(value, Math.max(min, max)));
  const wide = hole.width > screen.width * 0.4;
  let x: number, y: number;
  if (wide) {
    x = hole.x;
    y =
      hole.y - gap - card.height >= margin
        ? hole.y - gap - card.height
        : hole.y + hole.height + gap;
  } else {
    x =
      hole.x + hole.width / 2 > screen.width / 2
        ? hole.x - gap - card.width
        : hole.x + hole.width + gap;
    y = hole.y;
  }
  return {
    x: clamp(x, margin, screen.width - margin - card.width),
    y: clamp(y, margin, screen.height - margin - card.height),
  };
}
