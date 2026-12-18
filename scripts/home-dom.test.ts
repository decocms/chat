// Component-level Happy DOM fixtures only. No Worker, real browser, auth or room is represented.
import { afterEach, expect, spyOn, test } from "bun:test";
import { plugin } from "bun";
import { readFileSync } from "node:fs";
import { compile, compileModule } from "svelte/compiler";
import { Window } from "happy-dom";
import { get, writable } from "svelte/store";
import { createPersonalSession } from "../web/features/home/personal";
import { createRoomsSession } from "../web/features/rooms/session";
import { createNewRoomSession } from "../web/features/home/session";
import { createAccountSession } from "../web/features/account/session";
import { createApplicationInbox } from "../web/features/application/inbox";
import { createComposerDrafts } from "../web/features/composer/drafts";
import type { HomeApi } from "../web/features/home/api";
import type { MeResult, RoomSearchResult } from "../shared/schemas";
import type { AccountApi } from "../web/features/account/api";
import type { RoomTarget } from "../web/features/home/model";
import type { OnboardingApi } from "../web/features/onboarding/api";
import { tour } from "../web/features/onboarding/tour";
import { createOnboardingSession } from "../web/features/onboarding/session";
import type { InboxMention, InboxTask } from "../web/app/types";
import { createPwaService } from "../web/features/pwa/service";
import {
  deferred,
  homeApi,
  manualClock,
  me,
  room,
  settle,
} from "./home-fixtures";
const environment = new Window({ url: "https://deco-chat.test/" });
for (const name of [
  "window",
  "document",
  "navigator",
  "location",
  "Notification",
  "localStorage",
  "StorageEvent",
  "Node",
  "Element",
  "HTMLElement",
  "HTMLInputElement",
  "HTMLButtonElement",
  "HTMLFormElement",
  "HTMLAnchorElement",
  "HTMLImageElement",
  "Image",
  "HTMLMediaElement",
  "HTMLSelectElement",
  "HTMLTextAreaElement",
  "SVGElement",
  "DocumentFragment",
  "Text",
  "Comment",
  "MutationObserver",
  "ResizeObserver",
  "Event",
  "MouseEvent",
  "PointerEvent",
  "KeyboardEvent",
  "CustomEvent",
  "getComputedStyle",
  "matchMedia",
  "requestAnimationFrame",
  "cancelAnimationFrame",
]) {
  const value =
    name === "window" ? environment : Reflect.get(environment, name);
  Object.defineProperty(globalThis, name, {
    value:
      typeof value === "function" &&
      [
        "getComputedStyle",
        "matchMedia",
        "requestAnimationFrame",
        "cancelAnimationFrame",
      ].includes(name)
        ? value.bind(environment)
        : value,
    configurable: true,
    writable: true,
  });
}
plugin({
  name: "home-components",
  setup(build) {
    build.onLoad({ filter: /\.svelte\.js$/ }, (args) => ({
      contents: compileModule(readFileSync(args.path, "utf8"), {
        filename: args.path,
        generate: "client",
      }).js.code,
      loader: "js",
    }));
    build.onLoad({ filter: /\.svelte$/ }, (args) => ({
      contents: compile(readFileSync(args.path, "utf8"), {
        filename: args.path,
        generate: "client",
        css: "injected",
      }).js.code,
      loader: "js",
    }));
  },
});
const { mount, unmount, flushSync, tick } = await import("svelte");
const { default: Home } = await import("../web/features/home/HomePanel.svelte");
const { default: Onboarding } =
  await import("../web/features/onboarding/Onboarding.svelte");
const { default: NoticeHarness } = await import("./notice-harness.svelte");
const { default: WaitList } =
  await import("../web/features/home/WaitList.svelte");
const { default: AppNavigation } =
  await import("../web/features/app-navigation/AppNavigation.svelte");
const { default: NavigationDialogs } =
  await import("../web/features/app-navigation/AppNavigationDialogs.svelte");
const { default: RoomTile } =
  await import("../web/features/home/RoomTile.svelte");
const { default: ApplicationShellHarness } =
  await import("./application-shell-harness.svelte");
const { shellFixture } = await import("./application-shell-fixtures");
const { default: ApplicationRoomShellHarness } =
  await import("./application-room-shell-harness.svelte");
const { default: RoomShellHarness } =
  await import("./room-shell-harness.svelte");
const { createRoomResources } =
  await import("../web/features/application/roomResources");
const { createCallHub, setCallHub } = await import("../web/features/call/hub");
const { canRenameThread } =
  await import("../web/features/room-sidebar/threadActions");
import type { Room, RoomEvent } from "../shared/room";
import type { InboxThread, OrgRoom } from "../shared/schemas";
import type { CallApi } from "../web/features/call/callApi";
import { CALL_THREAD } from "../shared/call";
import type { RoomScopeBrowser } from "../web/features/room-scope/types";
import type { RoomLayoutBrowser } from "../web/features/room-layout/types";
const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const dispose of cleanups.splice(0).reverse()) dispose();
  document.body.replaceChildren();
  localStorage.clear();
});
const flush = async () => {
  await settle();
  flushSync();
  await tick();
};
// An actual lazy module can require a compiler/import task beyond tick(). Wait
// for the real feature node, never treat its loading placeholder as readiness.
const waitForView = async (root: ParentNode, selector: string) => {
  const deadline = Date.now() + 4_000;
  while (!root.querySelector(selector) && Date.now() < deadline) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    await flush();
  }
  expect(root.querySelector(selector)).not.toBeNull();
};
test("direct application shell renders Home/Archive and the required room snippet, then releases document owners", async () => {
  const h = shellFixture(),
    target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(ApplicationShellHarness, {
      target,
      props: { services: h.services, effects: h.effects },
    }),
  );
  await flush();
  expect(target.querySelector("[data-app-shell]") !== null).toBe(true);
  expect(h.services.active()).toBe(true);
  expect(h.languages).toEqual(["document:en"]);
  await waitForView(target, "[data-app-navigation]");
  const navigation = target.querySelector("[data-app-navigation]");
  expect(navigation).not.toBeNull();
  h.services.actions.archived();
  await flush();
  await waitForView(target, '[data-view="archived"]');
  expect(target.querySelector('[data-view="archived"]') !== null).toBe(true);
  h.services.actions.navigate({ roomId: "aaaaaa" });
  await flush();
  expect(target.querySelector("[data-test-room-snippet]") !== null).toBe(true);
  expect(target.querySelector("[data-app-navigation]")).toBe(navigation);
  expect(
    target.querySelector("[data-application-route] [data-test-room-snippet]"),
  ).not.toBeNull();
  h.services.actions.home();
  await flush();
  // A desktop's Home, once you have rooms, lands in the smart Inbox's room (Pamela, 2026-12-17), in place of `/`.
  await flush();
  expect(new URL(h.href()).pathname).toBe(`/b/si${"0".repeat(20)}`);
  expect(target.querySelector("[data-test-room-snippet]")).not.toBeNull();
  expect(target.querySelector("[data-app-navigation]")).toBe(navigation);
  flushSync(() => {
    void unmount(component);
  });
  await flush();
  expect(h.services.active()).toBe(false);
  expect(h.stopped).toContain("theme");
  expect(h.stopped).toContain("navigation");
  expect(h.stopped).toContain("pop");
});
async function desktopHomeMe(answer: (read: number) => Promise<Response>) {
  environment.happyDOM.setViewport({ width: 1440, height: 900 });
  cleanups.push(() =>
    environment.happyDOM.setViewport({ width: 1024, height: 768 }),
  );
  const { createHomeApi } = await import("../web/features/home/api");
  let reads = 0;
  const api = createHomeApi(() => answer(++reads));
  // The smart Inbox never answers here: these tests stay on `/` (its spinner), about /api/me.
  const h = shellFixture({
    me: api.me,
    smartInbox: () => new Promise(() => {}),
  });
  const target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(ApplicationShellHarness, {
      target,
      props: { services: h.services, effects: h.effects },
    }),
  );
  cleanups.push(() =>
    flushSync(() => {
      void unmount(component);
    }),
  );
  await flush();
  await waitForView(target, "[data-home-inbox]");
  return {
    target,
    personal: h.services.personal,
    reads: () => reads,
    retry: () =>
      [...target.querySelectorAll("button")].find(
        (button) =>
          (button.getAttribute("aria-label") ?? button.textContent?.trim()) ===
          "Try again",
      ),
  };
}
test("desktop Home retries a failed first Me once per click until the list loads", async () => {
  // The DM list is the smart Inbox sidebar's DMs tab (the last tab picked, this browser).
  localStorage.setItem("vb:smart-sidebar", "dms");
  const second = deferred<Response>();
  const failure = () => new Response("Internal Server Error", { status: 500 });
  const h = await desktopHomeMe(async (read) =>
    read === 1 ? failure() : read === 2 ? second.promise : Response.json(me()),
  );
  expect(h.reads()).toBe(1);
  expect(get(h.personal.state).error).toBe("HTTP 500");
  const first = h.retry();
  expect(first?.disabled).toBe(false);
  first!.click();
  first!.click();
  await flush();
  expect(h.reads()).toBe(2);
  expect(
    h.target.querySelector('[data-home-inbox] [role="status"]'),
  ).toBeTruthy();
  second.resolve(failure());
  await flush();
  await flush();
  expect(h.reads()).toBe(2);
  expect(get(h.personal.state).error).toBe("HTTP 500");
  const again = h.retry();
  expect(again?.disabled).toBe(false);
  again!.click();
  await waitForView(h.target, "[data-home-dms] [data-dm-nav]");
  expect(h.reads()).toBe(3);
  expect(h.personal.peek()?.email).toBe("me@test.com");
  expect(h.retry()).toBeUndefined();
});
test("desktop Home keeps the loaded list without a retry button when refreshing Me fails", async () => {
  // The DM list is the smart Inbox sidebar's DMs tab (the last tab picked, this browser).
  localStorage.setItem("vb:smart-sidebar", "dms");
  const h = await desktopHomeMe(async (read) =>
    read === 1
      ? Response.json(me())
      : new Response("Internal Server Error", { status: 500 }),
  );
  const selector = "[data-home-dms] [data-dm-nav]";
  await waitForView(h.target, selector);
  const list = h.target.querySelector(selector);
  await h.personal.refresh();
  await flush();
  expect(h.reads()).toBe(2);
  expect(get(h.personal.state).error).toBe("HTTP 500");
  expect(h.target.querySelector(selector)).toBe(list);
  expect(h.retry()).toBeUndefined();
});
test("Inbox → a DM → another DM → Inbox keeps the one DM list: the same nodes, nothing remounted", async () => {
  // The DM list is the smart Inbox sidebar's DMs tab (the last tab picked, this browser).
  localStorage.setItem("vb:smart-sidebar", "dms");
  const h = shellFixture(),
    target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(ApplicationShellHarness, {
      target,
      props: { services: h.services, effects: h.effects },
    }),
  );
  cleanups.push(() =>
    flushSync(() => {
      void unmount(component);
    }),
  );
  await flush();
  h.services.actions.home();
  await flush();
  await waitForView(target, "[data-home-dms] [data-dm-nav]");
  const nav = target.querySelector("[data-dm-nav]")!;
  const nodes = () => [
    ...target.querySelectorAll(
      "[data-dm-nav] li, [data-dm-nav] img, [data-dm-nav] svg",
    ),
  ];
  const before = nodes();
  expect(before.length).toBeGreaterThan(0);
  let remounted = 0;
  for (const go of [
    () => h.services.actions.navigate({ roomId: "dm000000000000000000aa" }),
    () => h.services.actions.navigate({ roomId: `dm${"b".repeat(20)}` }),
    () => h.services.actions.home(),
  ]) {
    go();
    await flush();
    expect(target.querySelectorAll("[data-dm-nav]").length).toBe(1);
    expect(target.querySelector("[data-dm-nav]")).toBe(nav);
    remounted += before.filter((node) => !node.isConnected).length;
  }
  // A DM's own foot (your agents for it, from its RoomScene through dmFoot.ts) shows in the shell's user center.
  const { dmFoot } = await import("../web/features/application/dmFoot");
  const { createRawSnippet } = await import("svelte");
  dmFoot.set(
    createRawSnippet(() => ({
      render: () => "<div data-test-dm-foot>Your agents</div>",
    })),
  );
  await flush();
  // Home lands in the smart Inbox's room (Pamela, 2026-12-17): a room, so its agents show too, as in any room (no
  // banner over the composer: Pamela, 2026-12-17, "melhor deixar do jeito default").
  expect(
    target.querySelector("[data-home-dms] [data-test-dm-foot]")?.textContent,
  ).toBe("Your agents");
  h.services.actions.navigate({ roomId: "dm000000000000000000aa" });
  await flush();
  expect(
    target.querySelector("[data-home-dms] [data-test-dm-foot]")?.textContent,
  ).toBe("Your agents");
  // DM → DM: the section's node stays; between the two rooms' agents it shows the skeleton, never nothing.
  const section = target.querySelector("[data-dm-agents]")!;
  dmFoot.set(null);
  await flush();
  expect(target.querySelector("[data-dm-agents]")).toBe(section);
  expect(section.querySelector('[data-agent-foot="loading"]')).not.toBeNull();
  h.services.actions.navigate({ roomId: `dm${"b".repeat(20)}` });
  await flush();
  expect(target.querySelector("[data-dm-agents]")).toBe(section);
  console.log(
    `DM list across Inbox → DM → DM → Inbox: ${before.length} nodes, ${remounted} remounted`,
  );
  expect(remounted).toBe(0);
});
test("an alert moves its DM to the top of the list at once, sliding, with the same nodes", async () => {
  // The DM list is the smart Inbox sidebar's DMs tab (the last tab picked, this browser).
  localStorage.setItem("vb:smart-sidebar", "dms");
  const dm = (letter: string, updated_at: number) =>
    room(`dm${letter.repeat(20)}`, {
      dm: 1,
      updated_at,
      members: `me@test.com,${letter}@test.com`,
    });
  const h = shellFixture({
      me: async () => me({ books: [dm("a", 300), dm("b", 200), dm("c", 100)] }),
    }),
    target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(ApplicationShellHarness, {
      target,
      props: { services: h.services, effects: h.effects },
    }),
  );
  cleanups.push(() =>
    flushSync(() => {
      void unmount(component);
    }),
  );
  await flush();
  h.services.actions.home();
  await flush();
  await waitForView(target, `[data-dm-nav] li[data-dm="dm${"c".repeat(20)}"]`);
  const rows = () => [
    ...target.querySelectorAll<HTMLElement>("[data-dm-nav] li[data-dm]"),
  ];
  const talked = () =>
    rows()
      .map((row) => row.dataset.dm!)
      .filter((id) => id !== "dm000000000000000000aa");
  expect(talked()).toEqual([
    `dm${"a".repeat(20)}`,
    `dm${"b".repeat(20)}`,
    `dm${"c".repeat(20)}`,
  ]);
  const before = rows();
  // Happy DOM lays nothing out: each row is 40px under the one before it, and the slides are recorded.
  const proto = HTMLElement.prototype;
  const rect = proto.getBoundingClientRect,
    animate = proto.animate;
  const slides: { id: string; from: unknown }[] = [];
  proto.getBoundingClientRect = function (this: HTMLElement) {
    const index = this.matches("li[data-dm]")
      ? [...(this.parentElement?.children ?? [])].indexOf(this)
      : 0;
    return { top: index * 40, height: 40 } as DOMRect;
  };
  proto.animate = function (
    this: HTMLElement,
    keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
  ) {
    if (!Array.isArray(keyframes)) throw new Error("keyframes");
    slides.push({ id: this.dataset.dm ?? "", from: keyframes[0]?.transform });
    return { id: "" } as Animation;
  } as HTMLElement["animate"];
  try {
    h.services.personal.alerted(`dm${"c".repeat(20)}`, "main");
    await flush();
  } finally {
    proto.getBoundingClientRect = rect;
    proto.animate = animate;
  }
  expect(talked()).toEqual([
    `dm${"c".repeat(20)}`,
    `dm${"a".repeat(20)}`,
    `dm${"b".repeat(20)}`,
  ]);
  // Its red number is there in the same update.
  expect(
    target.querySelector(
      `li[data-dm="dm${"c".repeat(20)}"] [data-state-badge]`,
    ),
  ).not.toBeNull();
  // The rows moved; none was drawn again.
  expect(before.every((row) => row.isConnected)).toBe(true);
  expect(new Set(rows())).toEqual(new Set(before));
  // The row that went up slides from where it was (two rows down); the ones it passed slide down one.
  expect(slides).toEqual([
    { id: `dm${"c".repeat(20)}`, from: "translateY(80px)" },
    { id: `dm${"a".repeat(20)}`, from: "translateY(-40px)" },
    { id: `dm${"b".repeat(20)}`, from: "translateY(-40px)" },
  ]);
});
test("direct Account composition preserves profile confirmation and supplies real notification/agent snippets", async () => {
  const h = shellFixture(),
    target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(ApplicationShellHarness, {
      target,
      props: { services: h.services, effects: h.effects },
    }),
  );
  cleanups.push(() =>
    flushSync(() => {
      void unmount(component);
    }),
  );
  await flush();
  h.services.actions.openAccount("profile");
  await flush();
  await waitForView(document, "#account-name");
  const name = document.querySelector<HTMLInputElement>("#account-name")!;
  expect(name !== null).toBe(true);
  name.value = "Shell Name";
  name.dispatchEvent(new Event("input", { bubbles: true }));
  name
    .closest("form")!
    .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await flush();
  expect(h.names).toEqual(["Shell Name"]);
  expect(get(h.services.account.state).phase).toBe("confirming");
  h.canonical(me({ name: "Shell Name" }));
  await h.services.personal.refresh();
  await flush();
  expect(get(h.services.account.state).phase).toBe("idle");
  h.services.actions.openAccount();
  await flush();
  expect(document.querySelector("[data-notifications]") !== null).toBe(true);
  expect(document.querySelector("[data-setup-instructions]") !== null).toBe(
    true,
  );
});
test("you in the user center open the settings page: every section on it, leaving closes it, sign out runs the application flow", async () => {
  const h = shellFixture(),
    target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(ApplicationShellHarness, {
      target,
      props: { services: h.services, effects: h.effects },
    }),
  );
  cleanups.push(() =>
    flushSync(() => {
      void unmount(component);
    }),
  );
  await flush();
  await waitForView(target, "a[data-account-row]");
  // A plain click on a data-nav link: the shell follows it in place.
  const row = target.querySelector<HTMLAnchorElement>("a[data-account-row]")!;
  h.navigate(new MouseEvent("click", { button: 0, cancelable: true }), row);
  await waitForView(document, "#account-name");
  expect(new URL(h.href()).pathname).toBe("/settings");
  expect(get(h.services.state).route.kind).toBe("settings");
  expect(get(h.services.account.state).open).toBe(true);
  // One page, one anchor per section (the sidebar's rows).
  for (const id of ["profile", "agents", "cloud", "device"])
    expect(document.getElementById(id) !== null).toBe(true);
  expect(document.querySelector("[data-notifications]") !== null).toBe(true);
  // This device: no push here, so the Notifications switch is off and disabled; Sound is on and saves locally.
  const notify = document.querySelector<HTMLButtonElement>(
    "#settings-notifications",
  )!;
  expect(notify.getAttribute("aria-checked")).toBe("false");
  expect(notify.disabled).toBe(true);
  const sound = document.querySelector<HTMLButtonElement>("#settings-sound")!;
  expect(sound.getAttribute("aria-checked")).toBe("true");
  sound.click();
  await flush();
  expect(sound.getAttribute("aria-checked")).toBe("false");
  expect(localStorage.getItem("vb.sound")).toBe("");
  expect(document.querySelector("[data-user-menu]")).toBeNull();
  // Going home leaves the page: the account session closes with it.
  h.services.actions.home();
  const left = Date.now() + 2_000;
  while (get(h.services.account.state).open && Date.now() < left) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await flush();
  }
  expect(get(h.services.account.state).open).toBe(false);
  h.services.actions.openAccount();
  await waitForView(document, "#account-name");
  const signOut = [
    ...document.querySelectorAll<HTMLButtonElement>("button"),
  ].find((button) =>
    /^(Sair|Sign out)$/.test(button.textContent?.trim() ?? ""),
  )!;
  signOut.click();
  const deadline = Date.now() + 2_000;
  while (!h.documents.includes("/") && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await flush();
  }
  expect(h.documents).toEqual(["/login?out=1"]);
});
test("a phone's Settings bar is only a back: it returns to the page you came from, or Home when Settings loaded first (Gimenes #4068)", async () => {
  async function open(href?: string) {
    const h = shellFixture({}, { href }),
      target = document.createElement("div");
    document.body.append(target);
    const component = flushSync(() =>
      mount(ApplicationShellHarness, {
        target,
        props: { services: h.services, effects: h.effects },
      }),
    );
    cleanups.push(() =>
      flushSync(() => {
        void unmount(component);
      }),
    );
    await flush();
    return { h, target };
  }
  // From Home: the account row opens Settings; back is the browser's back.
  const from = await open();
  await waitForView(from.target, "a[data-account-row]");
  from.h.navigate(
    new MouseEvent("click", { button: 0, cancelable: true }),
    from.target.querySelector<HTMLAnchorElement>("a[data-account-row]")!,
  );
  await waitForView(document, "#account-name");
  const nav = from.target.querySelector("[data-app-navigation]")!;
  expect(nav.querySelector("[data-room-switcher]")).toBeNull();
  const back = nav.querySelector<HTMLButtonElement>("[data-phone-back]")!;
  expect(back.className.split(/\s+/)).toContain("md:hidden");
  back.click();
  expect(from.h.backs).toEqual(["https://deco-chat.test/settings"]);
  // Settings loaded first: nothing of this app to go back to, so back goes Home. On a phone: a computer's `/` lands
  // in the smart Inbox (Pamela, 2026-12-17).
  environment.happyDOM.setViewport({ width: 390, height: 844 });
  cleanups.push(() =>
    environment.happyDOM.setViewport({ width: 1024, height: 768 }),
  );
  const direct = await open("https://deco-chat.test/settings");
  await waitForView(document, "#account-name");
  direct.target
    .querySelector<HTMLButtonElement>(
      "[data-app-navigation] [data-phone-back]",
    )!
    .click();
  await flush();
  expect(direct.h.backs).toEqual([]);
  expect(new URL(direct.h.href()).pathname).toBe("/");
});
test("connected old creator controls cannot edit or submit a replacement opening before DOM flush", async () => {
  let creates = 0;
  const h = shellFixture({
      startRoom: async () => {
        creates++;
        return { id: "bbbbbb", unknown: [], invited: [], cost: 0 };
      },
    }),
    target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(ApplicationShellHarness, {
      target,
      props: { services: h.services, effects: h.effects },
    }),
  );
  cleanups.push(() =>
    flushSync(() => {
      void unmount(component);
    }),
  );
  await flush();
  const creator = h.services.navigation.creator;
  creator.open();
  creator.edit("Preserved new draft");
  await flush();
  await waitForView(document, "#new-room");
  const oldInput = document.querySelector<HTMLTextAreaElement>("#new-room")!,
    oldForm = oldInput.closest("form")!;
  creator.close();
  creator.open();
  expect(oldForm.isConnected).toBe(true);
  oldInput.value = "Stale outgoing draft";
  oldInput.dispatchEvent(new Event("input", { bubbles: true }));
  oldForm.dispatchEvent(
    new Event("submit", { bubbles: true, cancelable: true }),
  );
  expect(get(h.services.personal.draft).create).toBe("Preserved new draft");
  expect(creates).toBe(0);
  await flush();
  const fresh = document.querySelector<HTMLTextAreaElement>("#new-room")!;
  expect(fresh.value).toBe("Preserved new draft");
  fresh
    .closest("form")!
    .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await flush();
  expect(creates).toBe(1);
  expect(h.href()).toContain("/b/bbbbbb");
});
test("Home waits use one avatar language: people circles, agents and chat squares", async () => {
  const wait = (ref: string, author: string, author_name: string) => ({
    book_id: "aaaaaa",
    room: "Room",
    ref,
    thread: "main",
    topic: null,
    author,
    author_name,
    text: `wait ${ref}`,
    ts: 1,
  });
  const waits = [
    wait("m1", "friend@test", "Friend"),
    wait("m2", "ai", "chat"),
    wait("a3", "me@test", "Me"),
  ];
  const expected = [
    ["person", ""],
    ["chat", ""],
    ["agent", "✻"],
  ];
  // Agent marks say so (data-avatar), chat uses the app icon; any other Studio avatar is a person only when round.
  const shapes = (root: ParentNode) =>
    [...root.querySelectorAll("[data-avatar], [data-slot=avatar]")].map((el) =>
      el.getAttribute("data-avatar") === "agent"
        ? ["agent", el.textContent?.trim()]
        : el.getAttribute("data-avatar") === "chat"
          ? ["chat", ""]
          : [el.classList.contains("rounded-full") ? "person" : "", ""],
    );
  const home = document.createElement("div");
  document.body.append(home);
  const list = flushSync(() =>
    mount(WaitList, {
      target: home,
      props: {
        waits,
        people: me(),
        rooms: { state: writable({ pending: {}, issues: {} }) },
        lang: "en",
        ago: () => "now",
        onnavigate: () => {},
      },
    }),
  );
  cleanups.push(() =>
    flushSync(() => {
      void unmount(list);
      home.remove();
    }),
  );
  await flush();
  expect(shapes(home)).toEqual(expected);
});
test("everyone has the smart Inbox: the sidebar is Conversas | DMs, no Inbox row, and the cube opens the smart Inbox", async () => {
  let fails = true;
  const id = "si" + "0".repeat(20);
  const h = shellFixture({
    smartInbox: async () => {
      if (fails) throw new Error("down");
      return { id };
    },
  });
  const target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(ApplicationShellHarness, {
      target,
      props: { services: h.services, effects: h.effects },
    }),
  );
  cleanups.push(() =>
    flushSync(() => {
      void unmount(component);
    }),
  );
  await flush();
  h.services.actions.navigate({ roomId: "dm000000000000000000aa" });
  await waitForView(target, "[data-home-tabs]");
  // Conversas | DMs, and no Inbox row (the cube is the Inbox), with no flag in /api/me.
  expect(
    [...target.querySelectorAll("[data-home-tab]")].map((tab) =>
      tab.getAttribute("data-home-tab"),
    ),
  ).toEqual(["all", "dms"]);
  expect(target.querySelector("[data-home-inbox-desk]")).toBeNull();
  const cube = () =>
    target.querySelector<HTMLButtonElement>("[data-tour=inbox] button")!;
  // The first open makes the room: when it fails, the Home opens.
  cube().click();
  await flush();
  expect(new URL(h.href()).pathname).toBe("/");
  fails = false;
  cube().click();
  await flush();
  expect(new URL(h.href()).pathname).toBe(`/b/${id}`);
});
test("global Inbox (/?inbox) rejects old connected account controls and closes on identity replacement", async () => {
  const h = shellFixture({
    inboxThreads: async () => ({
      threads: [
        {
          book_id: "aaaaaa",
          room: "Room",
          thread: "e1",
          title: "Question thread",
          why: ["mentioned"],
          creator: "friend@test",
          creator_agent: null,
          last: null,
          ts: 1,
          done: false,
          status: "todo",
          tasks: { done: 0, total: 0 },
        },
      ],
    }),
  });
  h.canonical(me());
  const target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(ApplicationShellHarness, {
      target,
      props: { services: h.services, effects: h.effects },
    }),
  );
  cleanups.push(() =>
    flushSync(() => {
      void unmount(component);
    }),
  );
  await flush();
  h.services.actions.navigate("https://deco-chat.test/?inbox");
  await flush();
  await waitForView(
    target,
    "[data-inbox-nav] [data-thread-inbox-row]:not([data-conversa-room])",
  );
  const go = target.querySelector<HTMLButtonElement>(
    "[data-thread-inbox-row]:not([data-conversa-room])",
  )!;
  expect(go.textContent).toContain("Question thread");
  expect(h.services.personal.peek()?.email).toBe("me@test.com");
  h.canonical(me({ email: "other@test" }));
  await h.services.personal.refresh();
  const before = h.href();
  go.click();
  await settle();
  expect(h.href()).toBe(before);
  await flush();
  // The page reopens the Inbox for the new account: the old row is gone.
  expect(go.isConnected).toBe(false);
});
test("a phone's Inbox has room invites and message requests on top, with their actions; Entrar joins and opens the room (Pamela, 2026-12-09)", async () => {
  environment.happyDOM.setViewport({ width: 400, height: 800 });
  cleanups.push(() =>
    environment.happyDOM.setViewport({ width: 1024, height: 768 }),
  );
  const h = shellFixture();
  h.canonical(
    me({
      invites: [
        {
          book_id: "bbbbbb",
          title: "Trip",
          icon: null,
          inviter: "ana@test.com",
          inviter_name: "Ana",
          inviter_avatar: null,
          people: 3,
          created_at: 1,
        },
      ],
      requests: [
        { email: "bia@test.com", name: "Bia", avatar: null, msg: "hi there" },
      ],
    }),
  );
  const target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(ApplicationShellHarness, {
      target,
      props: { services: h.services, effects: h.effects },
    }),
  );
  cleanups.push(() =>
    flushSync(() => {
      void unmount(component);
    }),
  );
  await flush();
  h.services.actions.navigate("https://deco-chat.test/?inbox");
  await flush();
  await waitForView(target, '[data-home-invites] [data-request="room:bbbbbb"]');
  const section = target.querySelector<HTMLElement>("[data-home-invites]")!;
  expect(section.textContent).toContain("Invites and requests");
  const request = section.querySelector<HTMLElement>(
    '[data-request="dm:bia@test.com"]',
  )!;
  expect(request.textContent).toContain("Bia");
  expect(request.textContent).toContain("hi there");
  expect(
    [...request.querySelectorAll("button")].some(
      (button) => button.textContent?.trim() === "Accept",
    ),
  ).toBe(true);
  const invite = section.querySelector<HTMLElement>(
    '[data-request="room:bbbbbb"]',
  )!;
  expect(invite.textContent).toContain("Trip");
  expect(invite.textContent).toContain("Ana invited you");
  // Not "all caught up": they wait for you.
  expect(target.querySelector("[data-home-inbox-zero]")).toBeNull();
  const join = [...invite.querySelectorAll("button")].find(
    (button) => button.textContent?.trim() === "Join",
  )!;
  expect(invite.querySelector('button[aria-label="Decline"]') !== null).toBe(
    true,
  );
  join.click();
  await settle();
  expect(new URL(h.href()).pathname).toBe("/b/bbbbbb");
});
async function actualRoomShell(overrides: Partial<HomeApi> = {}) {
  const h = shellFixture(overrides),
    resources = createRoomResources();
  h.services.start();
  await settle();
  h.services.actions.navigate({ roomId: "aaaaaa" });
  const browser: RoomScopeBrowser = {
    origin: "https://deco-chat.test",
    href: h.href,
    historyState: () => window.history.state,
    history: window.history,
    storage: localStorage,
    fetcher: async () =>
      new Response(JSON.stringify({ connections: [] }), {
        headers: { "content-type": "application/json" },
      }),
    iosStandalone: false,
    visible: () => true,
    listenVisibility: () => () => {},
    openExternal: () => {},
    awarenessColor: () => "#112233",
    enqueue: queueMicrotask,
  };
  const layoutBrowser: RoomLayoutBrowser = {
    href: h.href,
    state: () => window.history.state,
    history: window.history,
    storage: localStorage,
    schedule: h.timer.clock.schedule,
    cancel: h.timer.clock.cancel,
    enqueue: queueMicrotask,
  };
  const target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(RoomShellHarness, {
      target,
      props: {
        presentation: { services: h.services },
        resources,
        browser,
        layoutBrowser,
      },
    }),
  );
  cleanups.push(() => {
    flushSync(() => {
      void unmount(component);
    });
    h.services.dispose();
    resources.dispose();
  });
  const canonical: Room = {
    id: "aaaaaa",
    me: "me@test.com",
    book: { title: "Real composition", owner: "me@test.com" },
    members: ["me@test.com"],
    online: [],
    typing: {},
    suggestions: [],
    doc: "# Canonical document",
    messages: [
      {
        id: 1,
        thread: "main",
        author: "me@test.com",
        text: "Canonical visible message",
        ts: 1,
      },
    ],
    epics: [
      {
        id: "e",
        title: "Canonical epic",
        tasks: [
          {
            id: "t1",
            title: "Canonical task",
            done: false,
            status: "todo",
            owner: "me@test.com",
          },
        ],
      },
    ],
  };
  const publish = (value: Room) => {
    const { id: _id, typing: _typing, ...state } = value;
    const event: RoomEvent = { t: "state", ...state };
    h.connectionCallbacks.at(-1)!.onEvent(event);
  };
  return {
    ...h,
    resources,
    target,
    canonicalPersonal: h.canonical,
    canonical,
    publish,
  };
}
test("real RoomShell uses genuine loading/terminal states and directly renders current canonical features", async () => {
  const h = await actualRoomShell();
  await flush();
  expect(h.target.querySelector('[data-room-status="loading"]') !== null).toBe(
    true,
  );
  expect(h.target.querySelector("[data-composer]")).toBe(null);
  h.publish(h.canonical);
  await flush();
  expect(h.target.querySelector("[data-room-sidebar-panel]") !== null).toBe(
    true,
  );
  expect(h.target.querySelector("[data-room-bar]") !== null).toBe(true);
  // Notifications moved to the avatar menu: no bell in the room header.
  expect(h.target.querySelector("[data-room-bar] [data-notifications]")).toBe(
    null,
  );
  expect(h.target.querySelector("[data-composer]") !== null).toBe(true);
  expect(h.target.querySelector("[data-document]") !== null).toBe(true);
  expect(h.target.textContent).toContain("Canonical visible message");
  h.connectionCallbacks.at(-1)!.onRemoved?.();
  await flush();
  expect(h.target.querySelector('[data-room-status="removed"]') !== null).toBe(
    true,
  );
  expect(h.target.querySelector("[data-composer]")).toBe(null);
  expect(h.target.textContent).not.toContain("Canonical visible message");
});
/** prefers-reduced-motion for this test: the room column opens and shuts at once (geometry.ts). */
function reduceMotion() {
  const media = window.matchMedia;
  window.matchMedia = ((query: string) => {
    const list = media.call(window, query);
    if (!query.includes("prefers-reduced-motion")) return list;
    return new Proxy(list, {
      get: (target, key) => {
        if (key === "matches") return true;
        const value = Reflect.get(target, key, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  }) as typeof window.matchMedia;
  cleanups.push(() => {
    window.matchMedia = media;
  });
}
test("a computer shows Doc and Equipe as visible buttons, never only in ⋮ (Gui #6295): the card beside the chat, then chips in the panel column", async () => {
  // Rule 14 (Obvious before clean) with the side panel (Valls, mocks 1, 3 and 4): with no pane open, the card beside
  // the chat lists every pane by name; a pane from it opens with Equipe as the second chip in the panel column's header.
  // The column's slide is its own test (below): here it opens and shuts at once.
  reduceMotion();
  const h = await actualRoomShell();
  h.publish(h.canonical);
  await flush();
  const at = (selector: string) =>
    h.target.querySelector<HTMLElement>(selector);
  const visible = (pane: string) => {
    const button = at(
      `:is([data-side-panel-card], [data-side-panel-header] [data-side-panel-tabs]) [data-room-pane-button="${pane}"]`,
    );
    return button !== null && button.closest('[role="menu"]') === null;
  };
  const toggle = () => at("[data-room-panel-toggle]")!;
  if (toggle().getAttribute("aria-pressed") === "true") toggle().click();
  await flush();
  // No pane open: the card, with its heading and every pane with its name; the bar has no chips and no +.
  expect(toggle().getAttribute("aria-pressed")).toBe("false");
  expect(at("[data-room-bar] [data-room-pane-button]")).toBe(null);
  expect(at("[data-side-panel-add]")).toBe(null);
  const card = at("[data-side-panel-card]")!;
  expect(card.textContent).toContain("Open in this room");
  expect(card.querySelector('[class*="bg-project-"]')).not.toBeNull();
  expect(
    [...card.querySelectorAll("[data-room-pane-button]")].map((button) =>
      button.getAttribute("data-room-pane-button"),
    ),
  ).toEqual(["doc", "files", "apps", "reminders", "people"]);
  expect(card.textContent).toContain("Team");
  for (const pane of ["doc", "people"]) expect(visible(pane)).toBe(true);
  // A click on the card: that pane and Equipe as chips in the panel column's header, "+" with the rest.
  at('[data-side-panel-card] [data-room-pane-button="files"]')!.click();
  await flush();
  expect(at("[data-side-panel-card]")).toBe(null);
  expect(toggle().getAttribute("aria-pressed")).toBe("true");
  // The panel is a column with its own header (chips, +, expand, ◫); the room's bar has no chips and no ◫.
  expect(at("[data-room-document] [data-side-panel-header]") !== null).toBe(
    true,
  );
  expect(at("[data-room-bar] [data-side-panel-tabs]")).toBe(null);
  expect(at("[data-room-bar] [data-room-panel-toggle]")).toBe(null);
  const chips = () =>
    [
      ...h.target.querySelectorAll(
        "[data-side-panel-header] [data-side-panel-tabs] [data-room-pane-button]",
      ),
    ].map((button) => button.getAttribute("data-room-pane-button"));
  expect(chips()).toEqual(["files", "people"]);
  expect(
    at(
      '[data-side-panel-header] [data-room-pane-button="files"]',
    )!.getAttribute("aria-pressed"),
  ).toBe("true");
  expect(at("[data-side-panel-header] [data-side-panel-add]") !== null).toBe(
    true,
  );
  expect(visible("people")).toBe(true);
  // Each chip closes, Equipe too; the last one leaves the column open on the launcher (Valls, msg 217).
  at('[data-side-panel-tab-close="people"]')!.click();
  await flush();
  expect(chips()).toEqual(["files"]);
  at('[data-side-panel-tab-close="files"]')!.click();
  await flush();
  expect(chips()).toEqual([]);
  expect(at("[data-room-document] [data-side-panel-launcher]") !== null).toBe(
    true,
  );
  // State 3 (Valls): the column stays open with its header (+, ◫ pressed) and the colored tiles in its middle; the
  // card beside the chat is hidden meanwhile (one launcher at a time). Its ◫ closes the column, and the card is back.
  expect(at("[data-room-document] [data-side-panel-header]") !== null).toBe(
    true,
  );
  expect(at("[data-side-panel-header] [data-side-panel-add]") !== null).toBe(
    true,
  );
  expect(at("[data-side-panel-card]")).toBe(null);
  expect(at("[data-room-bar] [data-room-panel-toggle]")).toBe(null);
  expect(toggle().getAttribute("aria-pressed")).toBe("true");
  toggle().click();
  await flush();
  expect(toggle().getAttribute("aria-pressed")).toBe("false");
  expect(at("[data-side-panel-card]") !== null).toBe(true);
  // ◫ with no tab open: the launcher with every pane by name, no chip at all; a tile opens its pane with Equipe as
  // the second chip, as the card does.
  toggle().click();
  await flush();
  const launcher = at("[data-room-document] [data-side-panel-launcher]")!;
  // ◫ from state 1 opens the column (state 3), not a second floating card.
  expect(at("[data-side-panel-header]") !== null).toBe(true);
  expect(at("[data-side-panel-card]")).toBe(null);
  expect(
    [...launcher.querySelectorAll("[data-side-panel-launcher-item] span")].some(
      (tile) => /bg-project-/.test(tile.className),
    ),
  ).toBe(true);
  expect(
    [...launcher.querySelectorAll("[data-side-panel-launcher-item]")].map(
      (button) => button.getAttribute("data-side-panel-launcher-item"),
    ),
  ).toEqual(["doc", "files", "apps", "reminders", "people"]);
  expect(launcher.textContent).toContain("Team");
  expect(chips()).toEqual([]);
  // The keyboard lands on its first pane, and Esc closes it back to the card, with the keyboard on ◫.
  expect(
    document.activeElement?.getAttribute("data-side-panel-launcher-item"),
  ).toBe("doc");
  launcher.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    }),
  );
  await flush();
  expect(at("[data-side-panel-launcher]")).toBe(null);
  expect(at("[data-side-panel-card]") !== null).toBe(true);
  expect(document.activeElement).toBe(toggle());
  toggle().click();
  await flush();
  at('[data-side-panel-launcher-item="doc"]')!.click();
  await flush();
  expect(at("[data-side-panel-launcher]")).toBe(null);
  expect(chips()).toEqual(["doc", "people"]);
  // With tabs open, ◫ and ⌥⌘B always open the panel on an active tab, never tabs with none active and never the
  // launcher (Valls, msg 217).
  const active = () =>
    [
      ...h.target.querySelectorAll(
        '[data-side-panel-header] [data-room-pane-button][aria-pressed="true"]',
      ),
    ].map((button) => button.getAttribute("data-room-pane-button"));
  const shortcut = () =>
    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        code: "KeyB",
        key: "b",
        altKey: true,
        metaKey: /Mac|iPhone|iPad/.test(navigator.platform),
        ctrlKey: !/Mac|iPhone|iPad/.test(navigator.platform),
        bubbles: true,
        cancelable: true,
      }),
    );
  for (const reopen of [() => toggle().click(), shortcut]) {
    at("[data-side-panel-header] [data-room-panel-toggle]")!.click();
    await flush();
    expect(at("[data-side-panel-card]") !== null).toBe(true);
    reopen();
    await flush();
    expect(at("[data-side-panel-launcher]")).toBe(null);
    expect(chips()).toEqual(["doc", "people"]);
    expect(active()).toEqual(["doc"]);
  }
});
test("a room panel tab remeasures when its label, active state or font changes", async () => {
  const { markSqueezed } = await import("../web/features/room-shell/sidePanel");
  const tab = document.createElement("span");
  const title = document.createElement("span");
  title.setAttribute("data-side-panel-chip-title", "");
  tab.append(title);
  const fonts = new window.EventTarget();
  const previousFonts = Object.getOwnPropertyDescriptor(document, "fonts");
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: fonts,
  });
  cleanups.push(() => {
    if (previousFonts) Object.defineProperty(document, "fonts", previousFonts);
    else Reflect.deleteProperty(document, "fonts");
  });
  let reads = 0;
  let titleWidth = 80;
  Object.defineProperty(title, "scrollWidth", {
    get: () => {
      reads++;
      return titleWidth;
    },
  });
  tab.getBoundingClientRect = () => ({ width: 100 }) as DOMRect;
  const action = markSqueezed(tab, { label: "Files", active: false });
  try {
    expect(reads).toBe(1);
    expect(tab.hasAttribute("data-squeezed")).toBe(true);
    titleWidth = 20;
    action.update({ label: "Files", active: false });
    expect(reads).toBe(1);
    fonts.dispatchEvent(new Event("loadingdone"));
    expect(reads).toBe(2);
    expect(tab.hasAttribute("data-squeezed")).toBe(false);
    action.update({ label: "Files 3", active: false });
    expect(reads).toBe(3);
    action.update({ label: "Files 3", active: true });
    expect(reads).toBe(4);
  } finally {
    action.destroy();
  }
  fonts.dispatchEvent(new Event("loadingdone"));
  expect(reads).toBe(4);
});

