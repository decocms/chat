import type { FetchLike } from "../../app/transport";
import type { Bot, MyBot } from "./botsApi";

/** An in-memory server for the bots routes (src/api.ts contract): the stand-in for tests and screens. */
export function fakeBotsFetch(seed: Bot[] = [], mine: MyBot[] = []): FetchLike {
  let list = [...seed];
  let n = seed.length;
  let v = 0;
  const json = (value: unknown, status = 200) =>
    Response.json(value, { status });
  return async (input, init) => {
    const path = new URL(String(input), "http://x").pathname;
    if (path === "/api/me/bots") return json({ bots: mine });
    const id = path.match(/\/bots\/([^/]+?)(?:\/avatar)?$/)?.[1];
    const avatar = path.endsWith("/avatar");
    const method = init?.method ?? "GET";
    if (!id && method === "GET") return json({ bots: list });
    if (!id && method === "POST") {
      const body = JSON.parse(String(init?.body)) as {
        name: string;
        url: string;
        bot_id?: string;
        from_room?: string;
        token?: string;
      };
      if (!body.name.trim()) return json({ error: "name required" }, 400);
      if (body.bot_id) {
        // One more room for a bot that exists: the token "good" or a room where the bot is seated proves it.
        const known = mine.find((bot) => bot.id === body.bot_id);
        const proved =
          body.token === "good" ||
          (known && known.rooms.some((r) => r.room === body.from_room));
        if (!proved) return json({ error: "bot not found" }, 404);
        const added: Bot = {
          id: body.bot_id,
          agent_id: `a_${++n}`,
          name: body.name.trim(),
          url: "https://bot.example.com/deco",
          created_by: "me@example.test",
          created_at: Date.now(),
          status: "active",
          avatar_url: null,
        };
        list = [added, ...list];
        return json(added);
      }
      const made: Bot = {
        id: `bot_${++n}`,
        agent_id: `a_${n}`,
        name: body.name.trim(),
        url: body.url,
        created_by: "me@example.test",
        created_at: Date.now(),
        status: "active",
        avatar_url: null,
      };
      list = [made, ...list];
      return json({ ...made, token: `tok_${n}`, signing_secret: `sig_${n}` });
    }
    if (id && avatar) {
      const at = list.find((bot) => bot.id === id);
      if (!at) return json({ error: "bot not found" }, 404);
      const next: Bot = {
        ...at,
        avatar_url:
          method === "PUT" ? `/api/books/r/bot-avatar/${at.id}?v=${++v}` : null,
      };
      list = list.map((bot) => (bot.id === id ? next : bot));
      return json(next);
    }
    if (id && method === "DELETE") {
      if (!list.some((bot) => bot.id === id))
        return json({ error: "bot not found" }, 404);
      list = list.filter((bot) => bot.id !== id);
      return json({ ok: true });
    }
    return json({ error: "not found" }, 404);
  };
}
