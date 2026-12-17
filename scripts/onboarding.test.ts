// The guided onboarding's flow, rules and owner (web/features/onboarding), the same cases as the deco.chat app's
// (decocms/chat-desktop src/onboarding.rs tests). No Worker or browser.
import { expect, test } from "bun:test";
import { get } from "svelte/store";
import type { OrgRoom } from "../shared/schemas";
import { createApplicationCopy } from "../web/features/application/copy";
import { createPersonalSession } from "../web/features/home/personal";
import { createNewRoomSession } from "../web/features/home/session";
import type { OnboardingApi } from "../web/features/onboarding/api";
import {
  ONBOARDING_DONE,
  TOUR_STOPS,
  checkHandle,
  cleanName,
  matchingRooms,
  nextStep,
  onboardingEligible,
  placeCard,
  tourBack,
  tourNext,
} from "../web/features/onboarding/model";
import { createOnboardingSession } from "../web/features/onboarding/session";
import { createTour } from "../web/features/onboarding/tour";
import type { HomeApi } from "../web/features/home/api";
import type { RoomTarget } from "../web/features/home/model";
import { homeApi, manualClock, me, settle } from "./home-fixtures";

const org = (id: string, title: string): OrgRoom => ({
  id,
  title,
  icon: null,
  people: 3,
  opened_by: "bia@test.com",
  opened_by_name: "Bia",
  opened_at: 1,
  new: false,
});

async function fixture(
  options: {
    name?: string;
    email?: string;
    flags?: string[];
    api?: Partial<OnboardingApi>;
    home?: Partial<HomeApi>;
  } = {},
) {
  const timer = manualClock(),
    flags = new Map((options.flags ?? []).map((key) => [key, "1"]));
  let canonical = me({
    name: options.name ?? "Ana Teste",
    email: options.email ?? "ana@test.com",
    books: [],
  });
  const personal = createPersonalSession(
    homeApi({ me: async () => canonical, ...options.home }),
    { clock: timer.clock },
  );
  const navigation: RoomTarget[] = [],
    tours: number[] = [],
    calls: string[] = [];
  const creator = createNewRoomSession(
    personal,
    (target) => navigation.push(target),
    timer.clock,
  );
  const api: OnboardingApi = {
    handle: async () => "ana-teste",
    name: async (name) => {
      calls.push(`name:${name}`);
      return name;
    },
    setHandle: async (handle) => {
      calls.push(`handle:${handle}`);
      return { handle };
    },
    orgRooms: async () => ({
      domain: "test.com",
      rooms: [org("r1", "Lançamento Osklen"), org("r2", "Financeiro")],
    }),
    join: async (room) => {
      calls.push(`join:${room}`);
    },
    forget: () => {},
    ...options.api,
  };
  const owner = createOnboardingSession(personal, creator, api, {
    storage: {
      getItem: (key) => flags.get(key) ?? null,
      setItem: (key, value) => {
        flags.set(key, value);
      },
    },
    onTour: () => tours.push(1),
    navigate: (target) => navigation.push(target),
  });
  await personal.refresh();
  await settle();
  return {
    personal,
    creator,
    owner,
    flags,
    navigation,
    tours,
    calls,
    canonical(value: typeof canonical) {
      canonical = value;
    },
    dispose() {
      owner.dispose();
      creator.dispose();
      personal.dispose();
    },
  };
}

test("the steps go in order and pass what has nothing", () => {
  expect(nextStep("welcome", "continue", true)).toBe("rooms");
  expect(nextStep("welcome", "skip", true)).toBe("rooms"); // Pular passes one step, not the onboarding.
  expect(nextStep("welcome", "continue", false)).toBe(null); // nothing to join and rooms of your own: the tour
  expect(nextStep("rooms", "continue", true)).toBe(null);
  expect(nextStep("rooms", "back", true)).toBe("welcome");
  expect(nextStep("welcome", "back", true)).toBe("welcome");
  expect(onboardingEligible(null, false)).toBe(false);
  expect(onboardingEligible(me(), false)).toBe(false);
  expect(onboardingEligible(me({ books: [] }), true)).toBe(false);
  expect(onboardingEligible(me({ books: [] }), false)).toBe(true);
});