test("the recorded Call has one named trigger and opens its menu by keyboard", async () => {
  const h = await actualRoomShell();
  h.publish({ ...h.canonical, call: [], callRecorded: true });
  await flush();
  const buttons = h.target.querySelectorAll<HTMLButtonElement>(
    "[data-room-bar] [data-room-call-button]",
  );
  expect(buttons).toHaveLength(1);
  const trigger = buttons[0]!;
  expect(trigger.getAttribute("aria-label")).toBe(h.services.t("Call"));
  expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
  trigger.focus();
  trigger.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    }),
  );
  await flush();
  await new Promise((resolve) => setTimeout(resolve, 20));
  await flush();
  const menu = document.querySelector("[data-room-call-menu]");
  expect(menu?.querySelector('[data-room-call-item="record"]')).toBeTruthy();
  expect(menu?.querySelector('[data-room-call-item="plain"]')).toBeTruthy();
});

test("◫ slides the column open and shut: the column stays drawn while it shuts, then the card comes back", async () => {
  const { sidePanelOpened, sidePanelLauncher } =
    await import("../web/features/room-shell/sidePanel");
  const tabsBefore = get(sidePanelOpened);
  const launcherBefore = get(sidePanelLauncher);
  sidePanelOpened.set([]);
  sidePanelLauncher.set(false);
  cleanups.push(() => {
    sidePanelOpened.set(tabsBefore);
    sidePanelLauncher.set(launcherBefore);
  });
  localStorage.setItem("vb.docClosed", "0");
  const h = await actualRoomShell();
  h.publish(h.canonical);
  await flush();
  const at = (selector: string) =>
    h.target.querySelector<HTMLElement>(selector);
  const toggle = () => at("[data-room-bar] [data-room-panel-toggle]")!;
  const closeToggle = "[data-side-panel-header] [data-room-panel-toggle]";
  const column = () => at("[data-room-document]")!;
  const composer = at("[data-room-composer] [data-composer]");
  const closed = () => waitForView(h.target, "[data-room-document].hidden");
  await waitForView(h.target, closeToggle);
  at(closeToggle)!.click();
  await closed();
  expect(at("[data-side-panel-card]") !== null).toBe(true);
  // ◫: the column opens with its header (the room had its Doc tab: it comes back); the card is gone at once.
  flushSync(() => toggle().click());
  expect(column().classList.contains("hidden")).toBe(false);
  expect(column().dataset.columnSliding).toBe("open");
  expect(at("[data-side-panel-card]")).toBe(null);
  expect(at("[data-room-document] [data-side-panel-header]") !== null).toBe(
    true,
  );
  await waitForView(
    h.target,
    "[data-room-document]:not(.hidden):not([data-column-sliding])",
  );
  expect(
    at("[data-side-panel-chip]:not([data-side-panel-chip=doc])"),
  ).toBeNull();
  at('[data-side-panel-tab-close="doc"]')!.click();
  await waitForView(h.target, "[data-side-panel-launcher]");
  const close = at(closeToggle)!;
  close.focus();
  flushSync(() => close.click());
  expect(column().classList.contains("hidden")).toBe(false);
  expect(column().dataset.columnSliding).toBe("close");
  expect(column().hasAttribute("inert")).toBe(true);
  expect(at("[data-side-panel-launcher]")).not.toBeNull();
  expect(at("[data-side-panel-chip]")).toBeNull();
  expect(at("[data-side-panel-card]")).toBe(null);
  await tick();
  expect(document.activeElement).toBe(toggle());
  expect(at("[data-room-composer] [data-composer]")).toBe(composer);
  const launcher = at("[data-side-panel-launcher]");
  flushSync(() => toggle().click());
  expect(column().dataset.columnSliding).toBe("open");
  expect(at("[data-side-panel-launcher]")).toBe(launcher);
  await tick();
  expect(document.activeElement).toBe(
    at('[data-side-panel-launcher-item="doc"]'),
  );
  await waitForView(
    h.target,
    "[data-room-document]:not(.hidden):not([data-column-sliding])",
  );
  at(closeToggle)!.click();
  await closed();
  expect(column().classList.contains("hidden")).toBe(true);
  expect(at("[data-side-panel-card]") !== null).toBe(true);
});

