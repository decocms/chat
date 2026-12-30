import { z } from "zod";
import { client, coded } from "../../lib/client/api";
import type { FetchLike } from "../../app/transport";
import {
  Bot,
  BotsResult,
  HandleTaken,
  InstalledBot,
  MyBotsResult,
  type MyBot,
} from "../../../shared/schemas";
import { BOT_ID_TOKEN, botIdInAuthority } from "../../../shared/channelBot";
import { HooksFailure } from "./api";

export type { Bot, InstalledBot, MyBot };

/** A bot URL the server would accept: https on port 443. Checked here to say it kindly; the server checks it again. */
export const botUrlProblem = (raw: string): boolean => {
  try {
    // {bot_id} is filled in by the server: check the URL as it will be, and never in the host.
    if (botIdInAuthority(raw)) return true;
    const url = new URL(
      raw.trim().replaceAll(BOT_ID_TOKEN, "0123456789abcdef"),
    );
    return url.protocol !== "https:" || (url.port !== "" && url.port !== "443");
  } catch {
    return true;
  }
};

/** The typed routes of a room's channel bots (src/api.ts). Install answers once with the token and the signing secret. */
export function createBotsApi(roomId: string, fetcher?: FetchLike) {
  const bots = client("/", fetcher).api.books[":id"].bots;
  const room = { id: encodeURIComponent(roomId) };
  type Answer = { ok: boolean; status: number; json(): Promise<unknown> };
  async function read<T>(
    response: Answer,
    schema: { parse(value: unknown): T },
  ): Promise<T> {
    const value: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = z.object({ error: z.string() }).safeParse(value);
      const taken = HandleTaken.safeParse(value);
      throw coded(
        new HooksFailure(
          error.success ? error.data.error : `HTTP ${response.status}`,
          response.status,
          taken.success ? taken.data : undefined,
        ),
        value,
        response.status,
      );
    }
    return schema.parse(value);
  }
  const init = { init: { cache: "no-store" as const } };
  return {
    list: async () =>
      (await read(await bots.$get({ param: room }, init), BotsResult)).bots,
    install: async (name: string, url: string) =>
      read(
        await bots.$post({ param: room, json: { name, url } }, init),
        InstalledBot,
      ),
    /** One more room for a bot that exists: by a room of yours where it is seated, or by its token. */
    installExisting: async (
      name: string,
      proof:
        | { bot_id: string; from_room: string }
        | { bot_id: string; token: string },
    ) =>
      read(
        await bots.$post({ param: room, json: { name, ...proof } }, init),
        InstalledBot,
      ),
    /** The bot's picture in this room: raw bytes with their own content-type, like a webhook's (same limits). */
    setAvatar: async (botId: string, file: Blob) =>
      read(
        await bots[":botId"].avatar.$put(
          { param: { ...room, botId: encodeURIComponent(botId) } },
          { init: { body: file, headers: { "content-type": file.type } } },
        ),
        Bot,
      ),
    clearAvatar: async (botId: string) =>
      read(
        await bots[":botId"].avatar.$delete(
          { param: { ...room, botId: encodeURIComponent(botId) } },
          init,
        ),
        Bot,
      ),
    /** Whether the bot may wake, in this room, the agents of the roles that its posts mention. */
    setWake: async (botId: string, wake: boolean) =>
      read(
        await bots[":botId"].$patch(
          {
            param: { ...room, botId: encodeURIComponent(botId) },
            json: { wake },
          },
          init,
        ),
        Bot,
      ),
    remove: async (botId: string) => {
      await read(
        await bots[":botId"].$delete(
          { param: { ...room, botId: encodeURIComponent(botId) } },
          init,
        ),
        z.unknown(),
      );
    },
  };
}

/** The bots you have a seat in, in any of your rooms (GET /api/me/bots): the picker of "Bot existente". */
export const listMyBots = async (fetcher?: FetchLike): Promise<MyBot[]> => {
  const response = await client("/", fetcher).api.me.bots.$get(
    {},
    { init: { cache: "no-store" } },
  );
  if (!response.ok)
    throw new HooksFailure(`HTTP ${response.status}`, response.status);
  return MyBotsResult.parse(await response.json()).bots;
};
