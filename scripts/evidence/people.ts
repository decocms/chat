// What a person or their agent does outside the browser, over the public HTTP, socket and MCP routes: the seed's
// writes, and the colleagues' live actions in a scenario. All people are fixtures on example.test.
import { AsyncLocalStorage } from "node:async_hooks";
import { connectTestAgent } from "../test-agent";
import { ORIGIN, VIEWER } from "./server";

// The test agent signs in at the address that the Worker believes it has (ORIGIN: OAuth compares it). Its requests go
// to the Worker's real port.
const realPort = new AsyncLocalStorage<number>();
const directFetch = globalThis.fetch;
globalThis.fetch = Object.assign(
  (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const port = realPort.getStore();
    return directFetch(
      port && typeof input === "string" && input.startsWith(ORIGIN)
        ? `http://127.0.0.1:${port}${input.slice(ORIGIN.length)}`
        : input,
      init,
    );
  },
  { preconnect: directFetch.preconnect },
);

export const PEOPLE = {
  ana: VIEWER,
  bruno: "bruno@example.test",
  clara: "clara@example.test",
  davi: "davi@example.test",
  /** Nobody knows Eva: the seed does not, so a scenario is Eva's first visit. */
  eva: "eva@example.test",
} as const;
export type Who = keyof typeof PEOPLE;

export function person(port: number, who: Who) {
  const base = `http://127.0.0.1:${port}`;
  const headers = {
    cookie: `dev_as=${encodeURIComponent(PEOPLE[who])}`,
    origin: ORIGIN,
  };
  async function http<T = unknown>(
    path: string,
    body?: unknown,
    method = body === undefined ? "GET" : "POST",
  ): Promise<T> {
    const response = await fetch(base + path, {
      method,
      headers: { ...headers, "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok)
      throw new Error(
        `${who} ${method} ${path}: ${response.status} ${(await response.text()).slice(0, 200)}`,
      );
    return response.json() as Promise<T>;
  }
  return {
    http,
    /** Posts in a thread ("main" by default) and gives the message's id. */
    say: async (
      room: string,
      text: string,
      more: { thread?: string; files?: string[]; reply_to?: number } = {},
    ) =>
      (
        await http<{ id: number }>(`/api/books/${room}/post`, {
          thread: "main",
          text,
          ...more,
        })
      ).id,
    upload: async (
      room: string,
      name: string,
      type: string,
      body: string | Uint8Array<ArrayBuffer>,
    ) => {
      const response = await fetch(`${base}/api/books/${room}/files`, {
        method: "POST",
        headers: {
          ...headers,
          "content-type": type,
          "x-filename": encodeURIComponent(name),
        },
        body,
      });
      if (!response.ok)
        throw new Error(
          `${who} upload ${name}: ${response.status} ${await response.text()}`,
        );
      return (await response.json()) as { id: string };
    },
    /** Room commands (shared/commands.ts) over the room's socket, one after the other. */
    commands: async (
      room: string,
      list: ({ t: string } & Record<string, unknown>)[],
    ) => {
      const socket = new WebSocket(`ws://127.0.0.1:${port}/ws/${room}`, {
        headers,
      } as unknown as string[]);
      await new Promise((open, fail) => {
        socket.onopen = open;
        socket.onerror = () => fail(new Error(`${who}: no socket to ${room}`));
      });
      for (const [index, { t, ...params }] of list.entries()) {
        const id = `evidence-${index}`;
        await new Promise<void>((done, fail) => {
          const listen = (event: MessageEvent) => {
            const frame = JSON.parse(String(event.data)) as {
              id?: string;
              error?: { message: string };
            };
            if (frame.id !== id) return;
            socket.removeEventListener("message", listen);
            if (frame.error) fail(new Error(`${t}: ${frame.error.message}`));
            else done();
          };
          socket.addEventListener("message", listen);
          socket.send(
            JSON.stringify({ jsonrpc: "2.0", id, method: t, params }),
          );
        });
      }
      socket.close();
    },
    /** A channel bot speaks with its own token (src/channelBot.ts). */
    bot: async (
      bot: { id: string; token: string },
      path: string,
      body: object,
    ) => {
      const response = await fetch(`${base}/bot/${bot.id}/rooms/${path}`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${bot.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`The bot, ${path}: ${response.status}`);
    },
    /** This person's test agent, over a real OAuth grant and MCP. */
    agent: async (client = "Claude Code") => {
      const call = await realPort.run(port, () =>
        connectTestAgent(ORIGIN, PEOPLE[who], client),
      );
      // A refused call must stop the run: the world would lack a part, on both sides, and nobody would see it.
      const tool = async (name: string, args: object) => {
        const answer = (await realPort.run(port, () => call(name, args))) as {
          ok?: boolean;
          error?: string;
        };
        // An expired token answers with nothing at all.
        if (
          !Object.keys(answer ?? {}).length ||
          answer.ok === false ||
          answer.error
        )
          throw new Error(
            `${who}'s agent, ${name}: ${JSON.stringify(answer).slice(0, 400)}`,
          );
        return answer;
      };
      return Object.assign(tool, {
        switchOn: (room: string) =>
          realPort.run(port, () => call.switchOn(room)),
      });
    },
  };
}
