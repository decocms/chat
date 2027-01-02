// The link buttons on room app cards ask GET /api/share once per file (web/features/apps/share.ts askShareLink). In
// production one tab sent 1,610 requests in 9 minutes: each card asked again on each other card's answer.
import { describe, expect, test } from "bun:test";
import { watch } from "../web/lib/cell.svelte";
import {
  appShareLinks,
  appShareVisibility,
  askShareLink,
  createAppShare,
  setShareLink,
  shareLinks,
} from "../web/features/apps/share";

const room = "aaaaaaaaaaaa";
const link = (id: string) => ({
  url: `http://127.0.0.1/s/${id}`,
  token: `tok-${id}`,
});

/** An AppShare on a fake fetch that counts GET /api/share and answers each one later, out of order. */
function counted(publicIds: string[] = []) {
  const gets: string[] = [];
  const share = createAppShare(room, {
    t: (text) => text,
    say: () => {},
    fetcher: async (input, init) => {
      const url = new URL(String(input), "http://127.0.0.1");
      if (url.pathname !== "/api/share" || (init?.method ?? "GET") !== "GET")
        throw Error(`unexpected ${init?.method} ${url.pathname}`);
      const fid = url.searchParams.get("fid")!;
      gets.push(fid);
      await Bun.sleep(1 + Math.random() * 10);
      return Response.json({
        link: publicIds.includes(fid) ? link(fid) : null,
      });
    },
  });
  return { share, gets };
}

/** Ten cards that run their effect on mount and, like the old effect, again on every change of the store. */
async function mountCards(ids: string[], share: ReturnType<typeof counted>) {
  const off = watch(
    () => shareLinks.current,
    () => {
      for (const id of ids) askShareLink(share.share, id);
    },
  );
  for (const id of ids) askShareLink(share.share, id);
  const all = () => ids.every((id) => shareLinks.peek()[id] !== undefined);
  for (let i = 0; i < 200 && !all(); i++) await Bun.sleep(5);
  await Bun.sleep(30);
  return off;
}

describe("askShareLink", () => {
  test("ten cards send ten requests, also while the answers come in", async () => {
    const ids = Array.from({ length: 10 }, (_, i) => `ten${i}`);
    const share = counted(["ten3"]);
    const off = await mountCards(ids, share);
    expect(share.gets.sort()).toEqual([...ids].sort());
    expect(shareLinks.peek().ten3).toEqual(link("ten3"));
    expect(shareLinks.peek().ten4).toBeNull();
    off();
  });

  test("cards of one file share one request, and a card drawn again asks nothing", async () => {
    const share = counted();
    const off = await mountCards(["same", "same", "same"], share);
    const again = await mountCards(["same"], share);
    expect(share.gets).toEqual(["same"]);
    off();
    again();
  });

  test("a share action changes the state without a new request", async () => {
    const share = counted();
    const off = await mountCards(["acted"], share);
    setShareLink("acted", link("acted"));
    await Bun.sleep(20);
    expect(share.gets).toEqual(["acted"]);
    expect(shareLinks.peek().acted).toEqual(link("acted"));
    off();
  });
});

// "Compartilhar" in an app's top bar copies these two links (ShareButton). The room link opens the app beside the
// chat (web/features/app-navigation/router.ts reads #app:room/<name>); the direct link is /b/<room>/apps/<name>
// (src/index.ts), or the public /s/<token> once the app is public.
describe("appShareLinks", () => {
  const origin = "https://chat.decocms.com";
  test("private app: room link and members-only direct link", () => {
    expect(appShareLinks(origin, room, "resumo", null)).toEqual({
      room: `${origin}/b/${room}#app:room/resumo`,
      app: `${origin}/b/${room}/apps/resumo`,
    });
  });
  test("public app: the direct link is the public link", () => {
    expect(appShareLinks(origin, room, "resumo", link("x")).app).toBe(
      link("x").url,
    );
  });
});

// A Sala privada's app never gets a public link (src/share.ts private_share): its popover has no "Privado / Público"
// and never asks GET /api/share (Gui, 2026-12-28).
describe("Sala privada", () => {
  const t = (text: string) => text;
  test("no Público: the popover has no choice of who sees the app", () => {
    expect(
      appShareVisibility({ private: false }, t).map((r) => r.label),
    ).toEqual(["Privado", "Público"]);
    expect(appShareVisibility({ private: true }, t)).toEqual([]);
  });
  test("the private room's share asks nothing and has no link", async () => {
    const share = createAppShare(room, {
      t,
      say: () => {},
      private: true,
      fetcher: async () => {
        throw Error("a private room asked GET /api/share");
      },
    });
    expect(share.private).toBe(true);
    expect(await share.state("priv")).toBeNull();
  });
});
