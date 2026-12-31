// End-to-end check of a channel bot that wakes agents by role (`mention` in `POST /bot/<id>/rooms/<room>/post`) against
// a local `bun run dev` (DEV_EMAIL set): off by default, a member's switch, only the field, the hourly cap, a retry.
//   bun scripts/bot-wake-check.ts [http://127.0.0.1:8797]
import { TEST_EMAIL_DOMAIN } from "../shared/testPeople";
import { HOOK_WAKE_PER_HOUR } from "../shared/webhookBot";

const BASE = process.argv[2] ?? "http://127.0.0.1:8797";
let failures = 0;
const check = (ok: unknown, what: string) => {
  console.log(`${ok ? "✓" : "✗"} ${what}`);
  if (!ok) failures++;
};

const as = (who: string) => ({
  cookie: `dev_as=${encodeURIComponent(`${who}@${TEST_EMAIL_DOMAIN}`)}`,
});
const send = (who: string, method: string, path: string, body?: unknown) =>
  fetch(`${BASE}${path}`, {
    method,
    headers: { ...as(who), "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const json = async <T>(r: Response | Promise<Response>) =>
  (await (await r).json()) as T;

// Bot handles are unique: a run's own name.
const run = crypto.randomUUID().slice(0, 6);
const { id: room } = await json<{ id: string }>(
  send("ana", "POST", "/api/books", { title: "Bot wake" }),
);
const uploaded = await fetch(`${BASE}/api/books/${room}/files`, {
  method: "POST",
  headers: {
    ...as("ana"),
    "content-type": "text/markdown",
    "x-filename": encodeURIComponent("agents/analista.md"),
  },
  body: "---\nname: analista\n---\nInvestigue o relatório.\n",
});
check(uploaded.ok, `the role file is in the room (${uploaded.status})`);

const bot = await json<{ id: string; token: string }>(
  send("ana", "POST", `/api/books/${room}/bots`, {
    name: `Report bot ${run}`,
    url: "https://bot.example.com/deco",
  }),
);
type Posted = {
  ok?: boolean;
  id?: number;
  woke?: boolean;
  repeat?: boolean;
  mentioned?: string[];
  unknown_mentions?: string[];
  error?: string;
};
const post = async (body: Record<string, unknown>) => {
  const r = await fetch(`${BASE}/bot/${bot.id}/rooms/${room}/post`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${bot.token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
  return { status: r.status, ...(await json<Posted>(r)) };
};
const wake = (who: string, on: unknown) =>
  send(who, "PATCH", `/api/books/${room}/bots/${bot.id}`, { wake: on });
const listed = async () =>
  (
    await json<{ bots: { id: string; wake?: boolean }[] }>(
      send("ana", "GET", `/api/books/${room}/bots`),
    )
  ).bots.find((b) => b.id === bot.id)?.wake;

// Off when the bot is added: the line is posted and wakes no one.
check((await listed()) === false, "a new bot may not wake agents");
const off = await post({ text: "relatório", mention: ["analista"] });
check(
  off.ok && off.woke === false && off.mentioned?.[0] === "analista",
  `with the switch off, a mention wakes no one (${JSON.stringify(off)})`,
);

// Only a member turns it on.
check((await wake("bia", true)).status === 403, "not a member: 403");
check((await wake("ana", "yes")).status === 400, "not a boolean: 400");
check((await wake("ana", true)).ok, "a member turns it on");
check((await listed()) === true, "the list says that it is on");

// Only the field wakes, never an "@" in the text.
const text = await post({ text: "@analista olha isto" });
check(text.ok && text.woke === undefined, `an "@" in the text wakes no one`);
const key = `wake-${run}`;
const on = await post({ text: "dia 1", mention: ["analista"], client_id: key });
check(on.ok && on.woke === true, `a mention wakes (${JSON.stringify(on)})`);
const retry = await post({
  text: "dia 1",
  mention: ["analista"],
  client_id: key,
});
check(
  retry.repeat === true && retry.id === on.id && !retry.woke,
  "a retry is the same line and wakes no one again",
);
const unknown = await post({ text: "oi", mention: ["nao-existe"] });
check(
  unknown.woke === false && unknown.unknown_mentions?.[0] === "nao-existe",
  "an unknown role wakes no one and is listed",
);
check(
  (await post({ text: "oi", mention: ["Not A Role"] })).status === 400,
  "a name that no role can have: 400",
);

// The cap: one wake is spent above.
let woke = 1;
for (let i = 0; i < HOOK_WAKE_PER_HOUR; i++)
  if ((await post({ text: `volta ${i}`, mention: ["analista"] })).woke) woke++;
check(
  woke === HOOK_WAKE_PER_HOUR,
  `at most ${HOOK_WAKE_PER_HOUR} wakes an hour, the next line is only posted (${woke})`,
);

check((await wake("ana", false)).ok, "a member turns it off");
check((await listed()) === false, "the list says that it is off");

console.log(failures ? `\n${failures} failed` : "\nall ok");
process.exit(failures ? 1 : 0);