test("the tour passes stops off screen and ends", () => {
  const on = TOUR_STOPS.map(() => true);
  on[0] = false; // no inbox cube
  on[3] = false; // no room open: no composer
  on[4] = false; // nor its doc
  expect(tourNext(-1, on)).toBe(1);
  expect(tourNext(2, on)).toBe(5);
  expect(tourBack(5, on)).toBe(2);
  expect(tourBack(1, on)).toBe(1); // the first stop has no Voltar
  expect(tourNext(7, on)).toBe(null);
  expect(
    tourNext(
      -1,
      TOUR_STOPS.map(() => false),
    ),
  ).toBe(null);
  const tour = createTour();
  tour.start();
  expect(get(tour.state).stop).toBe(0);
  tour.go(3);
  expect(get(tour.state).stop).toBe(3);
  tour.stop();
  tour.go(2); // a stopped tour stays stopped
  expect(get(tour.state).stop).toBe(null);
});

test("every stop has its words in both languages and a place", () => {
  const en = createApplicationCopy("en");
  expect(new Set(TOUR_STOPS.map((stop) => stop.id)).size).toBe(8);
  for (const stop of TOUR_STOPS) {
    expect(stop.selectors.length > 0).toBe(true);
    expect(en(stop.title)).not.toBe(stop.title);
    expect(en(stop.body, { key: "⌘" })).not.toBe(stop.body);
  }
});

test("the card sits beside the area and stays on the screen", () => {
  const screen = { width: 1360, height: 860 },
    card = { width: 300, height: 170 };
  // the rail's cube, at the left: the card on its right
  expect(
    placeCard({ x: 8, y: 14, width: 56, height: 56 }, card, screen),
  ).toEqual({ x: 76, y: 14 });
  // the doc, at the right: the card on its left
  expect(
    placeCard({ x: 1000, y: 60, width: 340, height: 700 }, card, screen).x,
  ).toBe(1000 - 12 - 300);
  // the composer, wide: above it
  expect(
    placeCard({ x: 360, y: 780, width: 640, height: 60 }, card, screen),
  ).toEqual({ x: 360, y: 780 - 12 - 170 });
  // near the bottom: kept inside
  expect(
    placeCard({ x: 8, y: 820, width: 56, height: 32 }, card, screen).y,
  ).toBe(860 - 12 - 170);
});

test("handles follow the web's rules", () => {
  expect(checkHandle("ana")).toEqual({ ok: true, handle: "ana" });
  expect(checkHandle("  @Ana.Silva_2 ")).toEqual({
    ok: true,
    handle: "ana.silva_2",
  });
  expect(checkHandle("joão")).toEqual({ ok: true, handle: "joao" });
  expect(checkHandle("a")).toEqual({ ok: false, note: "invalid" });
  expect(checkHandle("a".repeat(24)).ok).toBe(true);
  expect(checkHandle("a".repeat(25))).toEqual({ ok: false, note: "invalid" });
  expect(checkHandle("-ana")).toEqual({ ok: false, note: "invalid" });
  expect(checkHandle("ana silva")).toEqual({ ok: false, note: "invalid" });
  expect(checkHandle("")).toEqual({ ok: false, note: "invalid" });
  // The agents' names and deco.chat's own words (shared/mention.ts RESERVED_HANDLES) are reserved, as on the server.
  for (const reserved of [
    "claude",
    "agent",
    "codex",
    "claude-2",
    "agent-123",
    "todos",
    "sala",
    "room",
    "vibe",
    "Admin",
  ])
    expect(checkHandle(reserved)).toEqual({ ok: false, note: "reserved" });
  for (const person of ["claude-1234", "claudette", "agent-x", "my-claude"])
    expect(checkHandle(person).ok).toBe(true);
  expect(cleanName("  Ana   Teste ")).toBe("Ana Teste");
  expect(cleanName("   ")).toBe(null);
  expect(cleanName("a".repeat(61))).toBe(null);
});

