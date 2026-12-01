// GET /api/tray/latest (src/trayLatest.ts): the newest complete release of the menu bar app, read from github.com pages
// that are not the API (60 requests an hour with no token).
import { expect, test } from "bun:test";
import { trayLatest } from "../src/trayLatest";

/** A github.com that has the complete releases `done` and marks `latest` as Latest. */
function github(done: string[], latest: string | null, calls: string[] = []): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.includes("api.github.com")) return new Response("rate limited", { status: 403 });
    const own = url.match(/\/releases\/download\/tray-v([\d.]+)\/SHA256SUMS\.txt$/)?.[1];
    if (own) return new Response(null, { status: done.includes(own) ? 302 : 404, headers: done.includes(own) ? { location: "https://objects.example.test/x" } : {} });
    if (url.endsWith("/releases/latest"))
      return latest ? new Response(null, { status: 302, headers: { location: `https://github.com/decocms/chat/releases/tag/tray-v${latest}` } }) : new Response("", { status: 404 });
    return new Response("", { status: 404 });
  }) as typeof fetch;
}

test("this deploy's release, once its tray release is complete", async () => {
  const calls: string[] = [];
  const r = await trayLatest(github(["1.10.9", "1.10.8"], "1.10.8", calls), "1.10.9");
  expect(r?.version).toBe("1.10.9");
  expect(r?.tag).toBe("tray-v1.10.9");
  expect(r?.assets["macos-aarch64.app.tar.gz"]).toBe("https://github.com/decocms/chat/releases/download/tray-v1.10.9/deco.chat-macos-aarch64.app.tar.gz");
  expect(calls.some((u) => u.includes("api.github.com"))).toBe(false);
});

test("while the tray of this version still builds: the newest published one", async () => {
  expect((await trayLatest(github(["1.10.8"], "1.10.8"), "1.10.9"))?.version).toBe("1.10.8");
});

test("a newer release than this deploy (a rollback): the newer one", async () => {
  expect((await trayLatest(github(["1.10.8", "1.10.10"], "1.10.10"), "1.10.8"))?.version).toBe("1.10.10");
});

test("GitHub does not answer: null (the route answers 503, setup.sh stops with an error)", async () => {
  expect(await trayLatest(github([], null), "1.10.9")).toBeNull();
  const down = (async () => {
    throw new Error("network");
  }) as unknown as typeof fetch;
  expect(await trayLatest(down, "1.10.9")).toBeNull();
});

test("a Latest that is not a tray release is ignored", async () => {
  const f = (async (input: RequestInfo | URL) =>
    String(input).endsWith("/releases/latest")
      ? new Response(null, { status: 302, headers: { location: "https://github.com/decocms/chat/releases/tag/v2.0.0" } })
      : new Response("", { status: 404 })) as typeof fetch;
  expect(await trayLatest(f, "1.10.9")).toBeNull();
});