test("on a phone the open doc's button closes the doc, and the composer stays usable under it (Gui #11950)", async () => {
  environment.happyDOM.setViewport({ width: 390 });
  cleanups.push(() => environment.happyDOM.setViewport({ width: 1024 }));
  const h = await actualRoomShell();
  h.publish(h.canonical);
  await flush();
  const at = <T extends HTMLElement>(selector: string) =>
    h.target.querySelector<T>(selector)!;
  const bar = (pane: string) =>
    at(`[data-room-bar] [data-room-pane-button="${pane}"][aria-label]`);
  const button = () => bar("doc");
  const look = () => [
    at("[data-room-layout]").dataset.sheet,
    button().getAttribute("aria-pressed"),
    at("[data-room-chat]").hasAttribute("inert"),
    at("[data-room-composer]").hasAttribute("inert"),
  ];
  expect(look()).toEqual([undefined, "false", false, false]);
  button().click();
  await flush();
  expect(look()).toEqual(["doc", "true", true, false]);
  // Another pane takes the composer's row too.
  bar("people").click();
  await flush();
  expect(look()).toEqual(["doc", "false", true, true]);
  button().click();
  await flush();
  button().click();
  await flush();
  expect(look()[1]).toBe("false");
});
test("the central bar names the room and keeps its actions in both the main thread and a thread (#1784)", async () => {
  const favorites: [string, boolean][] = [];
  const h = await actualRoomShell({
    favorite: async (id, on) => {
      favorites.push([id, on]);
      return { ok: true };
    },
  });
  h.publish(h.canonical);
  await flush();
  const bar = () => h.target.querySelector<HTMLElement>("[data-room-bar]")!;
  const placed = () => {
    const actions = bar().querySelector("[data-room-actions]")!;
    expect(actions).not.toBeNull();
    expect(h.target.querySelectorAll("[data-room-actions]")).toHaveLength(1);
    expect(h.target.querySelectorAll("[data-favorite-star]")).toHaveLength(1);
    expect(
      h.target.querySelector("[data-room-sidebar-panel] [data-room-home]"),
    ).toBeNull();
    return actions;
  };
  let actions = placed();
  expect(bar().querySelector("[data-thread-title]")?.textContent?.trim()).toBe(
    h.canonical.book.title,
  );
  expect(bar().querySelector("[data-room-home]")).toBeNull();
  const sidebar = h.target.querySelector(
    "[data-room-sidebar-panel] [data-sidebar-header]",
  )!;
  expect(
    [...sidebar.querySelectorAll("[data-inbox-chip]")].map((chip) =>
      chip.getAttribute("data-inbox-chip"),
    ),
  ).toEqual(["you", "all", "done"]);
  expect(sidebar.querySelector("[data-inbox-pins]")).not.toBeNull();
  expect(
    sidebar.querySelector("[data-inbox-search]")?.hasAttribute("data-open"),
  ).toBe(false);
  expect(bar().querySelector("[data-room-search-field]")).toBeNull();
  const star = actions.querySelector<HTMLButtonElement>(
      '[data-favorite-star="aaaaaa"]',
    )!,
    link = actions.querySelector<HTMLButtonElement>("[data-main-copy-link]")!,
    hooks = actions.querySelector<HTMLButtonElement>("[data-main-hooks]")!;
  expect(star.getAttribute("aria-label")).toBe(h.services.t("Favoritar sala"));
  expect(star.getAttribute("aria-pressed")).toBe("false");
  expect(link.getAttribute("aria-label")).toBe(
    h.services.t("Copiar link da sala"),
  );
  expect(hooks.getAttribute("aria-label")).toBe(h.services.t("Webhooks"));
  const icon = (button: Element) =>
    button.querySelector("use")?.getAttribute("href")?.split("#")[1];
  expect([...actions.querySelectorAll("button")].map(icon)).toEqual([
    "star-01",
    "link-01",
    "zap",
  ]);
  // The star: the room in your Favoritos, drawn on at once.
  star.click();
  await flush();
  expect(favorites).toEqual([["aaaaaa", true]]);
  expect(
    placed()
      .querySelector('[data-favorite-star="aaaaaa"]')!
      .getAttribute("aria-pressed"),
  ).toBe("true");
  // The link: the room's own link, and the room's "Copied".
  const copied: string[] = [];
  const clipboard = navigator.clipboard,
    execCommand = document.execCommand;
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      writeText: async (text: string) => {
        copied.push(text);
      },
    },
  });
  document.execCommand = () => false;
  cleanups.push(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: clipboard,
    });
    document.execCommand = execCommand;
  });
  link.click();
  await flush();
  expect(copied).toEqual([new URL("/b/aaaaaa", location.href).href]);
  expect(document.body.textContent).toContain(h.services.t("Copiado"));
  // Webhooks: the main thread's dialog, as the room's menus open it.
  const asked: string[] = [];
  const fetch = globalThis.fetch;
  globalThis.fetch = Object.assign(
    async (input: RequestInfo | URL) => {
      asked.push(new URL(String(input), "http://x").pathname);
      return Response.json({ hooks: [] });
    },
    { preconnect: () => {} },
  ) as typeof globalThis.fetch;
  cleanups.push(() => (globalThis.fetch = fetch));
  hooks.click();
  await flush();
  await waitForView(document, "[data-hooks]");
  expect(document.querySelector('[role="dialog"]')!.textContent).toContain(
    "the room's main conversation",
  );
  expect(asked).toEqual(["/api/books/aaaaaa/threads/main/hooks"]);
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  await flush();
  // The room stays in the breadcrumb. A draft in the main thread follows it.
  h.resources.composer
    .entry({ account: h.canonical.me, roomId: h.canonical.id, thread: "main" })
    .edit("Room draft");
  h.services.actions.navigate({ roomId: "aaaaaa", thread: "e" });
  await flush();
  await waitForView(h.target, "[data-room-bar] [data-thread-title]");
  expect(bar().querySelector("[data-thread-title]")!.textContent!.trim()).toBe(
    "Canonical epic",
  );
  const home = bar().querySelector<HTMLAnchorElement>("[data-room-home]")!;
  expect(home.getAttribute("href")).toBe("/b/aaaaaa");
  expect(home.querySelector("[data-inbox-crumb-room]")?.textContent).toBe(
    h.canonical.book.title,
  );
  expect(
    home.querySelector("[data-main-draft]")?.getAttribute("aria-label"),
  ).toBe(h.services.t("Rascunho não enviado"));
  actions = placed();
  copied.length = 0;
  actions.querySelector<HTMLButtonElement>("[data-main-copy-link]")!.click();
  await flush();
  expect(copied).toEqual([new URL("/b/aaaaaa", location.href).href]);
  asked.length = 0;
  actions.querySelector<HTMLButtonElement>("[data-main-hooks]")!.click();
  await flush();
  await waitForView(document, "[data-hooks]");
  expect(asked).toEqual(["/api/books/aaaaaa/threads/main/hooks"]);
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  await flush();
});
test("the pencil after a thread's title in the desktop top bar renames it in place: Enter or blur saves, Esc cancels, a refused rename rolls back; in the room a click on the title renames too", async () => {
  const h = await actualRoomShell();
  h.publish(h.canonical);
  await flush();
  const bar = () => h.target.querySelector<HTMLElement>("[data-room-bar]")!;
  const renames = () =>
    h.roomCommands.filter((command) => command.t === "epic.rename");
  // The main thread has no title to rename.
  expect(bar().querySelector("[data-thread-title-edit]")).toBe(null);
  h.services.actions.navigate({ roomId: "aaaaaa", thread: "e" });
  await flush();
  await waitForView(h.target, "[data-room-bar] [data-thread-title-edit]");
  const shown = () =>
    bar().querySelector("[data-thread-title]")!.textContent!.trim();
  // In the room the title is not a link: a click on it renames, as the pencil does (Gimenes #12231). It reads as
  // text (the text cursor) and is not a second Tab stop: Tab reaches the pencil.
  const text = bar().querySelector<HTMLButtonElement>(
    "[data-thread-title-text]",
  )!;
  expect(text.tagName).toBe("BUTTON");
  expect(text.textContent).toBe("Canonical epic");
  expect(text.getAttribute("tabindex")).toBe("-1");
  expect(text.classList.contains("cursor-text")).toBe(true);
  expect(bar().querySelector("[data-thread-title-link]")).toBe(null);
  text.click();
  await flush();
  const fromTitle = bar().querySelector<HTMLInputElement>(
    "[data-thread-title-input]",
  )!;
  expect(fromTitle !== null).toBe(true);
  expect(fromTitle.value).toBe("Canonical epic");
  expect(document.activeElement).toBe(fromTitle);
  fromTitle.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    }),
  );
  await flush();
  expect(bar().querySelector("[data-thread-title-input]")).toBe(null);
  expect(
    h.roomCommands.filter((command) => command.t === "epic.rename"),
  ).toEqual([]);
  // The pencil right after the title: a button with its label, hidden with opacity (its space is kept) until
  // hover or keyboard focus, and not drawn at all on a device with no hover.
  const pencil = bar().querySelector<HTMLButtonElement>(
    "[data-thread-title-edit]",
  )!;
  expect(pencil.tagName).toBe("BUTTON");
  expect(pencil.previousElementSibling).toBe(
    bar().querySelector("[data-thread-title-text]"),
  );
  expect(pencil.getAttribute("aria-label")).toBe(
    h.services.t("Renomear thread"),
  );
  for (const name of [
    "opacity-0",
    "group-hover/title:opacity-100",
    "group-focus-within/title:opacity-100",
    "[@media(hover:none)]:hidden",
  ])
    expect(pencil.classList.contains(name)).toBe(true);
  const open = async () => {
    bar().querySelector<HTMLButtonElement>("[data-thread-title-edit]")!.click();
    await flush();
    const field = bar().querySelector<HTMLInputElement>(
      "[data-thread-title-input]",
    )!;
    expect(field !== null).toBe(true);
    return field;
  };
  const key = (field: HTMLInputElement, name: string) =>
    field.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: name,
        bubbles: true,
        cancelable: true,
      }),
    );
  const type = (field: HTMLInputElement, value: string) => {
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
  };
  // Prefilled and all selected.
  let field = await open();
  // The field takes the title's place: the pencil's space stays, only invisible,
  // so the title and the status pill do not move on x (Gimenes #12170).
  const box = field.closest("[data-thread-title-field]")!;
  expect(box !== null).toBe(true);
  expect(box.lastElementChild!.classList.contains("invisible")).toBe(true);
  // Plain text with a caret: no ring, border or fill on the field (Gimenes #12175).
  for (const el of [box, field])
    expect(
      [...el.classList].filter((name) => /(^|:)(ring|border|bg)-/.test(name)),
    ).toEqual(el === field ? ["border-0", "bg-transparent"] : []);
  expect(field.value).toBe("Canonical epic");
  expect(document.activeElement).toBe(field);
  expect([field.selectionStart, field.selectionEnd]).toEqual([
    0,
    "Canonical epic".length,
  ]);
  // Esc puts the old title back and sends nothing.
  type(field, "Not saved");
  key(field, "Escape");
  await flush();
  expect(bar().querySelector("[data-thread-title-input]")).toBe(null);
  expect(shown()).toBe("Canonical epic");
  expect(renames()).toEqual([]);
  // Empty, only spaces, or the same title: nothing to save.
  for (const value of ["", "   ", " Canonical epic "]) {
    field = await open();
    type(field, value);
    key(field, "Enter");
    await flush();
    expect(shown()).toBe("Canonical epic");
  }
  expect(renames()).toEqual([]);
  // Enter saves the trimmed title, drawn at once.
  field = await open();
  type(field, "  Renamed epic ");
  key(field, "Enter");
  await flush();
  expect(renames()).toEqual([
    { t: "epic.rename", id: "e", title: "Renamed epic" },
  ]);
  expect(shown()).toBe("Renamed epic");
  // The room broadcasts the new title to everyone.
  const renamed: Room = {
    ...h.canonical,
    epics: h.canonical.epics.map((epic) => ({
      ...epic,
      title: "Renamed epic",
    })),
  };
  h.publish(renamed);
  await flush();
  // A click away saves too; a refused rename rolls back to the room's title.
  h.answerRoom(async () => ({ ok: false, error: "refused" }));
  field = await open();
  type(field, "Refused title");
  field.dispatchEvent(new Event("blur"));
  await flush();
  expect(renames().at(-1)).toEqual({
    t: "epic.rename",
    id: "e",
    title: "Refused title",
  });
  expect(shown()).toBe("Renamed epic");
  // Only a member renames, and only an epic: not the main thread, the call's chat or a thread that is gone.
  expect(canRenameThread(renamed, "e")).toBe(true);
  expect(
    canRenameThread({ ...renamed, members: ["other@test.com"] }, "e"),
  ).toBe(false);
  for (const thread of ["main", CALL_THREAD, "gone"])
    expect(canRenameThread(renamed, thread)).toBe(false);
});
test("a phone renames the open thread from ⋮ (Renomear thread), with the same command; the main thread has no Rename", async () => {
  environment.happyDOM.setViewport({ width: 400, height: 800 });
  cleanups.push(() =>
    environment.happyDOM.setViewport({ width: 1024, height: 768 }),
  );
  const h = await actualRoomShell();
  h.publish(h.canonical);
  await flush();
  const openMenu = async () => {
    h.target
      .querySelector<HTMLElement>("[data-room-bar] [data-phone-more]")!
      .dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          button: 0,
          pointerType: "mouse",
        }),
      );
    await flush();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await flush();
    return document.querySelector<HTMLElement>("[data-phone-more-menu]")!;
  };
  let menu = await openMenu();
  expect(menu.querySelector('[data-phone-more-item="rename"]')).toBe(null);
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  await flush();
  h.services.actions.navigate({ roomId: "aaaaaa", thread: "e" });
  await flush();
  menu = await openMenu();
  const item = menu.querySelector<HTMLElement>(
    '[data-phone-more-item="rename"]',
  )!;
  expect(item.textContent!.trim()).toBe("Rename thread");
  item.click();
  await flush();
  await waitForView(document, "[data-thread-rename-input]");
  const field = document.querySelector<HTMLInputElement>(
    "[data-thread-rename-input]",
  )!;
  expect(field.value).toBe("Canonical epic");
  field.value = "Phone title";
  field.dispatchEvent(new Event("input", { bubbles: true }));
  await flush();
  document
    .querySelector<HTMLFormElement>("[data-thread-rename-form]")!
    .requestSubmit();
  await flush();
  expect(
    h.roomCommands.filter((command) => command.t === "epic.rename"),
  ).toEqual([{ t: "epic.rename", id: "e", title: "Phone title" }]);
  expect(
    h.target.querySelector("[data-phone-thread]")!.textContent!.trim(),
  ).toBe("Phone title");
});
test("⋮ copies the open thread's link (Copiar link da thread) before Renomear thread, on a phone and a computer; the main thread has none", async () => {
  const copied: string[] = [];
  const clipboard = navigator.clipboard,
    execCommand = document.execCommand;
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      writeText: async (text: string) => {
        copied.push(text);
      },
    },
  });
  document.execCommand = () => false;
  cleanups.push(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: clipboard,
    });
    document.execCommand = execCommand;
  });
  const h = await actualRoomShell();
  h.publish(h.canonical);
  await flush();
  const openMenu = async (trigger: string, content: string) => {
    h.target
      .querySelector<HTMLElement>(`[data-room-bar] ${trigger}`)!
      .dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          button: 0,
          pointerType: "mouse",
        }),
      );
    await flush();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await flush();
    return document.querySelector<HTMLElement>(content)!;
  };
  const close = async () => {
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await flush();
  };
  const items = (menu: HTMLElement, attribute: string) =>
    [...menu.querySelectorAll(`[${attribute}]`)].map((el) =>
      el.getAttribute(attribute),
    );
  // A computer, the main thread: no ⋮ (the room's link is in the sidebar's top row).
  expect(h.target.querySelector("[data-room-bar] [data-desktop-more]")).toBe(
    null,
  );
  // A computer with no hover, in a thread: ⋮ has the link first, then Rename.
  h.services.actions.navigate({ roomId: "aaaaaa", thread: "e" });
  await flush();
  let menu = await openMenu("[data-desktop-more]", "[data-desktop-more-menu]");
  expect(items(menu, "data-desktop-more-item").slice(0, 2)).toEqual([
    "link",
    "rename",
  ]);
  const link = menu.querySelector<HTMLElement>(
    '[data-desktop-more-item="link"]',
  )!;
  expect(link.textContent!.trim()).toBe("Copy thread link");
  expect(link.querySelector("use")?.getAttribute("href")?.split("#")[1]).toBe(
    "link-01",
  );
  link.click();
  await flush();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await flush();
  // The same link as the thread menu's and the desktop app's: the room with ?t=<thread>.
  expect(copied).toEqual([new URL("/b/aaaaaa?t=e", location.href).href]);
  expect(document.body.textContent).toContain(h.services.t("Copiado"));
  // A phone: the same item, before Rename.
  environment.happyDOM.setViewport({ width: 400, height: 800 });
  cleanups.push(() =>
    environment.happyDOM.setViewport({ width: 1024, height: 768 }),
  );
  await flush();
  menu = await openMenu("[data-phone-more]", "[data-phone-more-menu]");
  expect(items(menu, "data-phone-more-item").slice(0, 2)).toEqual([
    "link",
    "rename",
  ]);
  menu.querySelector<HTMLElement>('[data-phone-more-item="link"]')!.click();
  await flush();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(copied).toEqual([
    new URL("/b/aaaaaa?t=e", location.href).href,
    new URL("/b/aaaaaa?t=e", location.href).href,
  ]);
  await close();
  // A phone, the main thread: none.
  h.services.actions.navigate({ roomId: "aaaaaa", thread: "main" });
  await flush();
  menu = await openMenu("[data-phone-more]", "[data-phone-more-menu]");
  expect(items(menu, "data-phone-more-item")).not.toContain("link");
});
test("the room's name has no right-click menu: its buttons are beside it, and the rail's room menu keeps star, link and webhooks (Gimenes 10178)", async () => {
  const h = await actualRoomShell();
  h.publish(h.canonical);
  await flush();
  h.services.actions.navigate({ roomId: "aaaaaa", thread: "e" });
  await flush();
  const name = h.target.querySelector<HTMLElement>("[data-room-home]")!;
  const event = new MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    clientX: 20,
    clientY: 20,
  });
  name.dispatchEvent(event);
  name.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "F10",
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    }),
  );
  await flush();
  await new Promise((resolve) => setTimeout(resolve, 20));
  await flush();
  expect(document.querySelector("[data-thread-menu]")).toBe(null);
  expect(name.hasAttribute("aria-keyshortcuts")).toBe(false);
  // The buttons right after the name: star, link, webhooks.
  const icon = (item: Element) =>
    item.querySelector("use")?.getAttribute("href")?.split("#")[1];
  expect(
    [
      ...h.target.querySelectorAll(
        "[data-room-bar] [data-room-actions] button",
      ),
    ].map(icon),
  ).toEqual(["star-01", "link-01", "zap"]);
});
test("real RoomShell revokes connected outgoing Composer controls before a removed frame reaches the DOM", async () => {
  const h = await actualRoomShell();
  h.publish(h.canonical);
  await flush();
  const input = h.target.querySelector<HTMLTextAreaElement>(
      "[data-composer] textarea",
    )!,
    form = input.closest("form")!;
  input.value = "An outgoing private draft";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await flush();
  h.connectionCallbacks.at(-1)!.onRemoved?.();
  expect(form.isConnected).toBe(true);
  const before = h.roomCommands.filter((command) => command.t === "msg").length;
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  expect(h.roomCommands.filter((command) => command.t === "msg").length).toBe(
    before,
  );
  await flush();
  expect(h.target.querySelector("[data-composer]")).toBe(null);
});
test("an image pasted while the panel's + menu is open attaches to the composer (Gimenes)", async () => {
  // An open menu (bits-ui DropdownMenu) holds the focus in its content, portalled to <body> outside the room
  // layout, so the composer's paste handler took the paste as someone else's and dropped it. The top bar had a ⋮;
  // now the panel's "+" in the bar is the menu on a computer.
  const h = await actualRoomShell();
  h.publish(h.canonical);
  await flush();
  const toggle = h.target.querySelector<HTMLElement>(
    "[data-room-panel-toggle]",
  )!;
  if (toggle.getAttribute("aria-pressed") !== "true") toggle.click();
  await flush();
  h.target
    .querySelector<HTMLTextAreaElement>("[data-composer] textarea")!
    .focus();
  const trigger = h.target.querySelector<HTMLElement>(
    "[data-side-panel-header] [data-side-panel-add]",
  )!;
  trigger.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      button: 0,
      pointerType: "mouse",
    }),
  );
  await flush();
  await new Promise((resolve) => setTimeout(resolve, 20));
  await flush();
  const menu = document.activeElement!;
  expect(menu.closest('[data-slot="dropdown-menu-content"]') !== null).toBe(
    true,
  );
  const transfer = new window.DataTransfer();
  transfer.items.add(
    new window.File([new Uint8Array([1])], "image.png", { type: "image/png" }),
  );
  const paste = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(paste, "clipboardData", { value: transfer });
  menu.dispatchEvent(paste);
  expect(paste.defaultPrevented).toBe(true);
  await flush();
  expect(h.target.querySelector("[data-composer]")!.textContent).toContain(
    ".png",
  );
});
test("actual RoomStatus preserves removal/invitation guidance and safely returns Home after terminal access loss", async () => {
  for (const terminal of ["removed", "unavailable"] as const) {
    const h = await actualRoomShell();
    h.publish(h.canonical);
    await flush();
    if (terminal === "removed") h.connectionCallbacks.at(-1)!.onRemoved?.();
    else h.connectionCallbacks.at(-1)!.onUnavailable?.();
    await flush();
    const status = h.target.querySelector<HTMLElement>(
      `[data-room-status="${terminal}"]`,
    );
    expect(status !== null).toBe(true);
    expect(status?.textContent).toContain(
      h.services.t(
        terminal === "removed"
          ? "Você foi removido desta sala."
          : "Sem acesso a esta sala. Peça para alguém de dentro te convidar.",
      ),
    );
    expect(h.target.textContent).not.toContain("Canonical visible message");
    expect(h.target.querySelector("[data-document]")).toBe(null);
    const home = [
      ...status!.querySelectorAll<HTMLButtonElement>("button"),
    ].find(
      (button) => button.textContent?.trim() === h.services.t("suas salas"),
    );
    expect(home !== undefined).toBe(true);
    expect(home?.disabled).toBe(false);
    home!.click();
    expect(get(h.services.state).route.kind).toBe("home");
    expect(h.services.rootRoom.read().room).toBe(null);
  }
});
async function setup(overrides: Parameters<typeof homeApi>[0] = {}) {
  const timer = manualClock(),
    personal = createPersonalSession(homeApi(overrides), {
      clock: timer.clock,
    });
  await personal.refresh();
  const rooms = createRoomsSession(personal, timer.clock),
    pwa = createPwaService(),
    profile = createAccountSession(personal, profileApi, timer.clock),
    creator = createNewRoomSession(personal, () => {}, timer.clock);
  cleanups.push(() => {
    pwa.dispose();
    rooms.dispose();
    profile.dispose();
    creator.dispose();
    personal.dispose();
  });
  return { timer, personal, rooms, pwa, profile, creator };
}
const profileApi: AccountApi = {
  logins: async () => ({
    logins: [],
  }),
  name: async (name) => ({ ok: true, name }),
  avatar: async () => ({ ok: true, avatar: 1 }),
  connect: async () => ({ ok: true as const }),
  group: async () => ({ id: "group", invited: [] }),
  dismiss: async () => ({ ok: true as const }),
  answerInvite: async () => ({ ok: true as const }),
  orgRooms: async () => ({ domain: null, rooms: [] }),
  seeOrgRooms: async () => ({ ok: true as const }),
  meApp: async () => ({ app: true }),
  joinOrg: async () => ({ ok: true as const, member: true as const }),
};
test("Home renders untrusted room metadata as text and passes exact room identity", async () => {
  const { personal, rooms, pwa, profile, creator } = await setup({
    me: async () =>
      me({
        books: [
          room("aaaaaa", {
            title: "<img src=x onerror=alert(1)>",
            summary: "<script>evil()</script>",
          }),
        ],
        // The desk home lists rooms only through what waits in them.
        waits: [
          {
            book_id: "aaaaaa",
            room: "<img src=x onerror=alert(1)>",
            ref: "t1",
            thread: "main",
            topic: null,
            author: "other@test.com",
            author_name: "<script>evil()</script>",
            text: "<b>review</b>",
            ts: 1,
          },
        ],
      }),
  });
  const navigation: unknown[] = [],
    target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(Home, {
      target,
      props: {
        pwa,
        personal,
        rooms,
        profile,
        creator,
        lang: "en",
        ago: () => "now",
        onnavigate: (value: RoomTarget) => navigation.push(value),
        onhome: () => {},
        onarchived: () => {},
        onnew: () => {},
        onsettings: () => {},
        onroommenu: () => {},
        onsearch: () => {},
      },
    }),
  );
  cleanups.push(() =>
    flushSync(() => {
      void unmount(component);
    }),
  );
  await flush();
  expect(target.querySelector("script")).toBe(null);
  expect(target.querySelector("[onerror]")).toBe(null);
  expect(target.textContent).toContain("<img src=x onerror=alert(1)>");
  const anchor = target.querySelector<HTMLAnchorElement>(
    'a[data-home-card][href="/b/aaaaaa"]',
  )!;
  expect(anchor).not.toBe(null);
  anchor.click();
  expect(navigation).toEqual([
    { roomId: "aaaaaa", thread: "main", messageId: undefined },
  ]);
  const heading = target.querySelector("h1")!;
  expect(heading.classList.contains("font-sans")).toBe(true);
  expect(heading.classList.contains("[font-variation-settings:normal]")).toBe(
    true,
  );
});
test("detached tile link/settings actions cannot navigate after canonical row replacement", async () => {
  const navigation: unknown[] = [],
    settings: unknown[] = [],
    target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(RoomTile, {
      target,
      props: {
        room: room(),
        lang: "en",
        now: 0,
        onnavigate: (value: RoomTarget) => navigation.push(value),
        onmenu: (id: string, trigger: HTMLElement) =>
          settings.push([id, trigger]),
      },
    }),
  );
  const anchor = target.querySelector("a")!,
    tile = target.querySelector("article")!;
  flushSync(() => {
    void unmount(component);
  });
  expect(anchor.isConnected).toBe(false);
  anchor.dispatchEvent(
    new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }),
  );
  tile.dispatchEvent(
    new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
  );
  expect(navigation).toEqual([]);
  expect(settings).toEqual([]);
});
test("canonical ask clearance takes the ask card away without hiding the task", async () => {
  const wait = (ref: string): ReturnType<typeof me>["waits"][number] => ({
    book_id: "aaaaaa",
    room: "Room aaaaaa",
    ref,
    thread: "e",
    topic: "Epic",
    author: "other@test.com",
    author_name: "Other",
    text: "Task remains actionable",
    ts: 1,
  });
  let latest = me({ waits: [wait("m1"), wait("t2")] });
  const { personal, rooms, pwa, profile, creator } = await setup({
    me: async () => latest,
  });
  const target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(Home, {
      target,
      props: {
        pwa,
        personal,
        rooms,
        profile,
        creator,
        lang: "en",
        ago: () => "now",
        onnavigate: () => {},
        onhome: () => {},
        onarchived: () => {},
        onnew: () => {},
        onsettings: () => {},
        onroommenu: () => {},
        onsearch: () => {},
      },
    }),
  );
  cleanups.push(() =>
    flushSync(() => {
      void unmount(component);
    }),
  );
  await flush();
  const cards = () =>
    [...target.querySelectorAll<HTMLElement>("[data-home-card]")].map(
      (card) => card.dataset.homeCard,
    );
  // An ask comes before a task in review.
  expect(cards()).toEqual(["m1", "t2"]);
  expect(target.querySelector("h1")?.textContent).toContain("2 things");
  // The server's fresh /api/me result, not an optimistic local msg hook, clears m1.
  latest = me({ waits: [wait("t2")] });
  await personal.refresh();
  await flush();
  expect(cards()).toEqual(["t2"]);
  expect(target.querySelector("h1")?.textContent).toContain("One thing");
  expect(target.textContent).toContain("Task remains actionable");
});
async function mountOnboardingHome(name = "Ana Teste") {
  let canonical = me({ name, email: "ana@test.com", books: [] });
  const fixture = await setup({ me: async () => canonical });
  const { personal, rooms, pwa, profile, creator } = fixture;
  const saved: string[] = [];
  const onboardingApi: OnboardingApi = {
    handle: async () => "ana-teste",
    name: async (value) => value,
    setHandle: async (handle) => {
      saved.push(handle);
      return handle === "taken" ? { error: "taken" } : { handle };
    },
    orgRooms: async () => ({
      domain: "test.com",
      rooms: ["Infra e custos", "Financeiro"].map((title, at) => ({
        id: `org${at}`,
        title,
        icon: null,
        people: 5,
        opened_by: "bia@test.com",
        opened_by_name: "Bia Souza",
        opened_at: 1,
        new: false,
      })),
    }),
    join: async () => {},
    forget: () => {},
  };
  const target = document.createElement("div");
  document.body.append(target);
  const owner = createOnboardingSession(personal, creator, onboardingApi, {
    storage: localStorage,
    onTour: () => tour.start(),
  });
  // The Home behind it, as AppShell draws them.
  const component = flushSync(() =>
    mount(Home, {
      target,
      props: {
        personal,
        rooms,
        pwa,
        profile,
        creator,
        lang: "en",
        ago: () => "now",
        onnavigate: () => {},
        onhome: () => {},
        onarchived: () => {},
        onnew: () => {},
        onsettings: () => {},
        onroommenu: () => {},
        onsearch: () => {},
      },
    }),
  );
  const dialogComponent = flushSync(() =>
    mount(Onboarding, { target: document.body, props: { owner, lang: "en" } }),
  );
  cleanups.push(() =>
    flushSync(() => {
      void unmount(dialogComponent);
      owner.dispose();
    }),
  );
  cleanups.push(() =>
    flushSync(() => {
      void unmount(component);
    }),
  );
  await flush();
  // The dialog is portaled to the body; the Home renders behind it.
  const dialog = () =>
    document.querySelector<HTMLElement>('[role="dialog"][data-onboarding]');
  const click = (label: string) => {
    const button = [...(dialog()?.querySelectorAll("button") ?? [])].find(
      (value) => value.textContent?.trim() === label,
    );
    expect(!!button).toBe(true);
    button!.click();
  };
  const step = () => dialog()?.getAttribute("data-onboarding-step");
  // Closed, or on its way out (the exit animation keeps it a moment).
  const closed = () => dialog()?.getAttribute("data-state") !== "open";
  return {
    closed,
    ...fixture,
    saved,
    target,
    dialog,
    click,
    step,
    canonical(value: ReturnType<typeof me>) {
      canonical = value;
    },
  };
}
test("onboarding is a dialog over the actual Home: Antes de começar, the company's rooms, then the tour", async () => {
  localStorage.clear();
  const h = await mountOnboardingHome();
  expect(h.step()).toBe("welcome");
  expect(h.target.querySelector("[data-onboarding]")).toBe(null);
  expect(h.target.querySelector('[data-view="home"]') === null).toBe(false);
  expect(h.dialog()!.textContent).toContain("Step 1 of 2");
  expect(h.dialog()!.textContent).toContain("Before you start");
  const name = h.dialog()!.querySelector<HTMLInputElement>("#onboarding-name")!;
  expect(name.value).toBe("Ana Teste");
  const handle = h
    .dialog()!
    .querySelector<HTMLInputElement>("#onboarding-handle")!;
  expect(handle.value).toBe("ana-teste");
  expect(h.dialog()!.textContent).toContain(
    "In messages, people call you @ana-teste. That @ is yours alone.",
  );
  handle.value = "taken";
  handle.dispatchEvent(new Event("input", { bubbles: true }));
  h.click("Continue");
  await flush();
  expect(h.step()).toBe("welcome");
  expect(h.dialog()!.textContent).toContain("Someone already has that @.");
  handle.value = "ana";
  handle.dispatchEvent(new Event("input", { bubbles: true }));
  h.click("Continue");
  await flush();
  expect(h.saved).toEqual(["taken", "ana"]);
  expect(h.step()).toBe("rooms");
  expect(h.dialog()!.textContent).toContain("Step 2 of 2");
  expect(h.dialog()!.textContent).toContain("Your company's rooms");
  expect(h.dialog()!.textContent).toContain("5 people · opened by Bia Souza");
  const row = () =>
    h.dialog()!.querySelector<HTMLElement>('[data-company-room="org1"]')!;
  row().querySelector("button")!.click();
  await flush();
  expect(row().querySelector("[data-onboarding-joined]")?.textContent).toBe(
    "Joined",
  );
  h.click("Back");
  await flush();
  expect(h.step()).toBe("welcome");
  h.click("Skip");
  await flush();
  expect(h.step()).toBe("rooms");
  h.click("Create a room");
  await flush();
  expect(h.dialog()!.querySelector("textarea") === null).toBe(false);
  h.click("Continue");
  await flush();
  expect(h.closed()).toBe(true);
  expect(localStorage.getItem("vb.obDone")).toBe("1");
  expect(get(tour.state).stop).toBe(0);
  tour.stop();
});
test("Escape passes the step on screen, as in the app", async () => {
  localStorage.clear();
  const h = await mountOnboardingHome();
  expect(h.step()).toBe("welcome");
  // No ✕: the dialog's close button is not drawn.
  const close = [...h.dialog()!.querySelectorAll("button")].find((button) =>
    button.textContent?.includes("Close"),
  );
  expect(close?.classList.contains("hidden")).toBe(true);
  h.dialog()!.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  await flush();
  expect(h.step()).toBe("rooms");
  tour.stop();
});

