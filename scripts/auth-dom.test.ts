// Source component tests only: no Worker, browser process, database or OAuth grant is fabricated here.
import { afterEach, expect, test } from "bun:test";
import { plugin } from "bun";
import { readFileSync } from "node:fs";
import { compile, compileModule } from "svelte/compiler";
import { Window } from "happy-dom";
import { writable } from "svelte/store";
import type { AuthApi } from "../web/features/auth/api";
import type { AuthPageMetadata } from "../shared/authPage";
const environment = new Window({
  url: "https://deco-chat.test/login",
});
// One environment boundary: Svelte sees the same Happy DOM constructors as the mounted DOM nodes.
for (const name of [
  "window",
  "document",
  "navigator",
  "location",
  "Node",
  "Element",
  "HTMLElement",
  "HTMLInputElement",
  "HTMLButtonElement",
  "HTMLFormElement",
  "HTMLAnchorElement",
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
  "FormData",
  "getComputedStyle",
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
  name: "auth-components",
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
const { default: AuthRoot } =
  await import("../web/features/auth/AuthRoot.svelte");
const { readAuthPageMetadata, restoreAuthTheme } =
  await import("../web/features/auth/mount");
const login = {
  next: "/b/abcdef",
  error: null,
};
const consent = {
  client_name: "<img src=x onerror=alert(1)>",
  client_domain: null,
  redirect_host: "127.0.0.1:1234",
  redirect_is_loopback: true,
  scope: ["rooms", "offline_access"],
  email: "me@test.com",
  handle: "single-use-handle",
};
function api(overrides: Partial<AuthApi> = {}): AuthApi {
  return {
    login: async () => login,
    access: async () => ({ state: "out", title: "<Room>", email: null }),
    ask: async () => ({ ok: true }),
    answerInvite: async () => ({ ok: true }),
    consent: async () => consent,
    ...overrides,
  };
}
const mounted: ReturnType<typeof mount>[] = [];
afterEach(() => {
  for (const component of mounted.splice(0))
    flushSync(() => {
      void unmount(component);
    });
  document.body.replaceChildren();
});
async function settle() {
  await Promise.resolve();
  flushSync();
  await tick();
  flushSync();
}
async function render(
  page: AuthPageMetadata["page"],
  http: AuthApi = api(),
  lang: "pt" | "en" = "en",
  consentFailure = false,
) {
  const target = document.createElement("div");
  document.body.append(target);
  const navigations: string[] = [];
  mounted.push(
    flushSync(() =>
      mount(AuthRoot, {
        target,
        props: {
          metadata: { page, lang, autoAccess: false, consentFailure },
          href:
            page === "file-access"
              ? "https://deco-chat.test/api/books/abcdef/files/aa"
              : page === "access"
                ? "https://deco-chat.test/b/abcdef"
                : `https://deco-chat.test/${page === "consent" ? "authorize?client_id=client" : "login"}`,
          api: http,
          navigate: (url: string) => navigations.push(url),
        },
      }),
    ),
  );
  await settle();
  return { target, navigations };
}
function input(selector: string, value: string) {
  const element = document.querySelector<HTMLInputElement>(selector)!;
  element.value = value;
  element.dispatchEvent(new Event("input", { bubbles: true }));
  flushSync();
  return element;
}
test("login renders the deco sign-in with a safe next, and a failed one says why with its details", async () => {
  const { target, navigations } = await render(
    "login",
    api({
      login: async () => ({ ...login, error: "studio", step: "token" }),
    }),
  );
  expect(target.querySelector('[data-view="auth"]')).not.toBeNull();
  expect(target.textContent).toContain("Welcome to deco.chat");
  // "Entrar com a deco" and the error's "Tentar de novo": both start the same Studio round trip.
  const links = target.querySelectorAll<HTMLAnchorElement>('a[href^="/auth/"]');
  expect([...links].map((link) => link.textContent?.trim())).toEqual([
    "Sign in with deco",
    "Try again",
  ]);
  for (const link of links)
    expect(link.getAttribute("href")).toBe(
      `/auth/studio/start?next=${encodeURIComponent("/b/abcdef")}`,
    );
  expect(target.querySelector("form")).toBeNull();
  expect(target.querySelector("input")).toBeNull();
  const alert = target.querySelector('[role="alert"]')!;
  expect(alert.textContent).toContain(
    "deco.chat is having trouble. Try again in a bit.",
  );
  expect(alert.textContent).not.toContain("studio login failed");
  const details = [...alert.querySelectorAll("button")].find(
    (button) => button.textContent === "Show details",
  )!;
  details.click();
  flushSync();
  expect(alert.textContent).toContain("studio login failed: token");
  expect(navigations).toEqual([]);
});
test("access escapes room data and never requests membership from a bare link", async () => {
  let asks = 0;
  const { target } = await render(
    "access",
    api({
      ask: async () => {
        asks++;
        return { ok: true };
      },
    }),
  );
  expect(target.textContent).toContain("<Room>");
  expect(target.querySelector("Room")).toBeNull();
  expect(asks).toBe(0);
  const link = target.querySelector<HTMLAnchorElement>('a[href^="/login?"]')!;
  expect(new URL(link.href).searchParams.get("next")).toBe("/b/abcdef?pedir=1");
});
test("consent uses the real same-origin browser form and defaults to denial; external client data stays text", async () => {
  const { target } = await render("consent");
  // No image from the client: the only one is deco.chat's own logo.
  expect(
    [...target.querySelectorAll("img")].map((img) => img.getAttribute("src")),
  ).toEqual(["/favicon.svg"]);
  expect(target.textContent).toContain(consent.client_name);
  expect(target.textContent).toContain("name is not verified");
  expect(target.textContent).toContain("Continue only if");
  const form = target.querySelector<HTMLFormElement>(
    'form[action^="/authorize"]',
  )!;
  expect(form.method).toBe("post");
  expect(form.getAttribute("action")).toBe("/authorize?client_id=client");
  expect(
    form.querySelector<HTMLInputElement>('input[name="handle"]')!.value,
  ).toBe(consent.handle);
  const decisions = Array.from(
    form.querySelectorAll<HTMLButtonElement>('button[name="decision"]'),
  );
  expect(decisions.map((button) => button.value)).toEqual(["deny", "approve"]);
  expect(new FormData(form).get("decision")).toBeNull(); // POST handler treats absent/non-approve as denial.
  expect(new FormData(form, decisions[0]).get("decision")).toBe("deny");
  expect(new FormData(form, decisions[1]).get("decision")).toBe("approve");
  expect(
    target
      .querySelector('form[action="/auth/logout"] input[name="next"]')
      ?.getAttribute("value"),
  ).toBe("/authorize?client_id=client");
});
test("public metadata rejects unknown page discriminants and never routes them into the app", () => {
  document.head.innerHTML =
    '<meta name="vb-page" content="malicious"><meta name="vb-auto-access" content="1">';
  expect(readAuthPageMetadata(document)).toBeNull();
  document.head.innerHTML =
    '<meta name="vb-page" content="access"><meta name="vb-auto-access" content="1">';
  document.documentElement.lang = "pt-BR";
  expect(readAuthPageMetadata(document)).toEqual({
    page: "access",
    lang: "pt",
    autoAccess: true,
  });
  document.head.innerHTML =
    '<meta name="vb-page" content="consent"><meta name="vb-consent-failure" content="1">';
  expect(readAuthPageMetadata(document)).toEqual({
    page: "consent",
    lang: "pt",
    autoAccess: false,
    consentFailure: true,
  });
  document.head.replaceChildren();
});

test("theme restore respects explicit choice and ignores invalid or unavailable storage", () => {
  document.documentElement.removeAttribute("data-theme");
  restoreAuthTheme(document, { getItem: () => "dark" });
  expect(document.documentElement.dataset.theme).toBe("dark");
  restoreAuthTheme(document, { getItem: () => "evil" });
  expect(document.documentElement.dataset.theme).toBe("dark");
  restoreAuthTheme(document, {
    getItem: () => {
      throw Error("denied");
    },
  });
  expect(document.documentElement.dataset.theme).toBe("dark");
  restoreAuthTheme(document, { getItem: () => "light" });
  expect(document.documentElement.dataset.theme).toBe("light");
  document.documentElement.removeAttribute("data-theme");
});
test("changing a page URL disposes the old context before a late response can submit or navigate", async () => {
  const { default: Harness } = await import("./auth-page-harness.svelte");
  let finish!: (value: Awaited<ReturnType<AuthApi["consent"]>>) => void;
  const old = new Promise<Awaited<ReturnType<AuthApi["consent"]>>>(
    (resolve) => {
      finish = resolve;
    },
  );
  const href = writable("https://deco-chat.test/authorize?client_id=old");
  const target = document.createElement("div");
  document.body.append(target);
  const navigations: string[] = [];
  mounted.push(
    flushSync(() =>
      mount(Harness, {
        target,
        props: {
          href,
          page: "consent",
          api: api({
            consent: async (search) =>
              new URLSearchParams(search).get("client_id") === "old"
                ? old
                : { ...consent, client_name: "New app", handle: "new-handle" },
          }),
          navigate: (url: string) => navigations.push(url),
        },
      }),
    ),
  );
  await settle();
  href.set("https://deco-chat.test/authorize?client_id=new");
  await settle();
  expect(target.textContent).toContain("New app");
  expect(
    target.querySelector<HTMLInputElement>('input[name="handle"]')?.value,
  ).toBe("new-handle");
  finish({ ...consent, client_name: "Old app", handle: "old-handle" });
  await settle();
  expect(target.textContent).not.toContain("Old app");
  expect(
    target.querySelector<HTMLInputElement>('input[name="handle"]')?.value,
  ).toBe("new-handle");
  expect(navigations).toEqual([]);
});

test("POST failure marker renders an error without context creation until explicit Retry", async () => {
  let calls = 0;
  const { target } = await render(
    "consent",
    api({
      consent: async () => {
        calls++;
        return { ...consent, handle: "fresh-retry-handle" };
      },
    }),
    "en",
    true,
  );
  expect(calls).toBe(0);
  expect(target.querySelector('[role="alert"]')?.textContent).toContain(
    "not completed",
  );
  expect(target.querySelector('input[name="handle"]')).toBeNull();
  expect(target.querySelector('form[action^="/authorize"]')).toBeNull();
  const retry = Array.from(
    target.querySelectorAll<HTMLButtonElement>("button"),
  ).find((button) => button.textContent?.includes("Try again"))!;
  retry.click();
  await settle();
  expect(calls).toBe(1);
  expect(
    target.querySelector<HTMLInputElement>('input[name="handle"]')?.value,
  ).toBe("fresh-retry-handle");
  const form = target.querySelector<HTMLFormElement>(
    'form[action^="/authorize"]',
  )!;
  expect(new FormData(form).get("decision")).toBeNull();
  expect(
    form.querySelector<HTMLButtonElement>('button[name="decision"]')!.value,
  ).toBe("deny");
});

// These fixtures intercept requestSubmit only to observe the real form boundary;
// they do not fabricate a server logout, cookie deletion or push delivery.
const { default: AuthLogoutForm } =
  await import("../web/features/auth/AuthLogoutForm.svelte");
test("consent sign-out cleanup keeps real POST and original query, then submits only its owned form", async () => {
  let finish!: (value: {
    local: boolean;
    settled: boolean;
    confirmed: boolean;
  }) => void;
  const cleanup = new Promise<{
    local: boolean;
    settled: boolean;
    confirmed: boolean;
  }>((resolve) => {
    finish = resolve;
  });
  const target = document.createElement("div");
  document.body.append(target);
  let begun = 0;
  mounted.push(
    flushSync(() =>
      mount(AuthLogoutForm, {
        target,
        props: {
          next: "/authorize?client_id=original",
          lang: "en",
          onBegin: () => {
            begun++;
          },
          cleanup: () => cleanup,
        },
      }),
    ),
  );
  const form = target.querySelector<HTMLFormElement>("form")!;
  expect(form.getAttribute("method")).toBe("post");
  expect(form.getAttribute("action")).toBe("/auth/logout");
  expect(
    form.querySelector<HTMLInputElement>('input[name="next"]')?.value,
  ).toBe("/authorize?client_id=original");
  expect(form.querySelector('input[name="handle"]')).toBe(null);
  let submits = 0;
  form.requestSubmit = () => {
    const event = new Event("submit", { bubbles: true, cancelable: true });
    form.dispatchEvent(event);
    if (!event.defaultPrevented) submits++;
  };
  const first = new Event("submit", { bubbles: true, cancelable: true });
  form.dispatchEvent(first);
  expect(first.defaultPrevented).toBe(true);
  expect(begun).toBe(1);
  expect(submits).toBe(0);
  finish({ local: true, settled: true, confirmed: true });
  await settle();
  expect(submits).toBe(1);
});
test("unconfirmed sign-out cleanup requires explicit continuation and exposes safe fresh review", async () => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(
    flushSync(() =>
      mount(AuthLogoutForm, {
        target,
        props: {
          next: "/authorize?client_id=original",
          lang: "en",
          onBegin: () => {},
          cleanup: async () => ({
            local: true,
            settled: false,
            confirmed: false,
          }),
        },
      }),
    ),
  );
  const form = target.querySelector<HTMLFormElement>("form")!;
  let automatic = 0;
  form.requestSubmit = () => {
    automatic++;
  };
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await settle();
  expect(automatic).toBe(0);
  expect(target.querySelector('[role="alert"]')?.textContent).toContain(
    "unconfirmed",
  );
  expect(target.querySelector("button")?.textContent).toContain(
    "Continue signing out",
  );
  expect(target.querySelector("a")?.getAttribute("href")).toBe(
    "/authorize?client_id=original",
  );
  const explicit = new Event("submit", { bubbles: true, cancelable: true });
  form.dispatchEvent(explicit);
  expect(explicit.defaultPrevented).toBe(false);
});
test("disposed consent sign-out cleanup cannot submit its detached form", async () => {
  let finish!: (value: {
    local: boolean;
    settled: boolean;
    confirmed: boolean;
  }) => void;
  const pending = new Promise<{
    local: boolean;
    settled: boolean;
    confirmed: boolean;
  }>((resolve) => {
    finish = resolve;
  });
  const target = document.createElement("div");
  document.body.append(target);
  const component = flushSync(() =>
    mount(AuthLogoutForm, {
      target,
      props: {
        next: "/authorize",
        lang: "en",
        onBegin: () => {},
        cleanup: () => pending,
      },
    }),
  );
  const form = target.querySelector<HTMLFormElement>("form")!;
  let automatic = 0;
  form.requestSubmit = () => {
    automatic++;
  };
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  flushSync(() => {
    void unmount(component);
  });
  finish({ local: true, settled: true, confirmed: true });
  await settle();
  expect(form.isConnected).toBe(false);
  expect(automatic).toBe(0);
});

test("an already submitted consent blocks idle account-switch cleanup", async () => {
  const target = document.createElement("div");
  document.body.append(target);
  let calls = 0;
  mounted.push(
    flushSync(() =>
      mount(AuthLogoutForm, {
        target,
        props: {
          next: "/authorize",
          lang: "en",
          blocked: true,
          onBegin: () => {},
          cleanup: async () => {
            calls++;
            return { local: true, settled: true, confirmed: true };
          },
        },
      }),
    ),
  );
  const form = target.querySelector<HTMLFormElement>("form")!;
  const event = new Event("submit", { bubbles: true, cancelable: true });
  form.dispatchEvent(event);
  await settle();
  expect(event.defaultPrevented).toBe(true);
  expect(target.querySelector("button")?.disabled).toBe(true);
  expect(calls).toBe(0);
});

test("file access is a grant-free context with safe sign-in continuation", async () => {
  let asks = 0;
  const { target, navigations } = await render(
    "file-access",
    api({
      ask: async () => {
        asks++;
        return { ok: true };
      },
    }),
  );
  await settle();
  expect(asks).toBe(0);
  expect(navigations).toEqual([]);
  const link = target.querySelector<HTMLAnchorElement>('a[href^="/login"]')!;
  expect(new URL(link.href).searchParams.get("next")).toBe("/b/abcdef#faa");
  expect(target.textContent).toContain("Only room members can open this file");
});
test("file access asks only explicitly and retains exact version after the request", async () => {
  let asks = 0;
  const { target, navigations } = await render(
    "file-access",
    api({
      access: async () => ({
        state: "ask",
        email: "me@test.com",
        title: "Room",
      }),
      ask: async () => {
        asks++;
        return { ok: true };
      },
    }),
  );
  await settle();
  expect(asks).toBe(0);
  const button = [...target.querySelectorAll("button")].find((node) =>
    node.textContent?.includes("Ask to join"),
  )!;
  button.click();
  await settle();
  expect(asks).toBe(1);
  expect(navigations).toEqual(["/b/abcdef#faa"]);
});

test("connection failure shows only typed localized copy and a safe continuation without API replay", async () => {
  for (const lang of ["en", "pt"] as const) {
    const target = document.createElement("div");
    document.body.append(target);
    let requests = 0;
    mounted.push(
      flushSync(() =>
        mount(AuthRoot, {
          target,
          props: {
            metadata: {
              page: "connection-error",
              lang,
              autoAccess: false,
              connectionFailure: "rate",
            },
            href: "https://deco-chat.test/api/mcp-oauth/callback?state=svelte.PRIVATE_STATE&code=PRIVATE_CODE&error_description=PRIVATE_PROVIDER_MESSAGE",
            api: api({
              login: async () => {
                requests++;
                return login;
              },
              consent: async () => {
                requests++;
                return consent;
              },
            }),
          },
        }),
      ),
    );
    await settle();
    expect(target.querySelector('[role="alert"]')?.textContent).toContain(
      lang === "en" ? "Wait a minute" : "Espere um minuto",
    );
    expect(target.querySelector('a[href="/"]')).not.toBeNull();
    expect(target.querySelector("button")).toBeNull();
    for (const secret of [
      "PRIVATE_STATE",
      "PRIVATE_CODE",
      "PRIVATE_PROVIDER_MESSAGE",
    ])
      expect(target.textContent).not.toContain(secret);
    expect(requests).toBe(0);
  }
});

test("download page: both .dmg files on a Mac of unknown chip, the GitHub page when the release can't be read", async () => {
  const { default: DownloadPage } =
    await import("../web/features/download/DownloadPage.svelte");
  const base =
    "https://github.com/decocms/chat/releases/download/tray-v1.10.15";
  const release = {
    version: "1.10.15",
    tag: "tray-v1.10.15",
    assets: Object.fromEntries(
      [
        "macos-aarch64.dmg",
        "macos-x86_64.dmg",
        "windows-x86_64.msi",
        "linux-x86_64.AppImage",
        "linux-x86_64.deb",
      ].map((f) => [f, `${base}/deco.chat-${f}`]),
    ),
  };
  const show = async (r: typeof release | null) => {
    const target = document.createElement("div");
    document.body.append(target);
    mounted.push(
      flushSync(() =>
        mount(DownloadPage, {
          target,
          props: {
            lang: "en",
            origin: "https://chat.example",
            load: async () => r,
            detect: async () => ({ os: "mac", arch: null }) as const,
          },
        }),
      ),
    );
    await settle();
    await settle();
    return target;
  };
  const ok = await show(release);
  const main = [
    ...ok.querySelectorAll<HTMLAnchorElement>("a[data-download]"),
  ].map((a) => a.getAttribute("data-download"));
  expect(main.slice(0, 2)).toEqual(["macos-aarch64.dmg", "macos-x86_64.dmg"]);
  expect(
    ok.querySelector<HTMLAnchorElement>('a[data-download="windows-x86_64.msi"]')
      ?.href,
  ).toBe(`${base}/deco.chat-windows-x86_64.msi`);
  expect(ok.textContent).toContain("Open Anyway");
  // The version links to its release, in the repo its files come from (decocms/chat for tray-v, up to 1.10.59).
  expect(
    [...ok.querySelectorAll<HTMLAnchorElement>("a")].find((a) =>
      a.textContent?.includes("1.10.15"),
    )?.href,
  ).toBe("https://github.com/decocms/chat/releases/tag/tray-v1.10.15");
  expect(ok.querySelector("[data-setup-command]")?.textContent).toBe(
    "curl -fsSL https://chat.example/setup.sh | sh",
  );
  const failed = await show(null);
  expect(failed.querySelector("[data-download]")).toBeNull();
  expect(
    failed.querySelector<HTMLAnchorElement>("[data-download-failed] a")?.href,
  ).toBe("https://github.com/decocms/chat-desktop/releases");
});
