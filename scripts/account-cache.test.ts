// The account's copy saved on the device (web/features/state/accountCache.ts): whose copy is used, which version, how
// old; the hint the page carries (shared/accountHint.ts); and the personal session drawing a saved /api/me before its
// first answer, then the answer replacing it.
import { describe, expect, test } from "bun:test";
import {
  ACCOUNT_COPY_THREADS,
  ACCOUNT_COPY_VERSION,
  accountRow,
  readAccountRow,
} from "../web/features/state/accountCache";
import { accountHint, readAccountHint } from "../shared/accountHint";
import { REPLICA_MAX_AGE_MS } from "../shared/replica/storage";
import { createPersonalSession } from "../web/features/state/account";
import { createOptimisticWaits } from "../web/features/waits/optimistic";
import type { HomeApi } from "../web/features/home/api";
import type { InboxThread, MeResult } from "../shared/schemas";
import type { ClientClock } from "../web/lib/client/clock";
import { get } from "svelte/store";

const me = (email: string, title = "Produto"): MeResult =>
  ({
    email,
    name: "Ana",
    books: [
      {
        id: "aaaaaaaaaaaa",
        title,
        read_id: 0,
        last_human_id: 0,
        last_agent_id: 0,
      },
    ],
    waits: [],
    counts: {},
  }) as unknown as MeResult;
const thread = (n: number) =>
  ({
    book_id: "aaaaaaaaaaaa",
    thread: `t${n}`,
    ts: n,
  }) as unknown as InboxThread;
const clock: ClientClock = {
  now: () => Date.now(),
  schedule: () => 0,
  cancel: () => {},
} as unknown as ClientClock;

describe("the saved copy's row", () => {
  const key = "0123456789abcdef0123456789abcdef";
  const row = accountRow(
    key,
    { me: me("ana@x.test"), inbox: [thread(1)] },
    1000,
  );
  test("the same account and version: used", () => {
    expect(row.v).toBe(ACCOUNT_COPY_VERSION);
    expect(readAccountRow(row, key, 2000)).toBe("use");
  });
  test("another account, another version, too old or broken: dropped", () => {
    expect(readAccountRow(row, "f".repeat(32), 2000)).toBe("drop");
    expect(
      readAccountRow({ ...row, v: ACCOUNT_COPY_VERSION + 1 }, key, 2000),
    ).toBe("drop");
    expect(readAccountRow(row, key, 1000 + REPLICA_MAX_AGE_MS + 1)).toBe(
      "drop",
    );
    expect(readAccountRow({ ...row, me: undefined }, key, 2000)).toBe("drop");
    expect(readAccountRow(null, key, 2000)).toBe("none");
  });
  test("an Inbox not read yet stays unknown, and the newest threads only are kept", () => {
    expect(
      accountRow(key, { me: me("a@x.test"), inbox: null }, 1).inbox,
    ).toBeNull();
    const many = Array.from({ length: ACCOUNT_COPY_THREADS + 5 }, (_, i) =>
      thread(i),
    );
    expect(
      accountRow(key, { me: me("a@x.test"), inbox: many }, 1).inbox,
    ).toHaveLength(ACCOUNT_COPY_THREADS);
  });
});

describe("the page's account hint", () => {
  test("a hash of the email, the same for its case; read from the cookie", async () => {
    const hint = await accountHint("Ana@X.test");
    expect(hint).toMatch(/^[0-9a-f]{32}$/);
    expect(await accountHint("ana@x.test")).toBe(hint);
    expect(await accountHint("bruno@x.test")).not.toBe(hint);
    expect(readAccountHint(`a=1; vb_acct=${hint}; b=2`)).toBe(hint);
    expect(readAccountHint("vb_acct=nothex")).toBeNull();
    expect(readAccountHint("")).toBeNull();
  });
});

describe("the personal session draws the saved /api/me before its first answer", () => {
  test("drawn at once, then the answer replaces it with no identity change", async () => {
    let answer: (value: MeResult) => void = () => {};
    const api = {
      me: () => new Promise<MeResult>((resolve) => (answer = resolve)),
    } as unknown as HomeApi;
    let changes = 0;
    const personal = createPersonalSession(api, {
      clock,
      waits: createOptimisticWaits(clock),
      onIdentityChange: () => changes++,
    });
    expect(personal.seed(me("ana@x.test", "Saved"))).toBe(true);
    expect(get(personal.state).me?.books[0]?.title).toBe("Saved");
    expect(get(personal.server)?.email).toBe("ana@x.test");
    const reading = personal.refresh();
    answer(me("ana@x.test", "Fresh"));
    await reading;
    expect(get(personal.state).me?.books[0]?.title).toBe("Fresh");
    expect(changes).toBe(0);
    // After an answer, a late copy is not drawn.
    expect(personal.seed(me("ana@x.test", "Late"))).toBe(false);
    personal.dispose();
  });
  test("an answer for another account replaces the saved one's identity", async () => {
    const api = { me: async () => me("bruno@x.test") } as unknown as HomeApi;
    let changes = 0;
    const personal = createPersonalSession(api, {
      clock,
      waits: createOptimisticWaits(clock),
      onIdentityChange: () => changes++,
    });
    personal.seed(me("ana@x.test"));
    await personal.refresh();
    expect(changes).toBe(1);
    personal.dispose();
  });
});