async function pendingNavigation(
  overrides: Parameters<typeof shellFixture>[0] = {},
) {
  const h = shellFixture(overrides),
    target = document.createElement("div"),
    trigger = document.createElement("button");
  trigger.textContent = "owned trigger";
  document.body.append(target, trigger);
  h.services.start();
  await h.services.personal.refresh();
  const code = deferred<typeof NavigationDialogs>();
  const component = flushSync(() =>
    mount(AppNavigation, {
      target,
      props: {
        controller: h.services.navigation,
        lang: "en",
        loadDialogs: () => code.promise,
      },
    }),
  );
  cleanups.push(() => {
    flushSync(() => {
      void unmount(component);
    });
    h.services.dispose();
  });
  trigger.focus();
  return { h, trigger, code, controller: h.services.navigation };
}
function loadingCancel() {
  const status = document.querySelector("[data-deferred-view]");
  expect(status).not.toBeNull();
  const button = [
    ...status!
      .closest('[role="dialog"]')!
      .querySelectorAll<HTMLButtonElement>("button"),
  ].find((button) => button.textContent?.trim() === "Cancel");
  expect(button).toBeDefined();
  return button!;
}
test("cancel loading navigation remains closed when actual dialog code arrives and does not steal focus", async () => {
  const { controller, trigger, code } = await pendingNavigation();
  controller.openSearch(trigger);
  await flush();
  loadingCancel().click();
  await flush();
  expect(get(controller.search.state).open).toBe(false);
  code.resolve(NavigationDialogs);
  await flush();
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(document.activeElement).toBe(trigger);
});
test("old connected loading cancel cannot close a replacement creator and actual fields gain focus", async () => {
  const { controller, trigger, code } = await pendingNavigation();
  controller.openSearch(trigger);
  await flush();
  const old = loadingCancel();
  controller.search.close();
  controller.openCreate(trigger);
  expect(old.isConnected).toBe(true);
  old.click();
  expect(get(controller.creator.state).open).toBe(true);
  code.resolve(NavigationDialogs);
  await flush();
  await waitForView(document, "#new-room");
  expect(document.querySelector("[role=combobox]")).toBeNull();
  expect(document.activeElement).toBe(document.querySelector("#new-room"));
});
test("account switch while navigation code loads drops private intent and cannot focus or reopen it", async () => {
  const { h, controller, trigger, code } = await pendingNavigation();
  controller.openSearch(trigger);
  await flush();
  const old = loadingCancel();
  h.canonical(me({ email: "replacement@example.test" }));
  h.services.personal.acceptIdentity("replacement@example.test");
  expect(old.isConnected).toBe(true);
  old.click();
  expect(get(controller.search.state).open).toBe(false);
  await h.services.personal.refresh();
  controller.openSearch();
  expect(get(controller.search.state).open).toBe(true);
  code.resolve(NavigationDialogs);
  await flush();
  await waitForView(document, '[role="combobox"]');
  expect(get(h.services.personal.state).me?.email).toBe(
    "replacement@example.test",
  );
  expect(
    document.querySelector<HTMLInputElement>('[role="combobox"]')?.value,
  ).toBe("");
  expect(document.activeElement).toBe(
    document.querySelector('[role="combobox"]'),
  );
});

test("search: Tab from the last star comes back to the field and stays in the dialog (#831)", async () => {
  const { controller, trigger, code } = await pendingNavigation();
  controller.openSearch(trigger);
  code.resolve(NavigationDialogs);
  await flush();
  await waitForView(document, '[role="combobox"]');
  const input = document.querySelector<HTMLInputElement>('[role="combobox"]')!;
  const stars = [
    ...document.querySelectorAll<HTMLButtonElement>(
      "[data-search] button[data-favorite-star]",
    ),
  ];
  expect(stars.length).toBeGreaterThan(0);
  const last = stars.at(-1)!;
  last.focus();
  last.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Tab",
      bubbles: true,
      cancelable: true,
    }),
  );
  expect(document.activeElement === input).toBe(true);
});

test("search: the recent places are the first group, each with its room and thread, and typing takes them away", async () => {
  const { controller, trigger, code } = await pendingNavigation();
  controller.openSearch(trigger);
  code.resolve(NavigationDialogs);
  await flush();
  await waitForView(document, '[role="combobox"]');
  controller.search.state.update((value) => ({
    ...value,
    recent: [
      { roomId: "aaaaaa", thread: "epic-1", room: "Old name", title: "Epic" },
      { roomId: "zzzzzz", thread: "main", room: "Left room", title: "" },
      { roomId: "aaaaaa", thread: "epic-2", room: "Room", title: "" },
    ],
  }));
  await flush();
  const groups = [
      ...document.querySelectorAll('#room-results [role="rowgroup"]'),
    ],
    options = () => [
      ...document.querySelectorAll<HTMLAnchorElement>('[role="gridcell"] > a'),
    ];
  expect(groups[0]!.getAttribute("aria-label")).toBe("Recent");
  const recent = [...groups[0]!.querySelectorAll('[role="gridcell"] > a')];
  expect(recent.map((option) => option.getAttribute("href"))).toEqual([
    "/b/aaaaaa?t=epic-1",
    "/b/zzzzzz",
    "/b/aaaaaa?t=epic-2",
  ]);
  expect(recent[0]!.parentElement!.getAttribute("aria-selected")).toBe("true");
  const input = document.querySelector('[role="combobox"]')!;
  expect(input.getAttribute("aria-haspopup")).toBe("grid");
  expect(input.getAttribute("aria-activedescendant")).toBe(
    recent[0]!.parentElement!.id,
  );
  expect(recent[0]!.parentElement!.id).toBe("result-0");
  const star = recent[0]!
    .closest('[role="row"]')!
    .querySelector("button[data-favorite-star]");
  expect(star?.parentElement?.getAttribute("role")).toBe("gridcell");
  // The room's name as /api/me has it now, the thread's as it was when you were there.
  expect(recent[0]!.textContent).toContain("Room");
  expect(recent[0]!.textContent).not.toContain("Old name");
  expect(recent[0]!.textContent).toContain("Epic");
  // A room that is not in your list keeps the name it had; main and a thread with no title have their own text.
  expect(recent[1]!.textContent).toContain("Left room");
  expect(recent[1]!.textContent).toContain("main room");
  expect(recent[2]!.textContent).toContain("Thread");
  // The rooms the empty dialog lists come after.
  expect(options().at(3)!.getAttribute("href")).toBe("/b/aaaaaa");
  controller.search.edit("Room");
  await flush();
  expect(options().map((option) => option.getAttribute("href"))).toEqual([
    "/b/aaaaaa",
  ]);
});
test("search: a pasted link to a room is one selected row, with no empty text, and a link to an unknown room too", async () => {
  const { controller, trigger, code } = await pendingNavigation();
  controller.openSearch(trigger);
  code.resolve(NavigationDialogs);
  await flush();
  await waitForView(document, '[role="combobox"]');
  const options = () => [
    ...document.querySelectorAll<HTMLAnchorElement>('[role="gridcell"] > a'),
  ];
  controller.search.edit("https://chat.decocms.com/b/aaaaaa?t=epic-1");
  await flush();
  expect(options().map((option) => option.getAttribute("href"))).toEqual([
    "/b/aaaaaa?t=epic-1",
  ]);
  expect(options()[0]!.parentElement!.getAttribute("aria-selected")).toBe(
    "true",
  );
  expect(options()[0]!.textContent).toContain("Room");
  const results = document.querySelector("#room-results")!;
  expect(results.querySelector('[role="status"]')).toBeNull();
  expect(results.querySelector("p")).toBeNull();
  controller.search.edit("chat.decocms.com/b/zzzzzz#m7");
  await flush();
  expect(options().map((option) => option.getAttribute("href"))).toEqual([
    "/b/zzzzzz#m7",
  ]);
  expect(options()[0]!.textContent).toContain("/b/zzzzzz#m7");
  expect(results.querySelector("p")).toBeNull();
});
test("a right-click on a rail room opens its menu at the pointer; a tint and Archive go through it", async () => {
  const tints: unknown[] = [];
  const { h, controller, code } = await pendingNavigation({
    tint: async (id, tint) => {
      tints.push([id, tint]);
      return { ok: true };
    },
  });
  h.canonical(me({ books: [room("aaaaaa"), room("bbbbbb")] }));
  await h.services.personal.refresh();
  await flush();
  const tile = document.querySelector<HTMLElement>('[data-room-id="aaaaaa"]')!;
  tile.dispatchEvent(
    new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: 30,
      clientY: 60,
    }),
  );
  expect(get(controller.state).menu).toEqual({ id: "aaaaaa", x: 30, y: 60 });
  await flush();
  await waitForView(document, '[data-room-menu="aaaaaa"]');
  const menu = document.querySelector('[data-room-menu="aaaaaa"]')!;
  const items = [...menu.querySelectorAll('[role="menuitem"]')].map((item) =>
    item.textContent?.trim(),
  );
  expect(items).toEqual([
    "Mark as read",
    "Edit room…",
    "Move",
    "Add room to favorites",
    "Copy room link",
    "Webhooks",
    "Archive",
  ]);
  // Nothing unread: "Mark as read" is off.
  expect(
    menu.querySelector('[role="menuitem"]')!.hasAttribute("data-disabled"),
  ).toBe(true);
  // The old settings dialog is gone: the menu is not a dialog.
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  await controller.rooms.tint("aaaaaa", "blue");
  expect(tints).toEqual([["aaaaaa", "blue"]]);
  const archive = [
    ...menu.querySelectorAll<HTMLElement>('[role="menuitem"]'),
  ].find((item) => item.textContent?.trim() === "Archive")!;
  archive.click();
  await flush();
  expect(get(controller.state).menu).toBeNull();
  expect(get(controller.state).archiveId).toBe("aaaaaa");
  code.resolve(NavigationDialogs);
  await flush();
  await waitForView(document, '[role="dialog"]');
});

test("a rail room's menu opens the Webhooks dialog of the room's main thread; a DM's menu has no Webhooks", async () => {
  const dm = "dm00000000000000000bb1";
  const { h, controller } = await pendingNavigation();
  h.canonical(
    me({
      books: [room("aaaaaa"), room(dm, { dm: 1, owner: "other@test.com" })],
    }),
  );
  await h.services.personal.refresh();
  await flush();
  const asked: string[] = [];
  const fetch = globalThis.fetch;
  globalThis.fetch = Object.assign(
    async (input: RequestInfo | URL) => {
      asked.push(new URL(String(input), "http://x").pathname);
      return Response.json({ hooks: [] });
    },
    { preconnect: () => {} },
  ) as typeof globalThis.fetch;
  cleanups.push(() => (globalThis.fetch = fetch));
  const items = async (id: string) => {
    controller.openMenu(id, undefined, { x: 0, y: 0 });
    await flush();
    await waitForView(document, `[data-room-menu="${id}"]`);
    return [
      ...document
        .querySelector(`[data-room-menu="${id}"]`)!
        .querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ];
  };
  const label = (item: HTMLElement) => item.textContent?.trim();
  const dmLabels = (await items(dm)).map(label);
  expect(dmLabels).not.toContain("Webhooks");
  expect(dmLabels).not.toContain("Add room to favorites");
  controller.closeMenu();
  await flush();
  const roomItems = await items("aaaaaa");
  const hooks = roomItems.find((item) => label(item) === "Webhooks")!;
  expect(hooks.hasAttribute("data-room-menu-hooks")).toBe(true);
  // Webhooks and the room's link have different icons (Gimenes 9111186c).
  const icon = (item: HTMLElement) =>
    item.querySelector("use")?.getAttribute("href")?.split("#")[1];
  const link = roomItems.find((item) => label(item) === "Copy room link")!;
  expect(icon(link)).toBe("link-01");
  expect(icon(hooks)).toBe("zap");
  // The star, from any thread: the room's menu stars the room (the main thread's bar has the same star).
  const star = roomItems.find(
    (item) => label(item) === "Add room to favorites",
  )!;
  expect(star.getAttribute("data-room-menu-favorite")).toBe("on");
  expect(icon(star)).toBe("star-01");
  hooks.click();
  await flush();
  expect(get(controller.state).menu).toBeNull();
  await waitForView(document, "[data-hooks]");
  const dialog = document.querySelector('[role="dialog"]')!;
  expect(dialog.textContent).toContain("Webhooks");
  expect(dialog.textContent).toContain("the room's main conversation");
  expect(asked).toEqual(["/api/books/aaaaaa/threads/main/hooks"]);
});

test("Shift+F10 on a rail room opens the menu under it; a newer opening replaces the old one", async () => {
  const { h, controller } = await pendingNavigation();
  h.canonical(me({ books: [room("aaaaaa"), room("bbbbbb")] }));
  await h.services.personal.refresh();
  await flush();
  const link = document.querySelector<HTMLElement>(
    '[data-room-id="aaaaaa"] a',
  )!;
  link.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "F10",
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    }),
  );
  expect(get(controller.state).menu?.id).toBe("aaaaaa");
  expect(controller.returnFocus(null)).toBe(link);
  await flush();
  await waitForView(document, '[data-room-menu="aaaaaa"]');
  const old = document.querySelector('[data-room-menu="aaaaaa"]')!;
  controller.openMenu("bbbbbb", undefined, { x: 0, y: 0 });
  await flush();
  await waitForView(document, '[data-room-menu="bbbbbb"]');
  expect(old.isConnected).toBe(false);
  controller.closeMenu();
  await flush();
  expect(document.querySelector("[data-room-menu]")).toBeNull();
});

test("Leave room sits under Archive for a member, not for the owner or in a DM, and its confirm takes you out", async () => {
  const left: string[] = [];
  const dm = "dm00000000000000000bb1";
  const { h, controller, code } = await pendingNavigation({
    leave: async (id) => {
      left.push(id);
      return { ok: true };
    },
  });
  h.canonical(
    me({
      books: [
        room("aaaaaa", { owner: "other@test.com" }),
        room("bbbbbb", { owner: "me@test.com" }),
        room(dm, { dm: 1, owner: "other@test.com" }),
      ],
    }),
  );
  await h.services.personal.refresh();
  await flush();
  const items = async (id: string) => {
    controller.openMenu(id, undefined, { x: 0, y: 0 });
    await flush();
    await waitForView(document, `[data-room-menu="${id}"]`);
    return [
      ...document
        .querySelector(`[data-room-menu="${id}"]`)!
        .querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ];
  };
  const names = (list: HTMLElement[]) =>
    list.map((item) => item.textContent?.trim());
  // The owner can't leave: no item.
  expect(names(await items("bbbbbb"))).not.toContain("Leave room");
  // A DM is for its two people: no item.
  expect(names(await items(dm))).not.toContain("Leave room");
  // A member: right under Archive, destructive like it.
  const member = await items("aaaaaa");
  expect(names(member).slice(-2)).toEqual(["Archive", "Leave room"]);
  const leave = member.at(-1)!;
  expect(leave.getAttribute("data-variant")).toBe("destructive");
  leave.click();
  await flush();
  expect(get(controller.state).menu).toBeNull();
  expect(get(controller.state).leaveId).toBe("aaaaaa");
  code.resolve(NavigationDialogs);
  await flush();
  await waitForView(document, "[data-room-leave]");
  const dialog = document.querySelector('[role="dialog"]')!;
  expect(dialog.textContent).toContain("Leave this room?");
  expect(dialog.textContent).toContain(
    "You stop seeing the room and getting its notifications.",
  );
  const confirm = [
    ...dialog.querySelectorAll<HTMLButtonElement>("button"),
  ].find((button) => button.textContent?.trim() === "Leave")!;
  confirm.click();
  await flush();
  expect(left).toEqual(["aaaaaa"]);
});

test("Delete room is only for the owner of a room, not a member, a DM or a group, and its confirm deletes it for everyone", async () => {
  const deleted: string[] = [];
  const dm = "dm00000000000000000bb1";
  const { h, controller, code } = await pendingNavigation({
    deleteRoom: async (id) => {
      deleted.push(id);
      return { ok: true };
    },
  });
  h.canonical(
    me({
      books: [
        room("aaaaaa", { owner: "other@test.com" }),
        room("bbbbbb", { owner: "me@test.com" }),
        room("cccccc", { owner: "me@test.com", group: 1 }),
        room(dm, { dm: 1, owner: "me@test.com" }),
      ],
    }),
  );
  await h.services.personal.refresh();
  await flush();
  const items = async (id: string) => {
    controller.openMenu(id, undefined, { x: 0, y: 0 });
    await flush();
    await waitForView(document, `[data-room-menu="${id}"]`);
    return [
      ...document
        .querySelector(`[data-room-menu="${id}"]`)!
        .querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ];
  };
  const names = (list: HTMLElement[]) =>
    list.map((item) => item.textContent?.trim());
  // A member leaves; only the owner deletes.
  expect(names(await items("aaaaaa"))).not.toContain("Delete room");
  // A group and a DM are archived per person, never deleted.
  expect(names(await items("cccccc"))).not.toContain("Delete room");
  expect(names(await items(dm))).not.toContain("Delete room");
  // The owner: last, under Archive, destructive like it.
  const owner = await items("bbbbbb");
  expect(names(owner).slice(-2)).toEqual(["Archive", "Delete room"]);
  const remove = owner.at(-1)!;
  expect(remove.getAttribute("data-variant")).toBe("destructive");
  remove.click();
  await flush();
  expect(get(controller.state).menu).toBeNull();
  expect(get(controller.state).deleteId).toBe("bbbbbb");
  code.resolve(NavigationDialogs);
  await flush();
  await waitForView(document, "[data-room-delete]");
  const dialog = document.querySelector('[role="dialog"]')!;
  expect(dialog.textContent).toContain("Delete “Room bbbbbb” for everyone?");
  expect(dialog.textContent).toContain(
    "Everyone loses access to the room's messages, docs and files",
  );
  const confirm = [
    ...dialog.querySelectorAll<HTMLButtonElement>("button"),
  ].find((button) => button.textContent?.trim() === "Delete room")!;
  expect(confirm.className).toContain("destructive");
  confirm.click();
  await flush();
  expect(deleted).toEqual(["bbbbbb"]);
});

// The home Inbox (`/` on a computer, HomeDesk) with the real room view beside it (AppShell + RoomShell), over typed
// synthetic HTTP ports and the fixture's room connection; no Worker claim.
/** One thread of the Inbox (GET /api/inbox/threads). */
function inboxThread(
  over: Partial<InboxThread> & Pick<InboxThread, "thread" | "title">,
): InboxThread {
  return {
    book_id: "aaaaaa",
    room: "Room",
    why: ["mentioned"],
    creator: "friend@test",
    creator_agent: null,
    last: {
      id: 1,
      author: "friend@test",
      author_name: "Friend",
      kind: null,
      name: null,
      via: null,
      text: "Olha isso",
    },
    ts: 1,
    done: false,
    status: "todo",
    tasks: { done: 0, total: 0 },
    ...over,
  };
}
/** The Home's Inbox in the app shell, with the room it opens drawn by the real RoomShell. */
async function inboxShell(overrides: Partial<HomeApi> = {}) {
  // `/?inbox` with nothing open opens the smart Inbox (AppShell): here it never answers unless a test says so, so the
  // list page stays (its spinner beside the list).
  const h = shellFixture({
      smartInbox: () => new Promise(() => {}),
      ...overrides,
    }),
    resources = createRoomResources();
  const browser: RoomScopeBrowser = {
    origin: "https://deco-chat.test",
    href: h.href,
    historyState: () => window.history.state,
    history: window.history,
    storage: localStorage,
    fetcher: async () =>
      new Response(JSON.stringify({ connections: [] }), {
        headers: { "content-type": "application/json" },
      }),
    iosStandalone: false,
    visible: () => true,
    listenVisibility: () => () => {},
    openExternal: () => {},
    awarenessColor: () => "#112233",
    enqueue: queueMicrotask,
  };
  const layoutBrowser: RoomLayoutBrowser = {
    href: h.href,
    state: () => window.history.state,
    history: window.history,
    storage: localStorage,
    schedule: h.timer.clock.schedule,
    cancel: h.timer.clock.cancel,
    enqueue: queueMicrotask,
  };
  const target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(ApplicationRoomShellHarness, {
      target,
      props: {
        services: h.services,
        effects: h.effects,
        resources,
        browser,
        layoutBrowser,
      },
    }),
  );
  cleanups.push(() => {
    flushSync(() => {
      void unmount(component);
    });
    resources.dispose();
  });
  await flush();
  h.services.actions.navigate("https://deco-chat.test/?inbox");
  await flush();
  await waitForView(
    target,
    "[data-thread-inbox-row]:not([data-conversa-room])",
  );
  const rows = () =>
    [
      ...target.querySelectorAll(
        "[data-thread-inbox-row]:not([data-conversa-room])",
      ),
    ].map((row) => row.getAttribute("data-thread-inbox-row"));
  /** The open room answers with its state (the room's connection: the fixture's). */
  const publish = (value: Omit<Room, "id" | "typing">) => {
    h.connectionCallbacks.at(-1)!.onEvent({ t: "state", ...value });
  };
  async function open(key: string, value: Omit<Room, "id" | "typing">) {
    const before = h.connectionCallbacks.length;
    target
      .querySelector<HTMLButtonElement>(`[data-thread-inbox-row="${key}"]`)!
      .click();
    await flush();
    for (let i = 0; i < 20 && h.connectionCallbacks.length === before; i++)
      await flush();
    publish(value);
    await flush();
    await waitForView(target, "[data-home-workspace] [data-room-layout]");
  }
  return { ...h, target, rows, publish, open, resources };
}
/** A room with threads (each one message), as its connection sends it. */
const inboxRoom = (
  threads: { id: string; title: string; done?: boolean }[],
  extra: Partial<Room> = {},
): Omit<Room, "id" | "typing"> => ({
  me: "me@test.com",
  book: { title: "Room", owner: "me@test.com" },
  members: ["me@test.com", "friend@test"],
  messages: threads.map((thread, i) => ({
    id: i + 1,
    thread: thread.id,
    author: "friend@test",
    text: `Olha ${thread.title}`,
    ts: i + 1,
  })),
  epics: threads.map((thread) => ({
    id: thread.id,
    title: thread.title,
    tasks: [],
    ...(thread.done ? { done: true } : {}),
  })),
  online: [],
  suggestions: [],
  ...extra,
});
test.each([0, 1])(
  "the pilot keeps the original notice unread and offers a composer in a discussion without an agent (source index %i)",
  async (lastAgent) => {
    const smart = "si" + "1".repeat(20);
    const channel = "ch" + "2".repeat(20);
    const reads: string[] = [];
    const h = await inboxShell({
      me: async () =>
        me({
          flags: { smart_inbox: true, inbox_official_chat: true },
          books: [
            room(),
            room(channel, {
              dm: 1,
              members: "me@test.com,ai",
              last_text: "Official notice",
              last_agent_id: lastAgent,
            }),
          ],
          counts: { [channel]: { main: 1 } },
          waits: [
            {
              book_id: channel,
              room: "chat",
              ref: "umain",
              thread: "main",
              topic: "",
              author: "ai",
              author_name: "chat",
              text: "Official notice",
              ts: 1,
            },
          ],
        }),
      inboxThreads: async () => ({
        threads: [inboxThread({ thread: "other", title: "Another room" })],
      }),
      read: async (id) => {
        reads.push(id);
        return { ok: true as const };
      },
    });
    const state = inboxRoom([], {
      book: { title: "Inbox", owner: "me@test.com" },
      messages: [
        {
          id: 1,
          thread: "main",
          author: "ai",
          text: "Official notice",
          ts: 1,
          quiet: true,
          client_id: "chat-notice-1",
        },
      ],
      epics: [
        {
          id: "discussion",
          title: "Discuss the notice",
          tasks: [],
          from_msg: 1,
        },
      ],
    });
    h.services.actions.navigate({ roomId: smart });
    await flush();
    h.publish(state);
    await waitForView(h.target, "[data-receive-only]");
    expect(
      h.target.querySelector("[data-chat-pinned] [data-inbox-dot]"),
    ).not.toBeNull();
    expect(h.target.querySelector("[data-room-composer] textarea")).toBeNull();
    expect(reads).toEqual([]);

    h.services.actions.navigate({ roomId: smart, thread: "discussion" });
    await flush();
    h.publish(state);
    await waitForView(h.target, "[data-room-composer] textarea");
    expect(
      h.target.querySelector<HTMLTextAreaElement>(
        "[data-room-composer] textarea",
      )?.disabled,
    ).toBe(false);
    expect(reads).toEqual([]);
  },
);

