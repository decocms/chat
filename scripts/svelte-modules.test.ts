// The preload of `bun test` (scripts/svelte-modules.ts) compiles our rune modules as the app's build does.
import { expect, test } from "bun:test";
import { flush } from "svelte/internal/client";
import { createFollowers } from "./fixtures/follows.svelte";

test("a bare `void value;` is what an effect and a derived value follow", () => {
  const followers = createFollowers();
  flush();
  expect(followers.counts()).toEqual({ effects: 1, computed: 1 });
  followers.change();
  flush();
  expect(followers.counts()).toEqual({ effects: 2, computed: 2 });
  followers.stop();
});
