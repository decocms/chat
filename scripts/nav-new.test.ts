import { describe, expect, test } from "bun:test";
import type { MeResult } from "../shared/schemas";
import { get } from "svelte/store";
import { findPeople } from "../web/features/app-navigation/message/people";
import {
  carryText,
  keepDraft,
  LAUNCHER_THREAD,
  launcherDrafts,
  rememberedRoom,
} from "../web/features/app-navigation/newThreadLauncher";

const person = (name: string) => ({
  email: `${name.toLowerCase()}@x.co`,
  name,
  avatar: null,
  rooms: ["Sala"],
});
const me = {
  email: "eu@x.co",
  people: [person("Ana"), person("Bia")],
  friends: [],
} as unknown as MeResult;

describe("who a new message is for", () => {
  test("the people of your rooms that match", () => {
    expect(findPeople(me, "an", []).people.map((one) => one.name)).toEqual([
      "Ana",
    ]);
  });
  test("an email outside your rooms gets a request; yours and a known one do not", () => {
    expect(findPeople(me, " Novo@Y.co ", []).stranger).toBe("novo@y.co");
    expect(findPeople(me, "eu@x.co", []).stranger).toBeNull();
    expect(findPeople(me, "ana@x.co", []).stranger).toBeNull();
    expect(findPeople(me, "novo", []).stranger).toBeNull();
  });
  test("while you pick a group: no request, and nobody twice", () => {
    const picked = [person("Ana")];
    expect(findPeople(me, "novo@y.co", picked).stranger).toBeNull();
    expect(findPeople(me, "", picked).people.map((one) => one.name)).toEqual([
      "Bia",
    ]);
  });
});

describe("the draft of Nova thread", () => {
  const draft = (roomId: string) =>
    launcherDrafts.entry({
      account: me.email,
      roomId,
      thread: LAUNCHER_THREAD,
    });
  const text = (roomId: string) => get(draft(roomId).state).text;

  test("the text goes with you to the next room", () => {
    draft("one").edit("oi");
    carryText(me.email, "one", "two");
    expect([text("one"), text("two")]).toEqual(["", "oi"]);
  });
  test("a room with its own text keeps it", () => {
    draft("three").edit("dela");
    carryText(me.email, "two", "three");
    expect([text("two"), text("three")]).toEqual(["oi", "dela"]);
  });
  test("closed with text, it comes back on that room; without, it does not", () => {
    keepDraft(me.email, "two");
    expect(rememberedRoom()).toBe("two");
    keepDraft(me.email, "one");
    expect(rememberedRoom()).toBeNull();
  });
});