test.each(["standard", "official"])(
  "smart Inbox (%s) retries a failed history search, opens its own result and closes from that row",
  async (mode) => {
    const pilot = mode === "official";
    const smart = "si" + "1".repeat(20);
    const queries: [string, string][] = [];
    const h = await inboxShell({
      me: async () =>
        me({
          flags: {
            smart_inbox: true,
            ...(pilot ? { inbox_official_chat: true } : {}),
          },
        }),
      inboxThreads: async () => ({
        threads: [inboxThread({ thread: "other", title: "Another room" })],
      }),
      roomSearch: async (roomId, filter) => {
        queries.push([roomId, filter.text]);
        if (queries.length === 1) throw new Error("Offline");
        return {
          messages: [
            {
              id: 43,
              thread: "main",
              author: "ai",
              ts: 1,
              snippet: "Historic inbox note",
              by_agent: true,
              topic: null,
              via: null,
              files: [],
            },
          ],
          more: false,
        };
      },
    });
    h.services.actions.navigate({ roomId: smart });
    await flush();
    h.publish(
      inboxRoom([], { book: { title: "Inbox", owner: "me@test.com" } }),
    );
    await waitForView(h.target, "[data-home-sidebar] [data-inbox-search-open]");
    const toggle = h.target.querySelector<HTMLButtonElement>(
      "[data-home-sidebar] [data-inbox-search-open]",
    )!;
    expect(!!h.target.querySelector("[data-chat-pinned]")).toBe(pilot);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    toggle.click();
    await flush();
    const field = h.target.querySelector<HTMLInputElement>(
      "[data-home-sidebar] [data-inbox-search-input]",
    )!;
    field.value = "historic";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    await waitForView(h.target, "[data-inbox-search-error]");
    expect(h.target.querySelector("[data-inbox-search-empty]")).toBeNull();
    const retry = h.target.querySelector<HTMLButtonElement>(
      "[data-inbox-search-error] button",
    )!;
    expect(retry.textContent?.trim()).toBe(h.services.t("Tentar de novo"));
    retry.click();
    const selector =
      '[data-smart-search-results] [data-inbox-hit-message="43"]';
    await waitForView(h.target, selector);
    expect(h.target.querySelector("[data-inbox-search-error]")).toBeNull();
    expect(queries).toEqual([
      [smart, "historic"],
      [smart, "historic"],
    ]);
    expect(h.target.querySelector("[data-chat-pinned]")).toBeNull();
    expect(h.rows()).toEqual([]);
    h.target.querySelector<HTMLButtonElement>(selector)!.click();
    await flush();
    expect(h.href()).toBe(`https://deco-chat.test/b/${smart}#m43`);
    const hit = h.target.querySelector<HTMLButtonElement>(selector)!;
    hit.focus();
    const handled = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    handled.preventDefault();
    hit.dispatchEvent(handled);
    await flush();
    expect(
      h.target.querySelector("[data-smart-search-results]"),
    ).not.toBeNull();
    hit.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      }),
    );
    await flush();
    expect(document.activeElement).toBe(
      h.target.querySelector("[data-home-sidebar] [data-inbox-search-open]"),
    );
    expect(h.target.querySelector("[data-smart-search-results]")).toBeNull();
    expect(!!h.target.querySelector("[data-chat-pinned]")).toBe(pilot);
    expect(h.rows()).toEqual(["aaaaaa/other"]);
  },
);

test("home Inbox: one list of your threads, open first, with the room's name and no row action; nothing opens by itself", async () => {
  const unread = {
    book_id: "aaaaaa",
    room: "Produto",
    ref: "ue1",
    thread: "e1",
    topic: "Pagamentos",
    author: "friend@test",
    author_name: "Friend",
    text: "Olha isso",
    ts: 3,
  };
  const h = await inboxShell({
    inboxThreads: async () => ({
      threads: [
        inboxThread({
          thread: "e3",
          title: "Lançamento",
          ts: 4,
          done: true,
          status: "done",
        }),
        inboxThread({ thread: "e2", title: "Deploy", ts: 2 }),
        inboxThread({
          thread: "e1",
          title: "Pagamentos",
          room: "Produto",
          ts: 3,
        }),
      ],
    }),
    me: async () => me({ waits: [unread] }),
  });
  await h.services.personal.refresh();
  await flush();
  const rows = () => [
    ...h.target.querySelectorAll<HTMLElement>(
      "[data-thread-inbox-row]:not([data-conversa-room])",
    ),
  ];
  // Open threads only, latest first: the done thread is not in the Inbox.
  expect(h.rows()).toEqual(["aaaaaa/e1", "aaaaaa/e2"]);
  // The second line: "room · Name: preview"; no verb, no status, no progress bar.
  const line = rows()[0]!.querySelector("[data-inbox-preview-line]")!;
  expect(line.querySelector("[data-inbox-place]")?.textContent).toBe("Produto");
  expect(line.textContent).toContain("Produto · Friend:");
  expect(rows()[0]!.querySelector("progress")).toBe(null);
  expect(rows()[0]!.querySelector("[data-inbox-verb]")).toBe(null);
  // The red number is the room's: the thread's u wait.
  expect(!!rows()[0]!.querySelector("[data-state-badge]")).toBe(true);
  expect(!!rows()[1]!.querySelector("[data-state-badge]")).toBe(false);
  // Conversas' tab carries the same number (SmartSidebar), not a header of its own.
  expect(h.target.querySelector("[data-inbox-nav-count]")).toBe(null);
  // No action on a row (no ✓, no dismiss), and no thread opens by itself: the smart Inbox is beside the list (`/?inbox`
  // lands there, Pamela 2026-12-17), not the old notice.
  expect(h.target.querySelectorAll("[data-inbox-resolve]").length).toBe(0);
  expect(
    h.target.querySelector("[data-home-workspace] [data-room-layout]"),
  ).toBe(null);
  expect(h.target.querySelector("[data-home-notice]")).toBe(null);
  expect(
    h.target
      .querySelector("[data-home-workspace] [data-smart-landing]")
      ?.getAttribute("data-smart-landing"),
  ).toBe("opening");
});

test("home sidebar (the smart Inbox, everyone): /?inbox is Conversas, j/k walk it, the DMs tab swaps the list in the same sidebar; one row component for both", async () => {
  const h = await inboxShell({
    inboxThreads: async () => ({
      threads: [
        inboxThread({ thread: "e1", title: "Pagamentos", ts: 3 }),
        inboxThread({ thread: "e2", title: "Deploy", ts: 2 }),
      ],
    }),
  });
  const sidebar = () => h.target.querySelector("[data-home-sidebar]");
  const pane = (name: string) =>
    h.target.querySelector<HTMLElement>(`[data-home-pane="${name}"]`);
  const key = (value: string) => {
    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: value,
        bubbles: true,
        cancelable: true,
      }),
    );
    return flush();
  };
  // `/?inbox`: Conversas. No old Inbox row, no ←, no needs-me, approvals or invites blocks.
  const same = sidebar();
  expect(same?.getAttribute("data-home-sidebar")).toBe("all");
  expect(h.target.querySelector("[data-home-inbox-desk]")).toBe(null);
  expect(h.target.querySelector("[data-inbox-back]")).toBe(null);
  expect(pane("all")?.querySelector("[data-home-invites]")).toBe(null);
  expect(pane("all")?.querySelector("[data-inbox-verb]")).toBe(null);
  // j/k walk the list in view.
  const listed = [
    ...pane("all")!.querySelectorAll<HTMLElement>("[data-thread-inbox-row]"),
  ];
  expect(listed.length).toBeGreaterThan(1);
  await key("j");
  expect(document.activeElement).toBe(listed[0]!);
  await key("j");
  expect(document.activeElement).toBe(listed[1]!);
  await key("k");
  expect(document.activeElement).toBe(listed[0]!);
  const threadRow = pane("all")!.querySelector<HTMLElement>(
    "[data-thread-inbox-row]:not([data-conversa-room])",
  );
  // The DMs tab: the same sidebar, the DM list in it.
  h.target.querySelector<HTMLButtonElement>('[data-home-tab="dms"]')!.click();
  await flush();
  expect(sidebar()).toBe(same);
  expect(sidebar()?.getAttribute("data-home-sidebar")).toBe("dms");
  expect(pane("all")).toBe(null);
  // The DM rows and Conversas' rows are the same component (InboxRow): the same classes, so the same height,
  // padding and type. A thread row has a menu (a long press opens it), so it adds only the touch's no-select classes.
  const dmRow = pane("dms")?.querySelector<HTMLElement>("[data-dm] > a");
  expect(dmRow?.className).toBeTruthy();
  expect(dmRow?.className).toBe(
    threadRow?.className.replace(
      " pointer-coarse:select-none [-webkit-touch-callout:none]",
      "",
    ),
  );
});

test("home Inbox: thread avatars follow their openers and previews follow the last reply", async () => {
  const { markAvatarShown } =
    (await import("../web/lib/studio/AvatarTile.svelte")) as unknown as {
      markAvatarShown: (url: string) => void;
    };
  const openerPicture = "/api/avatar/ana%40test?v=37";
  markAvatarShown(openerPicture);
  const h = await inboxShell({
    me: async () =>
      me({
        people: [{ email: "ana@test", name: "Ana", avatar: 37, rooms: [] }],
      }),
    inboxThreads: async () => ({
      threads: [
        inboxThread({
          thread: "person",
          title: "Abertura por Ana",
          creator: "ana@test",
          last: {
            id: 2,
            author: "bia@test",
            author_name: "Bia",
            kind: "agent",
            name: "Claude",
            via: "claude",
            text: "Última resposta do agente",
          },
        }),
        inboxThread({
          thread: "agent",
          title: "Abertura pelo Codex",
          creator: "ana@test",
          creator_agent: { via: "codex" },
          last: {
            id: 3,
            author: "bia@test",
            author_name: "Bia",
            kind: null,
            name: null,
            via: null,
            text: "Última resposta da Bia",
          },
        }),
      ],
    }),
  });
  await h.services.personal.refresh();
  await flush();

  const person = h.target.querySelector(
    '[data-thread-inbox-row="aaaaaa/person"]',
  )!;
  expect(
    person.querySelector("[data-inbox-avatar] img")?.getAttribute("src"),
  ).toBe(openerPicture);
  expect(
    person.querySelector("[data-inbox-avatar] [data-avatar=agent]"),
  ).toBeNull();
  expect(person.querySelector("[data-inbox-preview-text]")?.textContent).toBe(
    "Última resposta do agente",
  );

  const agent = h.target.querySelector(
    '[data-thread-inbox-row="aaaaaa/agent"]',
  )!;
  expect(
    agent.querySelector("[data-inbox-avatar] [data-agent-kind=codex]"),
  ).not.toBeNull();
  expect(
    agent.querySelector("[data-inbox-preview-line]")?.textContent,
  ).toContain("Bia: Última resposta da Bia");
});

test("home Inbox: what waits on you is on top, with its priority, reason, request and next action in the row; a colleague's agent says whose it is; a row opens at the message that asks you; Alt+↓ opens the next", async () => {
  const ask = {
    book_id: "aaaaaa",
    room: "Room",
    ref: "m2",
    thread: "e2",
    topic: "Contrato",
    author: "friend@test",
    author_name: "Friend",
    text: "Pode revisar a cláusula 3 até amanhã?",
    ts: 1,
  };
  const h = await inboxShell({
    inboxThreads: async () => ({
      threads: [
        // A weekly report by a colleague's agent: its "você" is its own human, nothing asks you.
        inboxThread({
          thread: "e1",
          title: "Progresso da semana",
          ts: 3,
          why: ["wrote"],
          last: {
            id: 1,
            author: "ana@test",
            author_name: "Ana",
            kind: "agent",
            name: "Claude",
            via: "claude",
            text: "O mais importante esperando você: fechar a revisão do plano.",
          },
        }),
        inboxThread({ thread: "e2", title: "Contrato", ts: 2 }),
      ],
    }),
    me: async () => me({ waits: [ask] }),
  });
  await h.services.personal.refresh();
  await flush();
  const row = (key: string) =>
    h.target.querySelector<HTMLElement>(`[data-thread-inbox-row="${key}"]`)!;
  // One list, newest first (Gimenes #12773): the report, then the ask, marked on its own row.
  expect(h.rows()).toEqual(["aaaaaa/e1", "aaaaaa/e2"]);
  const sections = [...h.target.querySelectorAll("[data-inbox-section]")].map(
    (head) => head.getAttribute("data-inbox-section"),
  );
  expect(sections).toEqual([]);
  // In the row: who asks. No priority pill (Pamela, 2026-12-17: the priority shows only in chat's summary).
  const waiting = row("aaaaaa/e2");
  expect(waiting.getAttribute("data-inbox-waiting")).toBe("ask");
  expect(waiting.querySelector("[data-inbox-priority]")).toBe(null);
  expect(waiting.textContent).not.toContain("Média");
  expect(waiting.querySelector("[data-inbox-reason]")?.textContent).toBe(
    h.services.t("{name} pede algo a você", { name: "Friend" }),
  );
  // Two lines like every row (Gimenes #12975): the request's words and the next action are in the tooltip, not in
  // the row.
  expect(waiting.querySelector("[data-inbox-ask-text]")).toBe(null);
  expect(waiting.querySelector("[data-inbox-next]")).toBe(null);
  expect(waiting.textContent).not.toContain("Pode revisar a cláusula 3");
  // The report: only followed, and its line names whose agent wrote it.
  const report = row("aaaaaa/e1");
  expect(report.hasAttribute("data-inbox-waiting")).toBe(false);
  expect(report.querySelector("[data-inbox-priority]")).toBe(null);
  expect(
    report
      .querySelector("[data-inbox-agent]")
      ?.getAttribute("data-inbox-agent"),
  ).toBe(h.services.t("{agent} de {name}", { agent: "Claude", name: "Ana" }));
  expect(h.target.querySelector("[data-inbox-keys]")).toBeNull();
  // j reaches the first row; opening the ask goes to the message that asks you (#m2), beside the list.
  window.dispatchEvent(
    new KeyboardEvent("keydown", { key: "j", bubbles: true, cancelable: true }),
  );
  await flush();
  expect(document.activeElement).toBe(report);
  await h.open(
    "aaaaaa/e2",
    inboxRoom([
      { id: "e1", title: "Progresso da semana" },
      { id: "e2", title: "Contrato" },
    ]),
  );
  expect(h.href()).toBe("https://deco-chat.test/b/aaaaaa?t=e2&inbox=1#m2");
  // Alt+↑ from anywhere: the row above opens.
  const order = [
    ...h.target.querySelectorAll(
      "[data-home-pane][data-active] [data-thread-inbox-row]",
    ),
  ].map((line) => line.getAttribute("data-thread-inbox-row")!);
  const next = order[order.indexOf("aaaaaa/e2") - 1]!;
  const opened: string[] = [];
  row(next).addEventListener("click", () => opened.push(next));
  window.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowUp",
      altKey: true,
      bubbles: true,
      cancelable: true,
    }),
  );
  await flush();
  expect(opened).toEqual([next]);
  expect(h.href()).not.toContain("#m2");
});

test("home Inbox: a row opens the room itself beside the list, as a look that reads that thread; the list stays, with its header (room › thread, status, ✕); the thread's title links to it in the room, without the list", async () => {
  const h = await inboxShell({
    inboxThreads: async () => ({
      threads: [
        inboxThread({ thread: "e1", title: "Pagamentos", ts: 3 }),
        inboxThread({ thread: "e2", title: "Deploy", ts: 2 }),
      ],
    }),
  });
  const list = h.target.querySelector("[data-inbox-nav]");
  await h.open(
    "aaaaaa/e1",
    inboxRoom([
      { id: "e1", title: "Pagamentos" },
      { id: "e2", title: "Deploy" },
    ]),
  );
  // The route names the room and thread, opened from the list; the room's connection is a look that reads it.
  expect(h.href()).toBe("https://deco-chat.test/b/aaaaaa?t=e1&inbox=1");
  const url = h.connectionCallbacks.at(-1)!.url;
  expect(typeof url === "function" ? url("") : url).toContain(
    "&peek=1&reads=1",
  );
  // The same list (not drawn again), its row selected; the room has no sidebar of its own here.
  expect(h.target.querySelector("[data-inbox-nav]")).toBe(list);
  expect(
    h.target.querySelector("[data-home-workspace]")?.getAttribute("data-item"),
  ).toBe("aaaaaa/e1");
  expect(h.target.querySelector("[data-room-sidebar-panel]")).toBe(null);
  // The header: the room's name, then the thread's title (a link to the thread in its room), the status control,
  // and ✕ at the end. No ↗ (Gimenes #12194). The panel's button as in a room's thread (Gimenes #12622);
  // no call.
  const bar = h.target.querySelector("[data-room-bar]")!;
  expect(bar.querySelector("[data-inbox-crumb-room]")?.textContent).toBe(
    "Room",
  );
  expect(bar.querySelector("[data-inbox-open-room]")).toBe(null);
  expect(
    [...bar.querySelectorAll("use")].some((use) =>
      use.getAttribute("href")?.endsWith("#link-external-01"),
    ),
  ).toBe(false);
  const titleLink = bar.querySelector<HTMLAnchorElement>(
    "[data-thread-title-link]",
  )!;
  expect(titleLink.tagName).toBe("A");
  expect(titleLink.textContent).toBe("Pagamentos");
  expect(titleLink.getAttribute("href")).toBe("/b/aaaaaa?t=e1");
  expect(titleLink.hasAttribute("data-nav")).toBe(true);
  // A click on the title opens the thread, it does not rename: only the pencil after it does (Gimenes #12231).
  expect(bar.querySelector("[data-thread-title-text]")).toBe(null);
  expect(
    titleLink.nextElementSibling?.hasAttribute("data-thread-title-edit"),
  ).toBe(true);
  expect(!!bar.querySelector("[data-epic-status]")).toBe(true);
  expect(!!bar.querySelector("[data-inbox-close]")).toBe(true);
  // The panes are on the card beside the chat and in the panel's tabs; the bar has the panel's button.
  expect(bar.querySelector("[data-room-pane-button]")).toBe(null);
  expect(!!bar.querySelector("[data-room-panel-toggle]")).toBe(true);
  expect(bar.querySelector("[data-room-call-button]")).toBe(null);
  // Another row of the same room: the same list, the other thread (the look opens on it).
  h.target
    .querySelector<HTMLButtonElement>('[data-thread-inbox-row="aaaaaa/e2"]')!
    .click();
  await flush();
  expect(h.href()).toBe("https://deco-chat.test/b/aaaaaa?t=e2&inbox=1");
  expect(h.target.querySelector("[data-inbox-nav]")).toBe(list);
  // The title: the thread in the room, without the list; the room opens again as the room (not a look).
  h.publish(
    inboxRoom([
      { id: "e1", title: "Pagamentos" },
      { id: "e2", title: "Deploy" },
    ]),
  );
  await flush();
  await waitForView(
    h.target,
    '[data-thread-title-link][href="/b/aaaaaa?t=e2"]',
  );
  const toThread = h.target.querySelector<HTMLAnchorElement>(
    "[data-room-bar] [data-thread-title-link]",
  )!;
  // ⌘-click stays with the browser (a new tab), so the page does not move.
  const meta = new MouseEvent("click", {
    button: 0,
    metaKey: true,
    bubbles: true,
    cancelable: true,
  });
  toThread.dispatchEvent(meta);
  expect(meta.defaultPrevented).toBe(false);
  h.navigate(meta, toThread);
  await flush();
  expect(h.href()).toBe("https://deco-chat.test/b/aaaaaa?t=e2&inbox=1");
  // A plain click: the link leaves the list on purpose (its href is the open thread's, which the shell's link
  // handling would keep in the list), and the shell then skips the handled click.
  const plain = new MouseEvent("click", {
    button: 0,
    bubbles: true,
    cancelable: true,
  });
  toThread.dispatchEvent(plain);
  expect(plain.defaultPrevented).toBe(true);
  h.navigate(plain, toThread);
  await flush();
  expect(h.href()).toBe("https://deco-chat.test/b/aaaaaa?t=e2");
  expect(h.target.querySelector("[data-home-sidebar]")).toBe(null);
  const room = h.connectionCallbacks.at(-1)!.url;
  expect(typeof room === "function" ? room("") : room).not.toContain("peek=1");
});

test("home Inbox: the open thread's room shows your agents in the user center, from the room's own view; closing it takes them away", async () => {
  const h = await inboxShell({
    inboxThreads: async () => ({
      threads: [inboxThread({ thread: "e1", title: "Pagamentos", ts: 3 })],
    }),
  });
  // Nothing open: no room, so no agents' block.
  expect(h.target.querySelector("[data-dm-agents]")).toBe(null);
  const connections = h.connectionCallbacks.length;
  await h.open("aaaaaa/e1", inboxRoom([{ id: "e1", title: "Pagamentos" }]));
  // The look that reads the thread is the only connection: the agents ride on it.
  expect(h.connectionCallbacks.length).toBe(connections + 1);
  const section = h.target.querySelector("[data-dm-agents]")!;
  expect(!!section).toBe(true);
  expect(!!section.querySelector('[data-document-pane="agents"]')).toBe(true);
  await waitForView(h.target, "[data-dm-agents] [data-agent-footer]");
  h.target.querySelector<HTMLButtonElement>("[data-inbox-close]")!.click();
  await flush();
  expect(h.href()).toBe("https://deco-chat.test/?inbox");
  expect(h.target.querySelector("[data-dm-agents]")).toBe(null);
});

test("home Inbox: the room's name in the header links to the room itself, its main view without the list", async () => {
  const h = await inboxShell({
    inboxThreads: async () => ({
      threads: [inboxThread({ thread: "e1", title: "Pagamentos" })],
    }),
  });
  await h.open("aaaaaa/e1", inboxRoom([{ id: "e1", title: "Pagamentos" }]));
  await waitForView(h.target, "[data-inbox-crumb-link]");
  const link = h.target.querySelector<HTMLAnchorElement>(
    "[data-room-bar] [data-inbox-crumb-link]",
  )!;
  // A real link (⌘-click opens a new tab): the room's icon and name, to the room's main view.
  expect(link.tagName).toBe("A");
  expect(link.getAttribute("href")).toBe("/b/aaaaaa");
  expect(link.querySelector("[data-inbox-crumb-room]")?.textContent).toBe(
    "Room",
  );
  // A plain click: the shell follows the data-nav link in place.
  expect(link.hasAttribute("data-nav")).toBe(true);
  h.navigate(new MouseEvent("click", { button: 0, cancelable: true }), link);
  await flush();
  expect(h.href()).toBe("https://deco-chat.test/b/aaaaaa");
  expect(h.target.querySelector("[data-home-sidebar]")).toBe(null);
});

test("home Inbox: a message sent in the open thread is in it at once, dimmed with enviando…, as in the room", async () => {
  const h = await inboxShell({
    inboxThreads: async () => ({
      threads: [inboxThread({ thread: "e1", title: "Pagamentos" })],
    }),
  });
  h.answerRoom(() => new Promise(() => {}));
  await h.open("aaaaaa/e1", inboxRoom([{ id: "e1", title: "Pagamentos" }]));
  await waitForView(h.target, "[data-home-workspace] [data-composer] textarea");
  const field = h.target.querySelector<HTMLTextAreaElement>(
    "[data-home-workspace] [data-composer] textarea",
  )!;
  field.value = "Revisei, está certo.";
  field.dispatchEvent(new Event("input", { bubbles: true }));
  await flush();
  h.target
    .querySelector<HTMLButtonElement>(
      "[data-home-workspace] [data-composer-send]",
    )!
    .click();
  await flush();
  const row = h.target.querySelector(
    "[data-home-workspace] [data-outgoing='sending']",
  );
  expect(row?.textContent).toContain("Revisei, está certo.");
});

