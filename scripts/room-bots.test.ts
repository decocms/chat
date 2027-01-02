/** The bots of a room without a page (web/features/hooks/bots): what the list keeps, and what "Adicionar bot" refuses. */
import { expect, test } from "bun:test";
import { HooksFailure } from "../web/features/hooks/api";
import type { Bot, MyBot } from "../web/features/hooks/botsApi";
import { createBotAdding } from "../web/features/hooks/bots/adding.svelte";
import {
  createBotList,
  type BotsApi,
} from "../web/features/hooks/bots/list.svelte";

const bot = (id: string, more: Partial<Bot> = {}): Bot => ({
  id,
  agent_id: id,
  name: id,
  url: "https://bot.example.test",
  created_by: "ana@example.test",
  created_at: 1,
  status: "active",
  avatar_url: null,
  ...more,
});
const t = (text: string, vars?: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, key) => String(vars?.[key] ?? ""));
const forgotten: string[] = [];
function room(api: Partial<BotsApi>, mine: MyBot[] = []) {
  const list = createBotList(
    () => ({ api: api as BotsApi, t }),
    (url) => forgotten.push(url),
  );
  const adding = createBotAdding(
    () => ({
      roomId: "here",
      api: api as BotsApi,
      t,
      myBots: () => Promise.resolve(mine),
    }),
    list,
  );
  return { list, adding };
}

test("an answer that does not say `wake` keeps the switch on the screen", async () => {
  const { list } = room({
    list: () => Promise.resolve([bot("a", { wake: true }), bot("b")]),
  });
  await list.load();
  list.replace(bot("a", { name: "Novo", avatar_url: "/a.png" }));
  expect(forgotten).toEqual(["/a.png"]);
  expect(list.all?.map(({ name, wake }) => [name, wake])).toEqual([
    ["Novo", true],
    ["b", undefined],
  ]);
});

test("an install asks for a name, then for an https address, and says which @ is taken", async () => {
  const asked: string[] = [];
  const { adding } = room({
    install: (name, url) => {
      asked.push(`${name} ${url}`);
      return Promise.reject(
        new HooksFailure("handle_taken", 409, {
          error: "handle_taken",
          taken_by: "person",
          handle: "loja",
          suggestion: "loja2",
        }),
      );
    },
  });
  adding.start();
  await adding.installNew();
  expect(adding.error).toBe("Dê um nome ao bot.");
  adding.name = " Loja ";
  adding.fresh.url = "http://loja.example.test";
  await adding.installNew();
  expect(adding.error).toStartWith("Use uma URL https");
  expect(asked).toEqual([]);
  adding.fresh.url = " https://loja.example.test ";
  await adding.installNew();
  expect(asked).toEqual(["Loja https://loja.example.test"]);
  expect(adding.error).toBe("@loja já está em uso. Que tal @loja2?");
  expect(adding.busy).toBe(false);
});

test("a picture that fails does not undo the install, and the next opening starts over", async () => {
  const { list, adding } = room({
    install: () => Promise.resolve({ ...bot("a"), token: "tok" }),
    setAvatar: () => Promise.reject(new HooksFailure("no", 500)),
  });
  adding.start();
  adding.name = "Loja";
  adding.fresh.url = "https://loja.example.test";
  adding.choosePicture(new File(["x"], "a.png", { type: "image/png" }));
  await adding.installNew();
  expect(adding.made?.token).toBe("tok");
  expect(adding.pictureFailed).toBe(true);
  expect(list.all?.map(({ id }) => id)).toEqual(["a"]);
  adding.start();
  expect(adding.made).toBeNull();
  expect(adding.fresh.image).toBeNull();
  expect(adding.pictureFailed).toBe(false);
});

test("a bot that you have is proved by another room of yours, and one that is here is not offered", async () => {
  const sent: unknown[] = [];
  const rooms = (...ids: string[]) =>
    ids.map((id) => ({ room: id, title: id, status: "active" as const }));
  const mine = [
    { id: "here", name: "Aqui", avatar_url: null, rooms: rooms("here") },
    { id: "z", name: "Zé", avatar_url: null, rooms: rooms("here", "other") },
  ];
  const { list, adding } = room(
    {
      list: () => Promise.resolve([bot("here")]),
      installExisting: (name, proof) => {
        sent.push([name, proof]);
        return Promise.resolve(bot("z"));
      },
    },
    mine,
  );
  await list.load();
  adding.start();
  await adding.showKnown();
  expect(adding.known.addable.map(({ id }) => id)).toEqual(["z"]);
  await adding.installKnown();
  expect(adding.error).toBe("Escolha um bot.");
  adding.choose(mine[1]!);
  await adding.installKnown();
  expect(sent).toEqual([["Zé", { bot_id: "z", from_room: "other" }]]);
  expect(adding.open).toBe(false);
  expect(list.all?.map(({ id }) => id)).toEqual(["z", "here"]);
});