test("the rooms search finds every word without accents", () => {
  const rooms = [
    org("a", "Lançamento Osklen"),
    org("b", "Viagem pra SP"),
    org("c", "Osklen · QA"),
  ];
  const ids = (q: string) => matchingRooms(rooms, q).map((room) => room.id);
  expect(ids("")).toEqual(["a", "b", "c"]);
  expect(ids("osklen")).toEqual(["a", "c"]);
  expect(ids("lancamento")).toEqual(["a"]);
  expect(ids("osklen qa")).toEqual(["c"]);
  expect(ids("nada")).toEqual([]);
});

test("the welcome is filled with your name and the server's @, and saves only what changed", async () => {
  const h = await fixture();
  let s = get(h.owner.state);
  expect(s.visible).toBe(true);
  expect(s.step).toBe("welcome");
  expect(s.name).toBe("Ana Teste");
  expect(s.handle).toBe("ana-teste");
  expect(s.rooms?.map((room) => room.id)).toEqual(["r1", "r2"]);
  expect(s.domain).toBe("test.com");
  h.owner.act("continue");
  await settle();
  expect(h.calls).toEqual([]); // nothing changed: nothing saved
  expect(get(h.owner.state).step).toBe("rooms");
  h.owner.act("back");
  h.owner.editHandle("@Ana.S");
  h.owner.act("continue");
  await settle();
  expect(h.calls).toEqual(["handle:ana.s"]);
  s = get(h.owner.state);
  expect(s.step).toBe("rooms");
  expect(s.handle).toBe("ana.s");
  h.dispose();
});

test("an @ that can't be one says so at once; a taken one when Continuar saves it", async () => {
  const h = await fixture({
    api: { setHandle: async () => ({ error: "taken" }) },
  });
  h.owner.editHandle("a b");
  expect(get(h.owner.state).note).toBe("invalid");
  // A reserved @ (an agent's name, @todos) says so at once too.
  h.owner.editHandle("claude");
  expect(get(h.owner.state).note).toBe("reserved");
  h.owner.act("continue");
  await settle();
  expect(get(h.owner.state).note).toBe("reserved");
  h.owner.editHandle("bia");
  expect(get(h.owner.state).note).toBe(null); // taken waits for Continuar
  h.owner.act("continue");
  await settle();
  expect(get(h.owner.state).note).toBe("taken");
  expect(get(h.owner.state).step).toBe("welcome");
  h.dispose();
});

test("a row's Entrar joins at once and the row stays as Na sala; Continuar opens it and starts the tour", async () => {
  const h = await fixture();
  h.owner.act("skip");
  expect(get(h.owner.state).step).toBe("rooms");
  await h.owner.join("r2");
  expect(get(h.owner.state).joins).toEqual({ r2: "joined" });
  expect(get(h.owner.state).rooms?.length).toBe(2);
  h.owner.act("continue");
  await settle();
  expect(get(h.owner.state).visible).toBe(false);
  expect(h.flags.get(ONBOARDING_DONE)).toBe("1");
  expect(h.navigation).toEqual([{ roomId: "r2" }]);
  expect(h.tours.length).toBe(1);
  h.dispose();
});

test("a failed join says so on its row", async () => {
  const h = await fixture({
    api: {
      join: async () => {
        throw Error("forbidden");
      },
    },
  });
  h.owner.act("skip");
  await h.owner.join("r1");
  expect(get(h.owner.state).joins).toEqual({ r1: "failed" });
  h.dispose();
});

test("Criar uma sala creates the room in the field, which opens, then the tour", async () => {
  const h = await fixture();
  h.owner.act("skip");
  h.owner.openCreate();
  expect(get(h.owner.state).creating).toBe(true);
  h.owner.editRoom("Viagem pra SP com a Bia");
  h.owner.act("continue");
  await settle();
  expect(h.navigation).toEqual([{ roomId: "bbbbbb" }]);
  expect(get(h.owner.state).visible).toBe(false);
  expect(h.tours.length).toBe(1);
  h.dispose();
});

test("finished on this browser, it does not come back; another account's identity resets it", async () => {
  const done = await fixture({ flags: [ONBOARDING_DONE] });
  expect(get(done.owner.state).visible).toBe(false);
  done.dispose();
  const h = await fixture({ email: "ana@gmail.com" });
  // no company: nothing to join, the field opens on the rooms step
  expect(get(h.owner.state).rooms).toEqual([]);
  expect(get(h.owner.state).domain).toBe("");
  h.dispose();
});