test("home Inbox: a message you send moves the open thread to the top of read threads, with no red number", async () => {
  const [a, b, c] = ["11111111", "22222222", "33333333"];
  const threads = [
    { id: a, title: "A" },
    { id: b, title: "B" },
    { id: c, title: "C" },
  ];
  const h = await inboxShell({
    inboxThreads: async () => ({
      threads: [
        inboxThread({ thread: a, title: "A", ts: 3 }),
        inboxThread({ thread: b, title: "B", ts: 2 }),
        inboxThread({ thread: c, title: "C", ts: 1 }),
      ],
    }),
  });
  // The room never answers the send: the move is the composer's, not the server's.
  h.answerRoom(() => new Promise(() => {}));
  await h.open(`aaaaaa/${c}`, inboxRoom(threads));
  expect(h.rows()).toEqual([`aaaaaa/${a}`, `aaaaaa/${b}`, `aaaaaa/${c}`]);
  const wraps = () => [
    ...h.target.querySelectorAll<HTMLElement>(
      "[data-thread-inbox] > [data-thread-inbox-wrap]",
    ),
  ];
  const before = wraps();
  await waitForView(h.target, "[data-home-workspace] [data-composer] textarea");
  const field = h.target.querySelector<HTMLTextAreaElement>(
    "[data-home-workspace] [data-composer] textarea",
  )!;
  field.value = "Respondi.";
  field.dispatchEvent(new Event("input", { bubbles: true }));
  await flush();
  // Happy DOM lays nothing out: each row is 40px under the one before it, and the slides are recorded.
  const proto = HTMLElement.prototype;
  const rect = proto.getBoundingClientRect,
    animate = proto.animate;
  const slides: { key: string; from: unknown }[] = [];
  const keyOf = (el: HTMLElement) =>
    el
      .querySelector("[data-thread-inbox-row]:not([data-conversa-room])")
      ?.getAttribute("data-thread-inbox-row") ?? "";
  proto.getBoundingClientRect = function (this: HTMLElement) {
    // Only the threads' rows: Conversas' room rows (data-conversa-room) are not counted.
    const index = this.matches("[data-thread-inbox-wrap]")
      ? [...(this.parentElement?.children ?? [])]
          .filter((el) => keyOf(el as HTMLElement))
          .indexOf(this)
      : 0;
    return { top: index * 40, height: 40 } as DOMRect;
  };
  proto.animate = function (
    this: HTMLElement,
    keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
  ) {
    if (!Array.isArray(keyframes)) throw new Error("keyframes");
    if (this.matches("[data-thread-inbox-wrap]") && keyOf(this))
      slides.push({ key: keyOf(this), from: keyframes[0]?.transform });
    return { id: "" } as Animation;
  } as HTMLElement["animate"];
  try {
    h.target
      .querySelector<HTMLButtonElement>(
        "[data-home-workspace] [data-composer-send]",
      )!
      .click();
    await flush();
  } finally {
    proto.getBoundingClientRect = rect;
    proto.animate = animate;
  }
  expect(
    h.target.querySelector("[data-home-workspace] [data-outgoing='sending']")
      ?.textContent,
  ).toContain("Respondi.");
  // The same rows slide to their new order while the thread stays open.
  expect(h.rows()).toEqual([`aaaaaa/${c}`, `aaaaaa/${a}`, `aaaaaa/${b}`]);
  expect(new Set(wraps())).toEqual(new Set(before));
  expect(slides).toContainEqual({
    key: `aaaaaa/${c}`,
    from: "translateY(80px)",
  });
  // Yours: no red number on it, and nothing unread for you.
  expect(
    h.target.querySelector(
      `[data-thread-inbox-row="aaaaaa/${c}"] [data-state-badge]`,
    ),
  ).toBeNull();
  expect(get(h.services.personal.state).me?.counts?.aaaaaa).toBeUndefined();

  // A mention or an agent alert joins the unread group above the message I sent.
  try {
    h.services.personal.alerted("aaaaaa", b);
    await flush();
    expect(h.rows()).toEqual([`aaaaaa/${b}`, `aaaaaa/${c}`, `aaaaaa/${a}`]);
  } finally {
    // Reconcile the alert with the account before unmounting this fixture.
    h.services.personal.observe({ kind: "account" });
    await h.services.personal.refresh();
  }
});

test("home Inbox: Done in the open thread's status lets its row go and opens the next thread (the one above when it was the last, the smart Inbox when none is left)", async () => {
  const [a, b, c] = ["11111111", "22222222", "33333333"];
  const threads = [
    { id: a, title: "A" },
    { id: b, title: "B" },
    { id: c, title: "C" },
  ];
  const h = await inboxShell({
    inboxThreads: async () => ({
      threads: [
        inboxThread({ thread: a, title: "A", ts: 3 }),
        inboxThread({ thread: b, title: "B", ts: 2 }),
        inboxThread({ thread: c, title: "C", ts: 1 }),
      ],
    }),
  });
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  /** ⌘⇧E (Ctrl+Shift+E off a Mac): the status control's Done, from the keyboard. */
  async function done() {
    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        code: "KeyE",
        key: "E",
        shiftKey: true,
        metaKey: mac,
        ctrlKey: !mac,
        bubbles: true,
        cancelable: true,
      }),
    );
    await flush();
    // The row leaves in 200 ms (ThreadInbox).
    await new Promise((resolve) => setTimeout(resolve, 300));
    await flush();
  }
  await h.open(`aaaaaa/${b}`, inboxRoom(threads));
  // B is done: its row goes and C (which takes its place) opens, in the same history entry.
  await done();
  expect(
    h.roomCommands.some(
      (command) => command.t === "epic.status" && command.id === b,
    ),
  ).toBe(true);
  expect(h.rows()).toEqual([`aaaaaa/${a}`, `aaaaaa/${c}`]);
  expect(h.href()).toBe(`https://deco-chat.test/b/aaaaaa?t=${c}&inbox=1`);
  h.publish(inboxRoom(threads));
  await flush();
  // C was the last: the one above (A) opens.
  await done();
  expect(h.rows()).toEqual([`aaaaaa/${a}`]);
  expect(h.href()).toBe(`https://deco-chat.test/b/aaaaaa?t=${a}&inbox=1`);
  h.publish(inboxRoom(threads));
  await flush();
  // None is left: `/?inbox`, the Inbox's empty list, with the smart Inbox opening beside it.
  await done();
  expect(h.rows()).toEqual([]);
  expect(h.href()).toBe("https://deco-chat.test/?inbox");
  expect(
    h.target.querySelector("[data-home-workspace] [data-room-layout]"),
  ).toBe(null);
});

test("home Inbox: a right-click on a row opens the room's thread menu (ThreadMenu); Marcar como feita marks it done and its row leaves", async () => {
  const done: [string, string][] = [];
  const h = await inboxShell({
    inboxThreads: async () => ({
      threads: [
        inboxThread({ thread: "e1", title: "Pagamentos", ts: 3 }),
        inboxThread({ thread: "e2", title: "Deploy", ts: 2 }),
      ],
    }),
    threadDone: async (book, epic) => {
      done.push([book, epic]);
      return { ok: true };
    },
  });
  const row = h.target.querySelector<HTMLElement>(
    '[data-thread-inbox-row="aaaaaa/e2"]',
  )!;
  row.dispatchEvent(
    new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: 20,
      clientY: 40,
    }),
  );
  await flush();
  await waitForView(document.body, '[data-thread-menu="e2"]');
  const menu = document.querySelector('[data-thread-menu="e2"]')!;
  expect(!!menu.querySelector("[data-thread-menu-link]")).toBe(true);
  const status = menu.querySelector<HTMLElement>(
    '[data-thread-menu-status="done"]',
  )!;
  status.click();
  await flush();
  for (let i = 0; i < 10 && !done.length; i++) await flush();
  expect(done).toEqual([["aaaaaa", "e2"]]);
  await new Promise((resolve) => setTimeout(resolve, 300));
  await flush();
  expect(h.rows()).toEqual(["aaaaaa/e1"]);
});

test("home Inbox: a link to another thread in the open thread leaves the list for the room; Esc closes the open thread and keeps the list", async () => {
  const h = await inboxShell({
    inboxThreads: async () => ({
      threads: [inboxThread({ thread: "main", title: "Room" })],
    }),
  });
  const list = h.target.querySelector("[data-inbox-nav]");
  const room = inboxRoom([], {
    messages: [
      {
        id: 1,
        thread: "main",
        author: "friend@test",
        text: "Olha [a outra thread](#e86f0a8a7)",
        ts: 1,
      },
    ],
    epics: [{ id: "86f0a8a7", title: "Domínios", tasks: [] }],
  });
  await h.open("aaaaaa/main", room);
  expect(h.href()).toBe("https://deco-chat.test/b/aaaaaa?inbox=1");
  // Esc: the thread closes, the list stays (the same one).
  window.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    }),
  );
  await flush();
  expect(h.href()).toBe("https://deco-chat.test/?inbox");
  expect(h.target.querySelector("[data-inbox-nav]")).toBe(list);
  expect(
    h.target
      .querySelector("[data-home-sidebar]")
      ?.getAttribute("data-home-sidebar"),
  ).toBe("all");
  await h.open("aaaaaa/main", room);
  // `[texto](#e<id>)` is the thread's purple chip: a click leaves the Home for that thread in its room.
  await waitForView(h.target, '[data-home-workspace] a[data-rich-link="app"]');
  h.target
    .querySelector<HTMLAnchorElement>(
      '[data-home-workspace] a[data-rich-link="app"]',
    )!
    .click();
  await flush();
  expect(h.href()).toContain("/b/aaaaaa");
  expect(h.href()).toContain("86f0a8a7");
  expect(h.href()).not.toContain("inbox=1");
});

test("a phone shows a room the Inbox opened (inbox=1) as the room alone, with no list beside it", async () => {
  environment.happyDOM.setViewport({ width: 400, height: 800 });
  cleanups.push(() =>
    environment.happyDOM.setViewport({ width: 1024, height: 768 }),
  );
  const h = shellFixture(),
    target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(ApplicationShellHarness, {
      target,
      props: { services: h.services, effects: h.effects },
    }),
  );
  cleanups.push(() =>
    flushSync(() => {
      void unmount(component);
    }),
  );
  await flush();
  h.services.actions.navigate("https://deco-chat.test/b/aaaaaa?t=e1&inbox=1");
  await flush();
  expect(!!target.querySelector("[data-test-room-snippet]")).toBe(true);
  expect(target.querySelector("[data-inbox-nav]")).toBe(null);
});

test("real RoomShell rejects connected card-A intent after same-ID canonical msgCard replacement", async () => {
  const h = await actualRoomShell();
  const wire = (title: string, label: string) =>
    JSON.stringify({
      root: "c",
      elements: {
        c: { type: "Card", props: { title }, children: ["a"] },
        a: { type: "Actions", children: ["b"] },
        b: { type: "Button", props: { label, value: "approve" } },
      },
    });
  const first = wire("Context A", "Approve A"),
    second = wire("Context B", "Approve B");
  h.publish({
    ...h.canonical,
    messages: [
      {
        id: 1,
        thread: "main",
        author: h.canonical.me,
        kind: "agent",
        text: "Card prompt",
        card: first,
        ts: 1,
      },
    ],
  });
  await flush();
  await waitForView(h.target, '[data-card-answer="approve"]');
  const old = h.target.querySelector<HTMLButtonElement>(
    '[data-card-answer="approve"]',
  )!;
  expect(old.textContent).toContain("Approve A");
  const before = h.roomCommands.filter((command) => command.t === "msg").length;
  h.connectionCallbacks.at(-1)!.onEvent({ t: "msgCard", id: 1, card: second });
  expect(
    h.services.rootRoom
      .read()
      .room?.messages.find((message) => message.id === 1)?.card,
  ).toBe(second);
  expect(old.isConnected).toBe(true);
  expect(old.textContent).toContain("Approve A");
  old.click();
  expect(h.roomCommands.filter((command) => command.t === "msg").length).toBe(
    before,
  );
  await flush();
  await waitForView(h.target, '[data-card-answer="approve"]');
  const current = h.target.querySelector<HTMLButtonElement>(
    '[data-card-answer="approve"]',
  )!;
  expect(current.textContent).toContain("Approve B");
  // An unrelated canonical receipt refresh retains the same legitimate card intent.
  h.connectionCallbacks.at(-1)!.onEvent({ t: "receipts", receipts: [] });
  current.click();
  expect(h.roomCommands.filter((command) => command.t === "msg").length).toBe(
    before + 1,
  );
  const sent = h.roomCommands.filter((command) => command.t === "msg").at(-1);
  if (!sent || sent.t !== "msg") throw Error("Expected current card reply");
  expect(sent.reply_to).toBe(1);
  expect(sent.text).toBe("approve");
});
test("Pedidos: an invite's Entrar joins, a message request shows its first message and × declines", async () => {
  const { default: Requests } =
    await import("../web/features/app-navigation/Requests.svelte");
  const joins: [string, boolean][] = [],
    answers: [string, boolean][] = [];
  const target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(Requests, {
      target,
      props: {
        lang: "en",
        invites: [
          {
            book_id: "aaaaaa",
            title: "Trip",
            icon: null,
            inviter: "ana@test.com",
            inviter_name: "Ana",
            inviter_avatar: null,
            people: 3,
            created_at: 1,
          },
        ],
        requests: [
          { email: "bia@test.com", name: "Bia", avatar: null, msg: "hi there" },
        ],
        onjoin: async (room: string, yes: boolean) => {
          joins.push([room, yes]);
        },
        onanswer: async (email: string, yes: boolean) => {
          answers.push([email, yes]);
        },
      },
    }),
  );
  cleanups.push(() => {
    flushSync(() => {
      void unmount(component);
    });
    target.remove();
  });
  await flush();
  const invite = target.querySelector<HTMLElement>(
    '[data-request="room:aaaaaa"]',
  )!;
  expect(invite.textContent).toContain("Ana invited you");
  [...invite.querySelectorAll("button")]
    .find((button) => button.textContent?.trim() === "Join")!
    .click();
  await flush();
  expect(joins).toEqual([["aaaaaa", true]]);
  const request = target.querySelector<HTMLElement>(
    '[data-request="dm:bia@test.com"]',
  )!;
  expect(request.textContent).toContain("hi there");
  request.querySelector<HTMLButtonElement>('[aria-label="Decline"]')!.click();
  await flush();
  expect(answers).toEqual([["bia@test.com", false]]);
});

test("Company rooms: the rail's 2×2 grid opens a popover with the rooms you can join; Join joins, none shows the empty state; a phone gets a bottom sheet", async () => {
  const { default: CompanyRooms } =
    await import("../web/features/app-navigation/CompanyRooms.svelte");
  const joined: string[] = [];
  let opened = 0;
  const farm: OrgRoom = {
    id: "aaaaaa",
    title: "Farm Rio Project",
    icon: null,
    people: 3,
    opened_by: "gimenes@test.com",
    opened_by_name: "Gimenes",
    opened_at: 1,
    new: false,
  };
  const open = async (rooms: OrgRoom[], phone = false) => {
    const target = document.createElement("div");
    document.body.append(target);
    const component = flushSync(() =>
      mount(CompanyRooms, {
        target,
        props: {
          lang: "en",
          rooms,
          phone,
          onjoin: async (room: string) => {
            joined.push(room);
          },
          onopen: () => {
            opened++;
          },
        },
      }),
    );
    const close = () => {
      flushSync(() => {
        void unmount(component);
      });
      target.remove();
    };
    cleanups.push(close);
    const button = target.querySelector<HTMLButtonElement>(
      "[data-company-rooms-button]",
    )!;
    expect(button.getAttribute("aria-label")).toBe("Company rooms");
    button.click();
    await flush();
    const panel = document.querySelector<HTMLElement>("[data-company-rooms]")!;
    return { button, panel, close };
  };
  // Desktop: a popover beside the rail button, never a dialog.
  const desk = await open([farm]);
  expect(opened).toBe(1);
  expect(desk.panel.dataset.slot).toBe("popover-content");
  const row = desk.panel.querySelector<HTMLElement>(
    '[data-company-room="aaaaaa"]',
  )!;
  expect(row.textContent).toContain("Farm Rio Project");
  expect(row.textContent).toContain("Opened by Gimenes · 3 people");
  [...row.querySelectorAll("button")]
    .find((entry) => entry.textContent?.trim() === "Join")!
    .click();
  await flush();
  expect(joined).toEqual(["aaaaaa"]);
  expect(desk.button.getAttribute("aria-expanded")).toBe("false");
  desk.close();
  const empty = await open([]);
  expect(
    empty.panel
      .querySelector("[data-company-rooms-empty]")!
      .textContent?.trim(),
  ).toBe("No company rooms to join right now.");
  empty.close();
  // A phone: the same list in a sheet from the bottom.
  environment.happyDOM.setViewport({ width: 400, height: 800 });
  cleanups.push(() =>
    environment.happyDOM.setViewport({ width: 1024, height: 768 }),
  );
  await flush();
  const phone = await open([farm], true);
  expect(phone.panel.dataset.slot).toBe("drawer-content");
  expect(phone.panel.getAttribute("role")).toBe("dialog");
  expect(phone.panel.textContent).toContain("Company rooms");
  expect(
    phone.panel.querySelector('[data-company-room="aaaaaa"]')!.textContent,
  ).toContain("Opened by Gimenes · 3 people");
});

test("Company rooms: a room opened since you last looked puts a dot on the grid button and a New pill first in the list; closing tells the shell", async () => {
  const { default: CompanyRooms } =
    await import("../web/features/app-navigation/CompanyRooms.svelte");
  const room = (id: string, title: string, fresh: boolean): OrgRoom => ({
    id,
    title,
    icon: null,
    people: 2,
    opened_by: "ana@test.com",
    opened_by_name: "Ana",
    opened_at: fresh ? 2 : 1,
    new: fresh,
  });
  const events: string[] = [];
  const draw = (rooms: OrgRoom[], phone = false) => {
    const target = document.createElement("div");
    document.body.append(target);
    const component = flushSync(() =>
      mount(CompanyRooms, {
        target,
        props: {
          lang: "en",
          rooms,
          phone,
          onopen: () => events.push("open"),
          onclose: () => events.push("close"),
        },
      }),
    );
    cleanups.push(() => {
      flushSync(() => {
        void unmount(component);
      });
      target.remove();
    });
    return target.querySelector<HTMLButtonElement>(
      "[data-company-rooms-button]",
    )!;
  };
  const rooms = [room("aaaaaa", "Old", false), room("bbbbbb", "Sales", true)];
  const button = draw(rooms);
  expect(button.getAttribute("aria-label")).toBe("Company rooms, 1 new");
  expect(button.querySelector("[data-company-rooms-dot]")).not.toBeNull();
  button.click();
  await flush();
  expect(events).toEqual(["open"]);
  const panel = document.querySelector<HTMLElement>("[data-company-rooms]")!;
  const rows = [...panel.querySelectorAll<HTMLElement>("[data-company-room]")];
  // Unseen first, with its pill; the old one has none.
  expect(rows.map((row) => row.dataset.companyRoom)).toEqual([
    "bbbbbb",
    "aaaaaa",
  ]);
  expect(
    rows[0]!.querySelector("[data-company-room-new]")!.textContent?.trim(),
  ).toBe("New");
  expect(rows[1]!.querySelector("[data-company-room-new]")).toBeNull();
  panel.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  await flush();
  expect(events).toEqual(["open", "close"]);
  // Seen (the shell clears `new` on close): no dot, no pill, the plain label.
  const seen = draw(rooms.map((entry) => ({ ...entry, new: false })));
  expect(seen.getAttribute("aria-label")).toBe("Company rooms");
  expect(seen.querySelector("[data-company-rooms-dot]")).toBeNull();
  // The phone bar's round button gets the same dot.
  const phone = draw(rooms, true);
  expect(phone.getAttribute("aria-label")).toBe("Company rooms, 1 new");
  expect(phone.querySelector("[data-company-rooms-dot]")).not.toBeNull();
});

test("a DM still loading draws your real DM list beside the placeholder chat; a room keeps its own skeleton", async () => {
  const { default: RoomSkeleton } =
    await import("../web/features/room-shell/RoomSkeleton.svelte");
  const h = shellFixture();
  h.services.start();
  await h.services.personal.refresh();
  cleanups.push(() => h.services.dispose());
  const draw = async (roomId: string) => {
    const target = document.createElement("div");
    document.body.append(target);
    const component = flushSync(() =>
      mount(RoomSkeleton, {
        target,
        props: { roomId, services: h.services, onhome: () => {} },
      }),
    );
    cleanups.push(() => {
      flushSync(() => {
        void unmount(component);
      });
      target.remove();
    });
    await flush();
    return target;
  };
  const dm = await draw(`dm${"a".repeat(20)}`);
  // A DM's list is AppShell's (the same instance as on the Inbox): its skeleton draws only the conversation.
  expect(dm.querySelector("[data-room-skeleton]")).not.toBe(null);
  expect(dm.querySelector("[data-room-skeleton] [data-dm-nav]")).toBe(null);
  const room = await draw("aaaaaa");
  expect(room.querySelector("[data-room-skeleton]")).not.toBe(null);
  expect(room.querySelector("[data-dm-nav]")).toBe(null);
});

test("a room still loading draws the saved Doc or Team pane when open", async () => {
  const { default: RoomSkeleton } =
    await import("../web/features/room-shell/RoomSkeleton.svelte");
  const roomTitle = "Operações";
  const book = room("aaaaaa", { title: roomTitle });
  const h = shellFixture({ me: async () => me({ books: [book] }) });
  h.services.start();
  await h.services.personal.refresh();
  cleanups.push(() => h.services.dispose());
  const draw = async (roomId = "aaaaaa", thread = "main") => {
    const target = document.createElement("div");
    document.body.append(target);
    const component = flushSync(() =>
      mount(RoomSkeleton, {
        target,
        props: { roomId, thread, services: h.services, onhome: () => {} },
      }),
    );
    cleanups.push(() => {
      flushSync(() => {
        void unmount(component);
      });
      target.remove();
    });
    await flush();
    return target;
  };
  cleanups.push(() => {
    localStorage.removeItem("vb.docClosed");
    localStorage.removeItem("vb.restingPane");
  });
  localStorage.setItem("vb.restingPane", "doc");
  localStorage.setItem("vb.docClosed", "1");
  const closed = await draw();
  const closedHeader = closed.querySelector("[data-room-skeleton-header]")!;
  expect(closed.querySelector("[data-room-skeleton-document]")).toBeNull();
  expect(
    closedHeader.querySelector('use[href$="#layout-right"]'),
  ).not.toBeNull();
  expect(closedHeader.querySelector('use[href$="#search-md"]')).toBeNull();
  expect(closedHeader.querySelector('use[href$="#phone"]')).not.toBeNull();
  localStorage.setItem("vb.docClosed", "0");
  const loading = await draw();
  const pane = loading.querySelector("[data-room-skeleton-document]")!;
  const openHeader = loading.querySelector("[data-room-skeleton-header]")!;
  expect(openHeader.querySelector('use[href$="#layout-right"]')).toBeNull();
  expect(pane.querySelector('use[href$="#layout-right"]')).not.toBeNull();
  expect(pane.querySelector('use[href$="#plus"]')).not.toBeNull();
  expect(pane.querySelector('use[href$="#expand-01"]')).not.toBeNull();
  expect(pane.querySelector('use[href$="#file-02"]')).not.toBeNull();
  localStorage.setItem("vb.restingPane", "people");
  const team = (await draw()).querySelector("[data-room-skeleton-document]")!;
  expect(team.querySelector('use[href$="#users-01"]')).not.toBeNull();
  expect(team.querySelector('use[href$="#expand-01"]')).toBeNull();
  expect(team.querySelector('use[href$="#layout-right"]')).not.toBeNull();
  const inboxLoading = await draw(`si${"a".repeat(20)}`);
  const inbox = inboxLoading.querySelector("[data-room-skeleton-document]")!;
  expect(inboxLoading.querySelector("aside")).toBeNull();
  expect(
    inboxLoading.querySelector(
      '[data-room-skeleton-header] use[href$="#layout-right"]',
    ),
  ).toBeNull();
  expect(inbox.querySelector('use[href$="#file-02"]')).not.toBeNull();
  expect(inbox.querySelector('use[href$="#expand-01"]')).not.toBeNull();
  expect(
    (await draw(`dm${"a".repeat(20)}`)).querySelector(
      "[data-room-skeleton-document]",
    ),
  ).toBeNull();
  // The sidebar's icons and the room's actions land in different bars.
  expect(loading.textContent).not.toContain(h.services.t("Sala principal"));
  expect(loading.querySelector('aside use[href$="#search-md"]')).not.toBeNull();
  expect(loading.querySelector('aside use[href$="#pin-02"]')).not.toBeNull();
  for (const icon of ["star-01", "link-01", "zap"]) {
    expect(
      loading.querySelector(`header use[href$="#${icon}"]`),
    ).not.toBeNull();
    expect(loading.querySelector(`aside use[href$="#${icon}"]`)).toBeNull();
  }

  const pendingThread = await draw("aaaaaa", "e");
  const phoneTitle = pendingThread.querySelector("main header")!;
  const crumbIcon = phoneTitle.querySelector('use[href$="#chevron-right"]')!;
  const roomName = crumbIcon.parentElement?.previousElementSibling;
  expect(roomName?.textContent).toBe(roomTitle);
  expect(roomName?.parentElement?.parentElement?.childElementCount).toBe(1);
});

test("a DM still loading is named after the other person, never the main-thread label", async () => {
  const { default: RoomSkeleton } =
    await import("../web/features/room-shell/RoomSkeleton.svelte");
  const pair = `dm${"b".repeat(20)}`;
  const h = shellFixture({
    me: async () =>
      me({
        books: [
          room(pair, {
            title: "Me · Ana",
            members: "me@test.com,ana@test.com",
            dm: 1,
            peer_name: "Ana Lima",
            peer_avatar: 7,
          }),
        ],
      }),
  });
  h.services.start();
  await h.services.personal.refresh();
  cleanups.push(() => h.services.dispose());
  const target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(RoomSkeleton, {
      target,
      props: { roomId: pair, services: h.services, onhome: () => {} },
    }),
  );
  cleanups.push(() => {
    flushSync(() => {
      void unmount(component);
    });
    target.remove();
  });
  await flush();
  const text = target.textContent ?? "";
  expect(text).toContain("Ana Lima");
  expect(text).not.toContain("Me · Ana");
  expect(text).not.toContain(h.services.t("Sala principal"));
  // The peer's picture, from the DM row itself (no shared room, no connection).
  expect(target.innerHTML).toContain("/api/avatar/ana%40test.com?v=7");
});

test("the same person draws the same face whatever case their email is written in", async () => {
  const { default: Avatar } =
    await import("../web/lib/components/Avatar.svelte");
  const draw = async (email: string) => {
    const target = document.createElement("div");
    document.body.append(target);
    const component = flushSync(() =>
      mount(Avatar, {
        target,
        props: { subject: { kind: "person", email }, size: "xs" },
      }),
    );
    cleanups.push(() => {
      flushSync(() => {
        void unmount(component);
      });
      target.remove();
    });
    await flush();
    return target.querySelector("svg")?.outerHTML;
  };
  const face = await draw("ana@test.com");
  expect(face).toBeTruthy();
  expect(await draw(" Ana@Test.COM ")).toBe(face);
});

