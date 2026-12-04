// GET /api/tray/latest (src/trayLatest.ts): the newest complete release of the deco.chat app, read from github.com pages
// that are not the API (60 requests an hour with no token), in decocms/chat-desktop (v<version>, Dec 2026 on) and in
// this repo (tray-v<version>, up to 1.10.41).
import { expect, test } from "bun:test";
import { trayLatest } from "../src/trayLatest";

type Repo = { latest: string | null; done: string[]; cli?: Record<string, string> };

/** A github.com where each repo marks `latest` as Latest and has the complete releases `done` (with SHA256SUMS.txt). */
function github(repos: Record<string, Repo>, calls: string[] = []): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.includes("api.github.com")) return new Response("rate limited", { status: 403 });
    const m = url.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/releases\/(.*)$/);
    const repo = m && repos[m[1]!];
    if (!m || !repo) return new Response("", { status: 404 });
    if (m[2] === "latest")
      return repo.latest
        ? new Response(null, { status: 302, headers: { location: `https://github.com/${m[1]}/releases/tag/${repo.latest}` } })
        : new Response("", { status: 404 });
    const manifest = m[2]!.match(/^download\/([^/]+)\/release\.json$/)?.[1];
    if (manifest && repo.cli?.[manifest]) return Response.json({ version: manifest.slice(1), cli: repo.cli[manifest] });
    const tag = m[2]!.match(/^download\/([^/]+)\/SHA256SUMS\.txt$/)?.[1];
    if (tag && repo.done.includes(tag)) return new Response(null, { status: 302, headers: { location: "https://objects.example.test/x" } });
    return new Response("", { status: 404 });
  }) as typeof fetch;
}

const chat = (latest: string | null, done: string[] = latest ? [latest] : []): Repo => ({ latest, done });

test("before chat-desktop's first app release: this repo's tray-v1.10.41 (its retired v0.x app is lower)", async () => {
  const calls: string[] = [];
  // v0.4.1 is complete here (as if it had SHA256SUMS.txt): it loses on the version, not on the check.
  const r = await trayLatest(github({ "decocms/chat": chat("tray-v1.10.41"), "decocms/chat-desktop": chat("v0.4.1") }, calls));
  expect(r?.version).toBe("1.10.41");
  expect(r?.tag).toBe("tray-v1.10.41");
  expect(r?.assets["macos-aarch64.app.tar.gz"]).toBe(
    "https://github.com/decocms/chat/releases/download/tray-v1.10.41/deco.chat-macos-aarch64.app.tar.gz",
  );
  expect(calls.some((u) => u.includes("api.github.com"))).toBe(false);
});

test("chat-desktop's release, once complete: its version and its own links (the 1.10.41 → 1.11.0 update)", async () => {
  const r = await trayLatest(github({ "decocms/chat": chat("tray-v1.10.41"), "decocms/chat-desktop": chat("v1.11.0") }));
  expect(r?.version).toBe("1.11.0");
  expect(r?.tag).toBe("v1.11.0");
  expect(r?.assets["macos-aarch64.app.tar.gz"]).toBe(
    "https://github.com/decocms/chat-desktop/releases/download/v1.11.0/deco.chat-macos-aarch64.app.tar.gz",
  );
  expect(r?.assets["windows-x86_64.msi"]).toBe("https://github.com/decocms/chat-desktop/releases/download/v1.11.0/deco.chat-windows-x86_64.msi");
});

test("a chat-desktop release without SHA256SUMS.txt yet (still uploading): the one before it", async () => {
  const r = await trayLatest(github({ "decocms/chat": chat("tray-v1.10.41"), "decocms/chat-desktop": { latest: "v1.11.0", done: [] } }));
  expect(r?.version).toBe("1.10.41");
});

test("the higher version wins, whichever repo has it", async () => {
  expect((await trayLatest(github({ "decocms/chat": chat("tray-v1.10.43"), "decocms/chat-desktop": chat("v1.10.42") })))?.tag).toBe("tray-v1.10.43");
  expect((await trayLatest(github({ "decocms/chat": chat("tray-v1.10.41"), "decocms/chat-desktop": chat("v1.11.2") })))?.tag).toBe("v1.11.2");
});

test("one repo down: the other's", async () => {
  const both = github({ "decocms/chat-desktop": chat("v1.11.0") });
  expect((await trayLatest(both))?.tag).toBe("v1.11.0");
});

test("GitHub does not answer: null (the route answers 503, setup.sh stops with an error)", async () => {
  expect(await trayLatest(github({}))).toBeNull();
  const down = (async () => {
    throw new Error("network");
  }) as unknown as typeof fetch;
  expect(await trayLatest(down)).toBeNull();
});

test("a Latest with another tag name is ignored (a tray-v tag in chat-desktop, a v tag here)", async () => {
  expect(await trayLatest(github({ "decocms/chat": chat("v2.0.0"), "decocms/chat-desktop": chat("tray-v2.0.0") }))).toBeNull();
});

test("the CLI inside the release: chat-desktop's release.json, or a tray-v release's own version", async () => {
  const desktop = { latest: "v1.11.1", done: ["v1.11.1"], cli: { "v1.11.1": "1.10.46" } };
  expect((await trayLatest(github({ "decocms/chat": chat("tray-v1.10.44"), "decocms/chat-desktop": desktop })))?.cli).toBe("1.10.46");
  expect((await trayLatest(github({ "decocms/chat": chat("tray-v1.10.44"), "decocms/chat-desktop": chat("v0.4.1") })))?.cli).toBe("1.10.44");
  // No release.json (or not readable): no cli, so the app's CLI gets no update hint (src/updateHint.ts).
  const r = await trayLatest(github({ "decocms/chat-desktop": chat("v1.11.0") }));
  expect(r?.version).toBe("1.11.0");
  expect(r?.cli).toBeUndefined();
});