test("DM list: each person's online dot follows the person socket's presence, and You is always online", async () => {
  const { default: DmNav } =
    await import("../web/features/app-navigation/DmNav.svelte");
  const bia = `dm${"b".repeat(20)}`,
    caio = `dm${"c".repeat(20)}`;
  const dm = (id: string, email: string) =>
    room(id, { dm: 1, title: null, members: `me@test.com,${email}` });
  const h = shellFixture({
    me: async () =>
      me({
        books: [dm(bia, "bia@test.com"), dm(caio, "caio@test.com")],
        people: [
          { email: "bia@test.com", name: "Bia", avatar: null, rooms: [] },
          { email: "caio@test.com", name: "Caio", avatar: null, rooms: [] },
        ],
      }),
  });
  h.services.start();
  await h.services.personal.refresh();
  const target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(DmNav, {
      target,
      props: { controller: h.services.navigation, lang: "en" },
    }),
  );
  cleanups.push(() => {
    flushSync(() => {
      void unmount(component);
    });
    target.remove();
    h.services.dispose();
  });
  await flush();
  // One line height wherever it is drawn: the home's aside inherits leading-6, a DM's sidebar leading-5.
  const nav = target
    .querySelector("[data-dm-nav]")!
    .getAttribute("class")!
    .split(/\s+/);
  expect(nav).toContain("text-sm");
  expect(nav).toContain("leading-5");
  const row = (id: string) =>
    target.querySelector<HTMLElement>(`li[data-dm="${id}"]`)!;
  const dot = (id: string) =>
    row(id).querySelector<HTMLElement>("[data-status-dot]")!;
  expect(row(bia).dataset.presence).toBe("offline");
  expect(dot(bia).dataset.statusDot).toBe("offline");
  expect(dot(bia).getAttribute("aria-label")).toBe("Bia · Offline");
  const self = row("dm000000000000000000aa");
  expect(self.dataset.presence).toBe("online");
  expect(
    self.querySelector("[data-status-dot]")!.getAttribute("aria-label"),
  ).toBe("You · Online");

  h.services.personal.presence({
    people: [
      { email: "bia@test.com", online: true },
      { email: "caio@test.com", online: true },
    ],
    all: true,
  });
  await flush();
  expect(row(bia).dataset.presence).toBe("online");
  expect(dot(bia).getAttribute("aria-label")).toBe("Bia · Online");
  expect(row(caio).dataset.presence).toBe("online");

  // A change patches one person; a new full list replaces everything.
  h.services.personal.presence({
    people: [{ email: "bia@test.com", online: false }],
    all: false,
  });
  await flush();
  expect(row(bia).dataset.presence).toBe("offline");
  expect(row(caio).dataset.presence).toBe("online");
  h.services.personal.presence({ people: [], all: true });
  await flush();
  expect(row(caio).dataset.presence).toBe("offline");
});

test("Favoritos is on top of the DM list only with the Inbox open, not in a room or a DM (Pedro, #831)", async () => {
  const { default: DmNav } =
    await import("../web/features/app-navigation/DmNav.svelte");
  const h = shellFixture({
    me: async () =>
      me({ books: [room("aaaaaa", { favorite_at: 10 }), room("bbbbbb")] }),
  });
  h.services.start();
  await h.services.personal.refresh();
  const target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(DmNav, {
      target,
      props: { controller: h.services.navigation, lang: "en" },
    }),
  );
  cleanups.push(() => {
    flushSync(() => {
      void unmount(component);
    });
    target.remove();
    h.services.dispose();
  });
  await flush();
  const favorites = () =>
    [...target.querySelectorAll("[data-favorite-room]")].map((row) =>
      row.getAttribute("data-favorite-room"),
    );
  expect(favorites()).toEqual(["aaaaaa"]);
  const open = async (roomId: string | null) => {
    h.services.navigation.state.update((s) => ({ ...s, roomId }));
    await flush();
  };
  await open("bbbbbb");
  expect(target.querySelector("[data-favorite-rooms]")).toBeNull();
  await open("aaaaaa");
  expect(target.querySelector("[data-favorite-rooms]")).toBeNull();
  await open("dm000000000000000000aa");
  expect(target.querySelector("[data-favorite-rooms]")).toBeNull();
  await open(null);
  expect(favorites()).toEqual(["aaaaaa"]);
});

test('the phone home is one list: no "Waiting for you" section over "Chats", a wait is its room\'s badge (Gimenes, after Inbox v3)', async () => {
  const { default: ChatList } =
    await import("../web/features/home/ChatList.svelte");
  const wait = (
    ref: string,
    ts: number,
  ): ReturnType<typeof me>["waits"][number] => ({
    book_id: "aaaaaa",
    room: "Room aaaaaa",
    ref,
    thread: "e",
    topic: "Epic",
    author: "other@test.com",
    author_name: "Other",
    text: `wait ${ref}`,
    ts,
  });
  const target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(ChatList, {
      target,
      props: {
        me: me({
          books: [room("aaaaaa"), room("bbbbbb")],
          waits: ["m1", "m2", "m3", "m4", "m5"].map((ref, i) =>
            wait(ref, i + 1),
          ),
        }),
        seen: {},
        now: 10,
        lang: "en",
        ago: () => "1m",
        onnavigate: () => {},
      },
    }),
  );
  cleanups.push(() => {
    flushSync(() => {
      void unmount(component);
    });
    target.remove();
  });
  await flush();
  expect(target.querySelector("[data-home-waiting]")).toBeNull();
  expect(target.querySelector("h1, h2, h3, h4, h5, h6")).toBeNull();
  expect(target.textContent).not.toContain("waiting for you");
  // One row per room, the waits on the room's own row (its badge), none above the list.
  const rows = [...target.querySelectorAll("[data-home-chats] li")];
  expect(
    rows.map((row) =>
      row.querySelector("[data-home-chat]")?.getAttribute("data-home-chat"),
    ),
  ).toEqual(["aaaaaa", "bbbbbb"]);
  expect(
    rows[0]!.querySelector("[data-inbox-title-line]")?.textContent,
  ).toContain("Room aaaaaa");
});

test("the phone's Todas rows are the Inbox's rows: InboxRow, the 40px avatar, the same type (Gimenes: same sizes as Pra você)", async () => {
  const { default: ChatList } =
    await import("../web/features/home/ChatList.svelte");
  const wait = (
    ref: string,
    ts: number,
  ): ReturnType<typeof me>["waits"][number] => ({
    book_id: "aaaaaa",
    room: "Room aaaaaa",
    ref,
    thread: "e",
    topic: "Epic",
    author: "other@test.com",
    author_name: "Other",
    text: `wait ${ref}`,
    ts,
  });
  const target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(ChatList, {
      target,
      props: {
        me: me({
          books: [room("aaaaaa"), room("bbbbbb")],
          waits: [wait("m1", 1)],
        }),
        seen: {},
        now: 10,
        lang: "en",
        ago: () => "1m",
        onnavigate: () => {},
      },
    }),
  );
  cleanups.push(() => {
    flushSync(() => {
      void unmount(component);
    });
    target.remove();
  });
  await flush();
  const rows = [...target.querySelectorAll("[data-home-chats] li")];
  expect(rows.length).toBeGreaterThan(1);
  for (const row of rows) {
    // The Inbox's row (InboxRow): its title line and preview line, no 56px chat avatar.
    expect(row.querySelector("[data-inbox-title-line]")).not.toBeNull();
    expect(row.querySelector("[data-inbox-preview-line]")).not.toBeNull();
    expect(row.querySelector('[data-room-avatar="chat"]')).toBeNull();
    const avatar = row.querySelector("[data-room-avatar], [data-group-avatar]");
    if (avatar?.hasAttribute("data-room-avatar"))
      expect(avatar.getAttribute("data-room-avatar")).toBe("base");
  }
});

test("a phone's list of conversations puts a new version first, as the desktop sidebar's green row (Gimenes #4613, #4630)", async () => {
  environment.happyDOM.setViewport({ width: 400, height: 800 });
  cleanups.push(() =>
    environment.happyDOM.setViewport({ width: 1024, height: 768 }),
  );
  const { personal, rooms, pwa, profile, creator } = await setup({
    me: async () => me({ books: [room("aaaaaa")] }),
  });
  const target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(Home, {
      target,
      props: {
        pwa,
        personal,
        rooms,
        profile,
        creator,
        lang: "en",
        ago: () => "now",
        onnavigate: () => {},
        onhome: () => {},
        onarchived: () => {},
        onnew: () => {},
        onsettings: () => {},
        onroommenu: () => {},
        onsearch: () => {},
      },
    }),
  );
  cleanups.push(() =>
    flushSync(() => {
      void unmount(component);
    }),
  );
  await flush();
  const list = () => target.querySelector('[data-home-layout="chats"]');
  const center = () => list()?.querySelector('[data-user-center="phone"]');
  const update = () => center()?.querySelector('[data-view="update"]');
  const badge = () => list()?.querySelector("[data-home-bar] [data-count]");
  expect(list()).not.toBeNull();
  // Nothing open: no box and no number on your face.
  expect(center()).toBeNull();
  expect(badge()).toBeNull();
  personal.updateAvailable(true);
  await flush();
  expect(update()?.textContent).toContain("New version");
  expect(badge()?.textContent).toBe("1");
  expect(
    list()!
      .querySelector("[data-home-bar] [data-account-row]")!
      .getAttribute("aria-label"),
  ).toContain("1 notice for you");
  // The phone's user center: under the search field.
  const search = list()!.querySelector("[data-home-search]")!;
  expect(
    search.compareDocumentPosition(center()!) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  personal.updateAvailable(false);
  await flush();
  expect(center()).toBeNull();
  expect(badge()).toBeNull();
});

// Gimenes #7427: a row of the user center comes and goes with the motion of a new agent, CSS only.
test("a user center row opens from 0 when it comes and stays drawn while it closes, then leaves", async () => {
  const show = writable(false);
  const target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(NoticeHarness, { target, props: { show } }),
  );
  cleanups.push(() =>
    flushSync(() => {
      void unmount(component);
    }),
  );
  const notice = () => target.querySelector<HTMLElement>("[data-notice]");
  expect(notice()).toBeNull();
  show.set(true);
  flushSync();
  expect(notice()?.dataset.notice).toBe("open");
  expect(notice()?.className).toContain("starting:grid-rows-[0fr]");
  expect(notice()?.className).toContain("grid-rows-[1fr]");
  expect(notice()?.querySelector("[data-notice-row]")).not.toBeNull();
  show.set(false);
  flushSync();
  // Still there, closing: height to 0, fading, back to 96%.
  expect(notice()?.dataset.notice).toBe("closed");
  expect(notice()?.className).toContain("grid-rows-[0fr]");
  expect(notice()?.className).toContain("opacity-0");
  await new Promise((done) => setTimeout(done, 450));
  flushSync();
  expect(notice()).toBeNull();
});

test("a phone's invites and message requests are rows of its user center, once, with their count on your face (Gimenes, step 4)", async () => {
  environment.happyDOM.setViewport({ width: 400, height: 800 });
  cleanups.push(() =>
    environment.happyDOM.setViewport({ width: 1024, height: 768 }),
  );
  const { personal, rooms, pwa, profile, creator } = await setup({
    me: async () =>
      me({
        books: [room("aaaaaa")],
        invites: [
          {
            book_id: "bbbbbb",
            title: "Trip",
            icon: null,
            inviter: "ana@test.com",
            inviter_name: "Ana",
            inviter_avatar: null,
            people: 3,
            created_at: 1,
          },
        ],
        requests: [
          { email: "bia@test.com", name: "Bia", avatar: null, msg: "hi" },
        ],
      }),
  });
  const target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(Home, {
      target,
      props: {
        pwa,
        personal,
        rooms,
        profile,
        creator,
        lang: "en",
        ago: () => "now",
        onnavigate: () => {},
        onhome: () => {},
        onarchived: () => {},
        onnew: () => {},
        onsettings: () => {},
        onroommenu: () => {},
        onsearch: () => {},
      },
    }),
  );
  cleanups.push(() =>
    flushSync(() => {
      void unmount(component);
    }),
  );
  await flush();
  const list = target.querySelector('[data-home-layout="chats"]')!;
  const center = list.querySelector('[data-user-center="phone"]')!;
  expect(center.querySelector('[data-request="room:bbbbbb"]')).not.toBeNull();
  expect(
    center.querySelector('[data-request="dm:bia@test.com"]'),
  ).not.toBeNull();
  // Not a second time over the list.
  expect(list.querySelectorAll("[data-request]").length).toBe(2);
  expect(list.querySelector("[data-home-bar] [data-count]")?.textContent).toBe(
    "2",
  );
});

test("the call's panel in another room goes back to the call's room with the stage open (Jonas, 2026-11-25)", async () => {
  // I am in room cccccc's call (the microphone never answers here: the call stays "joining").
  const media = Reflect.get(window.navigator, "mediaDevices");
  Object.defineProperty(window.navigator, "mediaDevices", {
    value: { getUserMedia: () => new Promise(() => {}) },
    configurable: true,
  });
  const hub = createCallHub({
    api: {
      join: async () => "s-me",
      leave: async () => {},
    } as unknown as CallApi,
    connect: () => ({ start() {}, dispose() {}, send: () => true }),
  });
  setCallHub(hub);
  cleanups.push(() => {
    setCallHub(null);
    Object.defineProperty(window.navigator, "mediaDevices", {
      value: media,
      configurable: true,
    });
  });
  hub.session("cccccc", { title: () => "Sala da call" }).join();
  // In another room: its sidebar has the call's panel, and no stage.
  const h = await actualRoomShell();
  h.publish(h.canonical);
  await flush();
  expect(h.target.querySelector("[data-call-stage]")).toBe(null);
  const panel = h.target.querySelector<HTMLElement>("[data-call-panel-open]");
  expect(panel?.textContent).toContain("Sala da call");
  panel!.click();
  await flush();
  expect(h.href()).toContain("/b/cccccc");
  // The call's room comes up: the stage is open on it, not the chat.
  const callRoom: Room = {
    ...h.canonical,
    id: "cccccc",
    book: { title: "Sala da call", owner: "me@test.com" },
    call: [{ email: "me@test.com", session: "s-me", tracks: [] }],
    callThread: CALL_THREAD,
  };
  h.publish(callRoom);
  await flush();
  await flush();
  expect(h.target.querySelector("[data-call-stage]") !== null).toBe(true);
});

// Folders on the rail (like Discord's): per person, from /api/me's `folders` and each room's `rail_folder`.
const wait = (book_id: string, ref: string) => ({
  book_id,
  room: "Room " + book_id,
  ref,
  thread: "main",
  topic: null,
  author: "ana@test.com",
  author_name: "Ana",
  text: "?",
  ts: 1,
});
async function folderRail(overrides: Parameters<typeof shellFixture>[0] = {}) {
  const nav = await pendingNavigation(overrides);
  nav.h.canonical(
    me({
      books: [
        room("aaaaaa", { position: 0 }),
        room("bbbbbb", {
          position: 2,
          rail_folder: "ffolder01",
          last_human_id: 5,
        }),
        room("cccccc", { position: 3, rail_folder: "ffolder01" }),
        room("dddddd", { position: 4, rail_folder: "ffolder01" }),
        room("eeeeee", { position: 5 }),
      ],
      folders: [
        { id: "ffolder01", name: "Clientes", tint: "purple", position: 1 },
      ],
      waits: [
        wait("bbbbbb", "umain"),
        wait("cccccc", "umain"),
        wait("cccccc", "m3"),
        wait("aaaaaa", "umain"),
      ],
    }),
  );
  await nav.h.services.personal.refresh();
  await flush();
  const folder = () =>
    document.querySelector<HTMLElement>('[data-rail-folder="ffolder01"]')!;
  const tile = () =>
    folder().querySelector<HTMLButtonElement>("[data-rail-folder-tile]")!;
  return { ...nav, folder, tile };
}

test("a closed folder on the rail: one tile with its rooms' mini icons, the sum of their red numbers and the news dot", async () => {
  const { folder, tile } = await folderRail();
  // The rail: a room, the folder (in its place), a room. The folder's rooms are not root tiles.
  expect(
    [...document.querySelectorAll<HTMLElement>("[data-rail-item]")].map(
      (item) => item.dataset.railItem,
    ),
  ).toEqual(["aaaaaa", "ffolder01", "eeeeee"]);
  expect(folder().hasAttribute("data-open")).toBe(false);
  expect(tile().getAttribute("aria-expanded")).toBe("false");
  // 2×2 grid of the rooms' icons (three rooms: three marks).
  expect(
    folder().querySelectorAll("[data-rail-folder-icons] [data-room-mark]"),
  ).toHaveLength(3);
  // The red number: what is unread for you in its rooms (1 + 1: a mention is not in it, shared/needsYou.ts), not the
  // room outside it.
  expect(tile().querySelector<HTMLElement>("[data-count]")?.dataset.count).toBe(
    "2",
  );
  // A person wrote in one of them: the strong edge dot.
  expect(
    tile().querySelector<HTMLElement>("[data-rail-pill]")?.dataset.railPill,
  ).toBe("human");
  expect(tile().getAttribute("aria-label")).toContain("Clientes · 3 rooms");
  // Closed: its rooms are out of reach (inert) until it opens.
  expect(
    folder().querySelector("[data-rail-folder-rooms]")!.hasAttribute("inert"),
  ).toBe(true);
});

test("a click opens the folder (header tile in its color, its rooms on one block) and closes it; the choice is kept per person", async () => {
  const { folder, tile, controller } = await folderRail();
  tile().click();
  await flush();
  expect(folder().hasAttribute("data-open")).toBe(true);
  expect(tile().getAttribute("aria-expanded")).toBe("true");
  expect(folder().className).toContain("bg-sidebar-accent");
  expect(tile().querySelector("[data-rail-folder-icons]")).toBeNull();
  expect(tile().querySelector("svg")?.getAttribute("class")).toContain(
    "text-room-tint-purple",
  );
  // Open, the rooms show their own numbers: the header has none.
  expect(tile().querySelector("[data-count]")).toBeNull();
  const rooms = folder().querySelector("[data-rail-folder-rooms]")!;
  expect(rooms.hasAttribute("inert")).toBe(false);
  expect(
    [...rooms.querySelectorAll<HTMLElement>("[data-rail-member]")].map(
      (item) => item.dataset.railMember,
    ),
  ).toEqual(["bbbbbb", "cccccc", "dddddd"]);
  expect(rooms.className).toContain("duration-200");
  expect(rooms.className).toContain("motion-reduce:transition-none");
  expect(JSON.parse(localStorage.getItem("vb_rail_open:me@test.com")!)).toEqual(
    ["ffolder01"],
  );
  tile().click();
  await flush();
  expect(folder().hasAttribute("data-open")).toBe(false);
  expect(get(controller.openFolders).size).toBe(0);
  expect(localStorage.getItem("vb_rail_open:me@test.com")).toBe("[]");
});

test("a right-click on a folder opens its menu: mark as read, settings, move, close all", async () => {
  const reads: string[] = [];
  const { folder, controller } = await folderRail({
    read: async (id) => {
      reads.push(id);
      return { ok: true };
    },
  });
  controller.toggleFolder("ffolder01");
  folder()
    .querySelector("[data-rail-folder-head]")!
    .dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        clientX: 20,
        clientY: 40,
      }),
    );
  expect(get(controller.state).folderMenu).toEqual({
    id: "ffolder01",
    x: 20,
    y: 40,
  });
  await flush();
  await waitForView(document, '[data-folder-menu="ffolder01"]');
  const menu = document.querySelector('[data-folder-menu="ffolder01"]')!;
  expect(
    [...menu.querySelectorAll('[role="menuitem"]')].map((item) =>
      item.textContent?.trim(),
    ),
  ).toEqual([
    "Mark folder as read",
    "Folder settings…",
    "Move",
    "Close all folders",
  ]);
  const item = (label: string) =>
    [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (item) => item.textContent?.trim() === label,
    )!;
  item("Mark folder as read").click();
  await flush();
  expect(reads.sort()).toEqual(["bbbbbb", "cccccc", "dddddd"]);
  controller.openFolderMenu("ffolder01", folder());
  await flush();
  await waitForView(document, '[data-folder-menu="ffolder01"]');
  [
    ...document
      .querySelector('[data-folder-menu="ffolder01"]')!
      .querySelectorAll<HTMLElement>('[role="menuitem"]'),
  ]
    .find((item) => item.textContent?.trim() === "Close all folders")!
    .click();
  await flush();
  expect(get(controller.openFolders).size).toBe(0);
});

test("Folder settings saves the name and color of your folder only", async () => {
  const saved: unknown[] = [];
  const { controller } = await folderRail({
    railFolder: async (id, patch) => {
      saved.push([id, patch]);
      return { ok: true };
    },
  });
  controller.askFolderSettings("ffolder01");
  await flush();
  await waitForView(document, '[data-folder-settings="ffolder01"]');
  const form = document.querySelector<HTMLFormElement>(
    '[data-folder-settings="ffolder01"]',
  )!;
  const input = form.querySelector<HTMLInputElement>("#folder-name")!;
  expect(input.value).toBe("Clientes");
  input.value = "  Time   de produto ";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  form.querySelector<HTMLButtonElement>('[data-tint="green"]')!.click();
  await flush();
  form.requestSubmit();
  await flush();
  expect(saved).toEqual([
    ["ffolder01", { name: "Time de produto", tint: "green" }],
  ]);
});

test("a call on in a room: the green speaker inside the tile's top right, the red number inside the bottom right (always, on the rail), and the tooltip says who", async () => {
  const nav = await pendingNavigation();
  nav.h.canonical(
    me({
      books: [
        room("aaaaaa", {
          position: 0,
          in_call: JSON.stringify(["Ana", "Me"]),
          last_human_id: 3,
        }),
        room("bbbbbb", { position: 1 }),
      ],
      // Thread waits: the cube (the Inbox) counts threads; a room's main is on its tile only.
      waits: [
        { ...wait("aaaaaa", "ue1"), thread: "e1" },
        { ...wait("bbbbbb", "ue2"), thread: "e2" },
      ],
    }),
  );
  await nav.h.services.personal.refresh();
  await flush();
  const tile = (id: string) =>
    document.querySelector<HTMLElement>(`[data-room-id="${id}"]`)!;
  const badge = tile("aaaaaa").querySelector<HTMLElement>(
    '[data-room-badge="call"]',
  )!;
  expect(badge).not.toBeNull();
  expect(badge.getAttribute("aria-label")).toBe("Call: Ana, Me");
  expect(badge.className).toContain("bg-success");
  // As on Discord's rail: the speaker inside the top right corner, the red number inside the bottom right.
  expect(badge.dataset.corner).toBe("top");
  expect(badge.className).toContain("-top-0.5");
  expect(badge.className).toContain("-right-0.5");
  expect(badge.className).not.toContain("bottom");
  expect(badge.className).toContain("ring-sidebar");
  expect(badge.querySelector("use")?.getAttribute("href")).toContain(
    "volume-max",
  );
  // The red number sits under it, the news stays on the left edge: three signals, three places.
  expect(
    tile("aaaaaa").querySelector<HTMLElement>("[data-state-badge]")?.dataset
      .count,
  ).toBe("1");
  const count =
    tile("aaaaaa").querySelector<HTMLElement>("[data-state-badge]")!;
  expect(count.className).toContain("-bottom-0.5");
  expect(count.className).not.toContain("top");
  // No call: every red number on the rail is at the bottom right too, the smaller rail size.
  expect(
    tile("bbbbbb").querySelector<HTMLElement>("[data-state-badge]")!.className,
  ).toContain("-bottom-0.5");
  expect(
    tile("bbbbbb").querySelector<HTMLElement>("[data-state-badge]")!.className,
  ).toContain("h-4");
  // The cube's total (Home) follows the same rule: bottom right, rail size.
  const cube = [
    ...document.querySelectorAll<HTMLElement>(
      "[data-app-navigation] [data-state-badge]",
    ),
  ].find((count) => count.className.includes("pointer-events-none"))!;
  expect(cube.dataset.count).toBe("2");
  expect(cube.className).toContain("-bottom-0.5");
  expect(cube.className).toContain("-right-0.5");
  // The room's label (and tooltip) starts with who is in the call; a click still just opens the room.
  expect(tile("aaaaaa").querySelector("a")!.getAttribute("aria-label")).toBe(
    "Room aaaaaa · Call: Ana, Me · 1 waiting for you · new messages from people",
  );
  // No call: no speaker.
  expect(tile("bbbbbb").querySelector('[data-room-badge="call"]')).toBeNull();
});

test("a closed folder shows the green speaker when a call is on in any of its rooms, and none without one", async () => {
  const nav = await pendingNavigation();
  const draw = async (inCall: string | null) => {
    nav.h.canonical(
      me({
        books: [
          room("aaaaaa", { position: 0 }),
          room("bbbbbb", { position: 1, rail_folder: "ffolder01" }),
          room("cccccc", {
            position: 2,
            rail_folder: "ffolder01",
            in_call: inCall,
          }),
        ],
        folders: [
          { id: "ffolder01", name: "Clientes", tint: null, position: 1 },
        ],
        waits: [wait("bbbbbb", "umain")],
      }),
    );
    await nav.h.services.personal.refresh();
    await flush();
    return document.querySelector<HTMLButtonElement>(
      '[data-rail-folder="ffolder01"] [data-rail-folder-tile]',
    )!;
  };
  const tile = await draw(JSON.stringify(["Bia"]));
  const badge = tile.querySelector<HTMLElement>('[data-room-badge="call"]')!;
  expect(badge).not.toBeNull();
  expect(badge.getAttribute("aria-label")).toBe("Call: Bia");
  expect(badge.dataset.corner).toBe("top");
  expect(
    tile.querySelector<HTMLElement>("[data-state-badge]")!.className,
  ).toContain("-bottom-0.5");
  expect(tile.getAttribute("aria-label")).toBe(
    "Clientes · 2 rooms · Call: Bia · 1 waiting for you",
  );
  // Open, the room itself carries it (the header has none).
  tile.click();
  await flush();
  expect(tile.querySelector('[data-room-badge="call"]')).toBeNull();
  expect(
    document.querySelector('[data-room-id="cccccc"] [data-room-badge="call"]'),
  ).not.toBeNull();
  tile.click();
  await flush();
  const quiet = await draw(null);
  expect(quiet.querySelector('[data-room-badge="call"]')).toBeNull();
  expect(
    quiet.querySelector<HTMLElement>("[data-state-badge]")!.className,
  ).toContain("-bottom-0.5");
  expect(document.querySelector('[data-room-badge="call"]')).toBeNull();
});

test("a phone's chat row in a call: the green speaker on its avatar and who is in it as its line; a row without one has neither", async () => {
  environment.happyDOM.setViewport({ width: 400, height: 800 });
  cleanups.push(() =>
    environment.happyDOM.setViewport({ width: 1024, height: 768 }),
  );
  const { personal, rooms, pwa, profile, creator } = await setup({
    me: async () =>
      me({
        books: [
          room("aaaaaa", { in_call: JSON.stringify(["Ana"]) }),
          room("bbbbbb"),
        ],
      }),
  });
  const target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(Home, {
      target,
      props: {
        pwa,
        personal,
        rooms,
        profile,
        creator,
        lang: "pt",
        ago: () => "agora",
        onnavigate: () => {},
        onhome: () => {},
        onarchived: () => {},
        onnew: () => {},
        onsettings: () => {},
        onroommenu: () => {},
        onsearch: () => {},
      },
    }),
  );
  cleanups.push(() =>
    flushSync(() => {
      void unmount(component);
    }),
  );
  await flush();
  const row = (id: string) =>
    target
      .querySelector<HTMLElement>(
        `[data-home-layout="chats"] a[href="/b/${id}"]`,
      )!
      .closest("li")!;
  const badge = row("aaaaaa").querySelector('[data-room-badge="call"]');
  expect(badge?.getAttribute("aria-label")).toBe("Na call: Ana");
  expect(badge?.className).toContain("ring-background");
  // The phone's big avatar: the speaker hangs off the bottom right, far from the red number.
  expect(badge?.getAttribute("data-corner")).toBe("bottom");
  expect(row("aaaaaa").textContent).toContain("Na call: Ana");
  expect(row("bbbbbb").querySelector('[data-room-badge="call"]')).toBeNull();
  expect(row("bbbbbb").textContent).not.toContain("Na call");
});
test("the Inbox's tabs (Pra você | DMs) are the room sidebar's filter pills with no summed unread number; each row keeps its own (Pamela, as the desktop app, chat-desktop#210)", async () => {
  const b = `dm${"b".repeat(20)}`;
  let unread = 18;
  const h = await inboxShell({
    me: async () =>
      me({
        books: [
          room("aaaaaa"),
          room(b, {
            dm: 1,
            updated_at: 5,
            last_human_id: 5,
            read_id: 1,
            members: "me@test.com,b@test.com",
          }),
        ],
        counts: { aaaaaa: { e1: unread } },
      }),
    inboxThreads: async () => ({
      threads: [inboxThread({ thread: "e1", title: "Pagamentos", ts: 3 })],
    }),
  });
  await h.services.personal.refresh();
  await flush();
  await waitForView(h.target, "[data-home-tabs]");
  await waitForView(h.target, "[data-thread-inbox-row]");
  const tabs = () => [
    ...h.target.querySelectorAll<HTMLElement>("[data-home-tab]"),
  ];
  const noCount = () => {
    expect(h.target.querySelector("[data-home-tab-count]")).toBeNull();
    // The label only (English in this test's browser).
    expect(tabs().map((tab) => tab.textContent?.trim())).toEqual([
      "For you",
      "DMs",
    ]);
  };
  // The room sidebar's filter pills (FilterChip, InboxList's chips): separate round pills in a tablist, the chosen
  // one filled, the other muted with a border. No segmented control.
  const pills = () => {
    const list = h.target.querySelector("[data-home-tabs]")!;
    expect(list.getAttribute("role")).toBe("tablist");
    expect(list.querySelector("[data-slot=toggle-group-item]")).toBeNull();
    return tabs().map((tab) => ({
      tab: tab.getAttribute("data-home-tab"),
      role: tab.getAttribute("role"),
      selected: tab.getAttribute("aria-selected"),
      round: tab.classList.contains("rounded-full"),
      bordered: tab.classList.contains("border"),
      filled: tab.classList.contains("bg-foreground"),
    }));
  };
  const pill = (tab: string, on: boolean) => ({
    tab,
    role: "tab",
    selected: String(on),
    round: true,
    bordered: true,
    filled: on,
  });
  expect(pills()).toEqual([pill("all", true), pill("dms", false)]);
  // 18 unread in a thread and an unread DM: no number on Pra você nor on DMs.
  noCount();
  // The thread's row keeps its own red number.
  expect(
    h.target.querySelector(
      '[data-thread-inbox-row="aaaaaa/e1"] [data-state-badge]',
    ),
  ).not.toBeNull();
  // Also on DMs, and with more than 99.
  h.target.querySelector<HTMLButtonElement>("[data-home-tab=dms]")!.click();
  await flush();
  expect(pills()).toEqual([pill("all", false), pill("dms", true)]);
  noCount();
  unread = 150;
  await h.services.personal.refresh();
  await flush();
  noCount();
  h.target.querySelector<HTMLButtonElement>("[data-home-tab=all]")!.click();
  await flush();
  noCount();
  // One list of the threads you follow (Gimenes #12773): no rooms among them, no "Esperam por você" /
  // "Só acompanhando" parts.
  expect(h.target.querySelector("[data-conversa-room]")).toBeNull();
  expect(h.target.querySelector("[data-inbox-section]")).toBeNull();
});

test('the Inbox\'s DMs tab is Pra você\'s pattern: one list with unread first and the same row, "Você" among them, no "Conversas" header (Pamela, as the desktop app, chat-desktop#210)', async () => {
  const own = "dm000000000000000000aa";
  const b = `dm${"b".repeat(20)}`,
    c = `dm${"c".repeat(20)}`;
  const h = await inboxShell({
    me: async () =>
      me({
        books: [
          room("aaaaaa"),
          room(b, { dm: 1, updated_at: 30, members: "me@test.com,b@test.com" }),
          room(own, {
            dm: 1,
            updated_at: 20,
            last_by: "me@test.com",
            last_text: "lembrar do deploy",
            members: "me@test.com",
          }),
          // This unread DM is older than every read DM.
          room(c, {
            dm: 1,
            updated_at: 5,
            last_human_id: 5,
            read_id: 1,
            members: "me@test.com,c@test.com",
          }),
        ],
      }),
    inboxThreads: async () => ({
      threads: [inboxThread({ thread: "e1", title: "Pagamentos", ts: 10 })],
    }),
  });
  await h.services.personal.refresh();
  await flush();
  h.target.querySelector<HTMLButtonElement>("[data-home-tab=dms]")!.click();
  await flush();
  await waitForView(h.target, "[data-home-pane=dms] li[data-dm]");
  const pane = h.target.querySelector("[data-home-pane=dms]")!;
  const rows = [...pane.querySelectorAll<HTMLElement>("li[data-dm]")];
  expect(rows.map((row) => row.dataset.dm)).toEqual([c, b, own]);
  // "Você" is a row of the list, not pinned over it.
  expect(rows[2]!.textContent).toContain(h.services.t("Você"));
  // The same row as Pra você's DMs (ConversationRow, InboxRow's lines).
  for (const row of rows)
    expect(row.querySelector("[data-inbox-title-line]")).not.toBeNull();
  // No "Conversas" header.
  expect(pane.textContent).not.toContain("Conversations");
  expect(pane.textContent).not.toContain("Conversas");
});

test("Conversas shows a thread's unsent draft as the room's list does, and not on the thread open beside it (Gimenes #12809)", async () => {
  const h = await inboxShell({
    inboxThreads: async () => ({
      threads: [
        inboxThread({ thread: "e1", title: "Pagamentos", ts: 3 }),
        inboxThread({ thread: "e2", title: "Deploy", ts: 2 }),
      ],
    }),
  });
  const draft = (key: string) =>
    h.target.querySelector(
      `[data-thread-inbox-row="${key}"] [data-inbox-draft]`,
    );
  expect(draft("aaaaaa/e1")).toBeNull();
  h.resources.composer
    .entry({ account: "me@test.com", roomId: "aaaaaa", thread: "e1" })
    .edit("meio pensamento");
  await flush();
  expect(draft("aaaaaa/e1")?.textContent).toContain("meio pensamento");
  expect(draft("aaaaaa/e1")?.textContent).toContain(h.services.t("Rascunho"));
  expect(draft("aaaaaa/e2")).toBeNull();
  // Open beside the list, its composer is in view: the row shows no draft.
  await h.open(
    "aaaaaa/e1",
    inboxRoom([
      { id: "e1", title: "Pagamentos" },
      { id: "e2", title: "Deploy" },
    ]),
  );
  expect(draft("aaaaaa/e1")).toBeNull();
});

test("the Inbox's sidebar is Todas | DMs: Todas mixes the followed threads and the DMs, unread first then by time, a DM opens in the home's frame (Gimenes #12814, #12842)", async () => {
  const dm = (letter: string, updated_at: number, last_human_id: number) =>
    room(`dm${letter.repeat(20)}`, {
      dm: 1,
      updated_at,
      last_human_id,
      read_id: 1,
      members: `me@test.com,${letter}@test.com`,
    });
  const h = await inboxShell({
    me: async () =>
      me({
        books: [room("aaaaaa"), dm("b", 25, 5), dm("c", 5, 1)],
        counts: { aaaaaa: { e1: 2 } },
      }),
    inboxThreads: async () => ({
      threads: [
        inboxThread({ thread: "e1", title: "Pagamentos", ts: 30 }),
        inboxThread({ thread: "e2", title: "Deploy", ts: 10 }),
      ],
    }),
  });
  await h.services.personal.refresh();
  await flush();
  const tabs = [...h.target.querySelectorAll("[data-home-tab]")].map((tab) =>
    tab.getAttribute("data-home-tab"),
  );
  expect(tabs).toEqual(["all", "dms"]);
  // The + for a new DM is on Todas too (Gimenes #12887).
  expect(
    h.target.querySelector("[data-home-tabs-action] [data-new-message]"),
  ).not.toBeNull();
  const order = () =>
    [
      ...h.target.querySelectorAll(
        "[data-home-pane][data-active] :is([data-thread-inbox-row], [data-inbox-conversation])",
      ),
    ].map(
      (row) =>
        row.getAttribute("data-thread-inbox-row") ??
        row.getAttribute("data-inbox-conversation"),
    );
  await waitForView(h.target, "[data-inbox-conversation]");
  // Todas: threads and DMs, newest first.
  expect(order()).toEqual([
    "aaaaaa/e1",
    `dm${"b".repeat(20)}`,
    "aaaaaa/e2",
    `dm${"c".repeat(20)}`,
  ]);
  // No unread number on Todas (Pamela, as the desktop app): the rows have their own.
  expect(
    h.target.querySelector("[data-home-tab=all] [data-home-tab-count]"),
  ).toBeNull();
  // A DM's row opens the DM in the home's frame, beside the list: the sidebar stays on Todas.
  h.target
    .querySelector<HTMLElement>(
      `[data-inbox-conversation="dm${"b".repeat(20)}"] a`,
    )!
    .click();
  await flush();
  expect(new URL(h.href()).pathname).toBe(`/b/dm${"b".repeat(20)}`);
  expect(
    h.target
      .querySelector("[data-home-sidebar]")
      ?.getAttribute("data-home-sidebar"),
  ).toBe("all");
});

test('Todas lists your own DM ("Você") among the threads and DMs by time, with the DM list\'s row and number (Gimenes)', async () => {
  const own = "dm000000000000000000aa";
  const b = `dm${"b".repeat(20)}`;
  const h = await inboxShell({
    me: async () =>
      me({
        books: [
          room("aaaaaa"),
          room(b, {
            dm: 1,
            updated_at: 5,
            members: "me@test.com,b@test.com",
          }),
          room(own, {
            dm: 1,
            updated_at: 20,
            last_human_id: 3,
            read_id: 1,
            last_by: "me@test.com",
            last_text: "lembrar do deploy",
            members: "me@test.com",
          }),
        ],
      }),
    inboxThreads: async () => ({
      threads: [inboxThread({ thread: "e1", title: "Pagamentos", ts: 10 })],
    }),
  });
  await h.services.personal.refresh();
  await flush();
  await waitForView(h.target, `[data-inbox-conversation="${own}"]`);
  const order = [
    ...h.target.querySelectorAll(
      "[data-home-pane][data-active] :is([data-thread-inbox-row], [data-inbox-conversation])",
    ),
  ].map(
    (row) =>
      row.getAttribute("data-thread-inbox-row") ??
      row.getAttribute("data-inbox-conversation"),
  );
  // Unread first (yours has 2 new), then by time.
  expect(order).toEqual([own, "aaaaaa/e1", b]);
  const row = h.target.querySelector(`[data-inbox-conversation="${own}"]`)!;
  expect(row.textContent).toContain(h.services.t("Você"));
  expect(row.textContent).toContain("lembrar do deploy");
  h.target
    .querySelector<HTMLElement>(`[data-inbox-conversation="${own}"] a`)!
    .click();
  await flush();
  expect(new URL(h.href()).pathname).toBe(`/b/${own}`);
});

test("Todas has no unread pill and is always unread first, then by time; no sort toggle; the + for a new DM sits on both tabs; DMs use the same order", async () => {
  const dm = (letter: string, updated_at: number, last_human_id: number) =>
    room(`dm${letter.repeat(20)}`, {
      dm: 1,
      updated_at,
      last_human_id,
      read_id: 1,
      members: `me@test.com,${letter}@test.com`,
    });
  const h = await inboxShell({
    me: async () =>
      me({
        books: [room("aaaaaa"), dm("b", 5, 5), dm("c", 25, 1)],
        counts: { aaaaaa: { e2: 1 } },
      }),
    inboxThreads: async () => ({
      threads: [
        inboxThread({ thread: "e1", title: "Pagamentos", ts: 30 }),
        inboxThread({ thread: "e2", title: "Deploy", ts: 10 }),
      ],
    }),
  });
  await h.services.personal.refresh();
  await flush();
  await waitForView(h.target, "[data-inbox-conversation]");
  const pill = (tab: string) =>
    h.target.querySelector(`[data-home-tab=${tab}] [data-home-tab-count]`)
      ?.textContent;
  // No number on the tabs (Pamela, as the desktop app): the rows have their own.
  expect(pill("all")).toBeUndefined();
  expect(pill("dms")).toBeUndefined();
  const order = () =>
    [
      ...h.target.querySelectorAll(
        "[data-home-pane][data-active] :is([data-thread-inbox-row], [data-inbox-conversation], li[data-dm])",
      ),
    ].map(
      (row) =>
        row.getAttribute("data-thread-inbox-row") ??
        row.getAttribute("data-inbox-conversation") ??
        row.getAttribute("data-dm"),
    );
  const b = `dm${"b".repeat(20)}`,
    c = `dm${"c".repeat(20)}`;
  expect(order()).toEqual(["aaaaaa/e2", b, "aaaaaa/e1", c]);
  // No sort toggle; the + at the row's end on Todas too.
  expect(h.target.querySelector("[data-home-unread-first]")).toBeNull();
  expect(
    h.target.querySelector("[data-home-tabs-action] [data-new-message]"),
  ).not.toBeNull();
  // DMs: the + for a new DM.
  h.target.querySelector<HTMLButtonElement>("[data-home-tab=dms]")!.click();
  await flush();
  expect(
    h.target.querySelector("[data-home-tabs-action] [data-new-message]"),
  ).not.toBeNull();
  // DMs use the same unread group.
  await waitForView(h.target, "[data-home-pane=dms] li[data-dm]");
  const dms = order().filter((key) => key === b || key === c);
  expect(dms).toEqual([b, c]);
});

test("the open conversation follows activity order without losing selection", async () => {
  const dm = (letter: string, updated_at: number) =>
    room(`dm${letter.repeat(20)}`, {
      dm: 1,
      updated_at,
      members: `me@test.com,${letter}@test.com`,
    });
  let c = 5;
  const h = await inboxShell({
    me: async () => me({ books: [room("aaaaaa"), dm("b", 20), dm("c", c)] }),
    inboxThreads: async () => ({
      threads: [inboxThread({ thread: "e1", title: "Pagamentos", ts: 30 })],
    }),
  });
  await h.services.personal.refresh();
  await flush();
  await waitForView(h.target, "[data-inbox-conversation]");
  const B = `dm${"b".repeat(20)}`,
    C = `dm${"c".repeat(20)}`;
  const order = () =>
    [
      ...h.target.querySelectorAll(
        "[data-home-pane][data-active] :is([data-thread-inbox-row], [data-inbox-conversation])",
      ),
    ].map(
      (row) =>
        row.getAttribute("data-thread-inbox-row") ??
        row.getAttribute("data-inbox-conversation"),
    );
  expect(order()).toEqual(["aaaaaa/e1", B, C]);
  // Open C (third); when it gets the newest message, its row moves first.
  h.target
    .querySelector<HTMLElement>(`[data-inbox-conversation="${C}"] a`)!
    .click();
  await flush();
  c = 50;
  await h.services.personal.refresh();
  await flush();
  expect(order()).toEqual([C, "aaaaaa/e1", B]);
  expect(
    h.target
      .querySelector(`[data-inbox-conversation="${C}"] a`)
      ?.getAttribute("aria-current"),
  ).toBe("page");
  // Opening B does not alter the recency of either conversation.
  h.target
    .querySelector<HTMLElement>(`[data-inbox-conversation="${B}"] a`)!
    .click();
  await flush();
  expect(order()).toEqual([C, "aaaaaa/e1", B]);
});

test("switching Todas ↔ DMs slides the list in from the side of the tab you went to, with no motion on the first draw (Gimenes #12852)", async () => {
  const h = await inboxShell({
    inboxThreads: async () => ({
      threads: [inboxThread({ thread: "e1", title: "Pagamentos", ts: 3 })],
    }),
  });
  const pane = () =>
    h.target.querySelector<HTMLElement>("[data-home-pane][data-active]")!;
  expect(pane().getAttribute("data-home-pane")).toBe("all");
  expect(pane().hasAttribute("data-enter")).toBe(false);
  h.target.querySelector<HTMLButtonElement>("[data-home-tab=dms]")!.click();
  await flush();
  expect(pane().getAttribute("data-home-pane")).toBe("dms");
  expect(pane().getAttribute("data-enter")).toBe("right");
  expect(pane().className).toContain("motion-reduce:animate-none");
  h.target.querySelector<HTMLButtonElement>("[data-home-tab=all]")!.click();
  await flush();
  expect(pane().getAttribute("data-enter")).toBe("left");
  // One pane in the page at a time: no old list left behind while the new one comes in.
  expect(h.target.querySelectorAll("[data-home-pane]").length).toBe(1);
});

test("room search shares only a recent first page across outer whitespace edits", async () => {
  const { default: RoomSearch } =
    await import("../web/features/chat/RoomSearch.svelte");
  const { roomSearch, NO_SEARCH } =
    await import("../web/features/chat/roomSearch");
  const target = document.createElement("div");
  document.body.append(target);
  const reads: {
    text: string;
    person: string;
    before?: number;
    signal: AbortSignal;
    page: ReturnType<typeof deferred<RoomSearchResult>>;
  }[] = [];
  const component = flushSync(() =>
    mount(RoomSearch, {
      target,
      props: {
        roomId: "aaaaaa",
        messages: [],
        members: ["a@test.com"],
        me: "a@test.com",
        placeholder: "Search",
        phone: true,
        epicTitle: () => null,
        vb: {
          name: (x: string) => x,
          ago: () => "",
          t: (x: string) => x,
          avatarVersion: () => null,
        },
        search: (
          filter: import("../web/features/chat/roomSearch").SearchFilter & {
            before?: number;
          },
          signal: AbortSignal,
        ) => {
          const page = deferred<RoomSearchResult>();
          reads.push({ ...filter, signal, page });
          return page.promise;
        },
        onjump: () => {},
      },
    }),
  );
  cleanups.push(() => {
    flushSync(() => {
      void unmount(component);
    });
    roomSearch.set({ room: "", ...NO_SEARCH });
  });
  const answer = (id: number, more = false): RoomSearchResult => ({
    messages: [
      {
        id,
        thread: "main",
        topic: null,
        author: "a@test.com",
        by_agent: false,
        via: null,
        ts: 1,
        files: [],
        snippet: "sample",
      },
    ],
    more,
  });
  const input = target.querySelector("input")!;
  const edit = async (text: string) => {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await flush();
  };
  const debounce = async () => {
    await new Promise((resolve) => setTimeout(resolve, 350));
    await flush();
  };
  await edit("sample");
  await debounce();
  expect(reads).toHaveLength(1);
  await edit(" sample ");
  expect(input.value).toBe(" sample ");
  expect(reads[0]!.signal.aborted).toBe(false);
  await debounce();
  expect(reads).toHaveLength(1);
  reads[0]!.page.resolve(answer(5, true));
  await flush();
  target.querySelector<HTMLButtonElement>("[data-search-more]")!.click();
  await edit("sample  ");
  expect(reads[1]!.before).toBe(5);
  expect(reads[1]!.signal.aborted).toBe(true);
  reads[1]!.page.resolve(answer(3));
  await debounce();
  expect(reads).toHaveLength(3);
  expect(reads[2]!.before).toBeUndefined();
  const now = spyOn(performance, "now").mockReturnValue(
    performance.now() + 21_000,
  );
  try {
    await edit("sample");
    expect(reads[2]!.signal.aborted).toBe(true);
  } finally {
    now.mockRestore();
  }
  await debounce();
  roomSearch.set({ room: "aaaaaa", text: "sample", person: "a@test.com" });
  await flush();
  expect(reads[3]!.signal.aborted).toBe(true);
  await debounce();
  expect(reads[4]!.person).toBe("a@test.com");
  await edit("sample x");
  expect(reads[4]!.signal.aborted).toBe(true);
  reads[4]!.page.resolve(answer(9));
  await flush();
  expect(target.querySelector("[data-search-hit]")).toBeNull();
});

test("DMs from a thread the Inbox opened: the DMs beside the smart Inbox, not the old Inbox landing; no Favoritos in the DMs tab (Pamela, as the desktop app)", async () => {
  const b = `dm${"b".repeat(20)}`;
  const smart = "si" + "0".repeat(20);
  const h = await inboxShell({
    me: async () =>
      me({
        books: [
          room("aaaaaa", { favorite_at: 10 }),
          room(b, { dm: 1, updated_at: 30, members: "me@test.com,b@test.com" }),
        ],
      }),
    inboxThreads: async () => ({
      threads: [inboxThread({ thread: "e1", title: "Pagamentos", ts: 10 })],
    }),
    smartInbox: async () => ({ id: smart }),
  });
  await h.services.personal.refresh();
  await flush();
  // Pra você, then a thread from it: it opens beside the list.
  await h.open("aaaaaa/e1", inboxRoom([{ id: "e1", title: "Pagamentos" }]));
  h.target.querySelector<HTMLButtonElement>("[data-home-tab=dms]")!.click();
  await flush();
  await flush();
  // The smart Inbox's room (the rail's cube), not `/` with the old landing ("Quarta-feira com 2 novidades").
  expect(new URL(h.href()).pathname).toBe(`/b/${smart}`);
  expect(h.target.querySelector("[data-home-notice]")).toBeNull();
  await waitForView(h.target, "[data-home-pane=dms] li[data-dm]");
  expect(
    h.target
      .querySelector("[data-home-tab=dms]")
      ?.getAttribute("aria-selected"),
  ).toBe("true");
  expect(h.target.querySelector("[data-favorite-rooms]")).toBeNull();
  // On the home with no room open the DMs tab has no Favoritos either (the desktop's dm_tab).
  h.services.actions.navigate("https://deco-chat.test/");
  await flush();
  await waitForView(h.target, "[data-home-pane=dms] li[data-dm]");
  expect(
    h.target.querySelector("[data-home-pane=dms] [data-dm-nav]"),
  ).not.toBeNull();
  expect(h.target.querySelector("[data-favorite-rooms]")).toBeNull();
});

test("a computer's `/` lands in the smart Inbox's room, not the old landing (HomeNotice); if it cannot open, why and a retry; a phone keeps `/` (Pamela, 2026-12-17)", async () => {
  const smart = "si" + "0".repeat(20);
  let fails = true;
  const h = shellFixture({
    me: async () => me({ books: [room("aaaaaa")] }),
    inboxThreads: async () => ({
      threads: [inboxThread({ thread: "e1", title: "Pagamentos", ts: 3 })],
    }),
    smartInbox: async () => {
      if (fails) throw new Error("down");
      return { id: smart };
    },
  });
  const target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(ApplicationShellHarness, {
      target,
      props: { services: h.services, effects: h.effects },
    }),
  );
  cleanups.push(() =>
    flushSync(() => {
      void unmount(component);
    }),
  );
  await flush();
  h.services.actions.home();
  await flush();
  // The smart Inbox could not open: why, and a retry. Never the old "Quarta-feira com N novidades".
  await waitForView(target, '[data-smart-landing="failed"]');
  expect(target.querySelector("[data-home-notice]")).toBeNull();
  expect(new URL(h.href()).pathname).toBe("/");
  fails = false;
  [...target.querySelectorAll<HTMLButtonElement>("[data-smart-landing] button")]
    .find((button) => button.textContent?.trim() === "Try again")!
    .click();
  await flush();
  await flush();
  // In place of `/`: the smart Inbox's room, with the sidebar's list beside it.
  expect(new URL(h.href()).pathname).toBe(`/b/${smart}`);
  expect(target.querySelector("[data-home-notice]")).toBeNull();
  expect(target.querySelector("[data-home-tabs]")).not.toBeNull();
  // The list's keys work there too: j focuses the first row.
  await waitForView(
    target,
    "[data-home-pane][data-active] [data-thread-inbox-row]",
  );
  window.dispatchEvent(
    new KeyboardEvent("keydown", { key: "j", bubbles: true, cancelable: true }),
  );
  await flush();
  expect(document.activeElement?.hasAttribute("data-thread-inbox-row")).toBe(
    true,
  );
  // Back to `/` again: it opens at once.
  h.services.actions.home();
  await flush();
  await flush();
  expect(new URL(h.href()).pathname).toBe(`/b/${smart}`);
});

test("a phone's `/` stays the phone's home: it does not open the smart Inbox (Pamela, 2026-12-17)", async () => {
  environment.happyDOM.setViewport({ width: 390, height: 844 });
  cleanups.push(() =>
    environment.happyDOM.setViewport({ width: 1024, height: 768 }),
  );
  let opened = 0;
  const h = shellFixture({
    me: async () => me({ books: [room("aaaaaa")] }),
    smartInbox: async () => {
      opened++;
      return { id: "si" + "0".repeat(20) };
    },
  });
  const target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(ApplicationShellHarness, {
      target,
      props: { services: h.services, effects: h.effects },
    }),
  );
  cleanups.push(() =>
    flushSync(() => {
      void unmount(component);
    }),
  );
  await flush();
  h.services.actions.home();
  await flush();
  await flush();
  expect(new URL(h.href()).pathname).toBe("/");
  expect(opened).toBe(0);
});
