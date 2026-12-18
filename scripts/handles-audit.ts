// The audit of @handle collisions in production D1 (src/handles.ts, one namespace for people and channel bots). Read
// only: it never writes D1. This repository and its logs are public: by default it prints counts, never a name, an
// email, a room or an id.
//   bun scripts/handles-audit.ts          the counts (needs a wrangler login or CLOUDFLARE_API_TOKEN)
//   bun scripts/handles-audit.ts --plan   also prints, to your terminal only, the SQL of the one-off rename: each channel
//                                         bot whose @handle a person has becomes `<name>-bot`. A human reads it and
//                                         runs it (AGENTS.md: production data changes need a human). Never commit it,
//                                         never paste it in a public place.
import { execFileSync } from "node:child_process";
import { channelBotId } from "../shared/channelBot";
import { handleKey, reservedHandle } from "../shared/mention";
import { roomClashes, type NamesRoom } from "../shared/refs";
import { withSuffix } from "../src/handles";

const d1 = <T>(sql: string): T[] =>
  JSON.parse(
    execFileSync(
      "bunx",
      [
        "wrangler",
        "d1",
        "execute",
        "chat",
        "--remote",
        "--json",
        "--command",
        sql,
      ],
      {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        maxBuffer: 1 << 28,
      },
    ),
  )[0].results;
const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

const users = d1<{ email: string; handle: string | null }>(
  `SELECT email, handle FROM users`,
);
const bots = d1<{ email: string; book_id: string; name: string }>(
  `SELECT email, book_id, name FROM room_agents WHERE kind = 'channel' AND removed_at IS NULL`,
);
// Empty before the deploy that makes the table.
let rows: { key: string; handle: string; kind: string; owner: string }[] = [];
try {
  rows = d1(
    `SELECT key, handle, kind, owner FROM handles WHERE kind != 'hold'`,
  );
} catch {}
const people = d1<{ book_id: string; email: string; handle: string | null }>(
  `SELECT m.book_id, m.email, u.handle FROM members m LEFT JOIN users u ON u.email = m.email`,
);
const agents = d1<{ book_id: string; id: string; email: string; name: string }>(
  `SELECT book_id, id, email, name FROM room_agents WHERE removed_at IS NULL`,
);

// A person's key: their handle, else (no handle yet) their email's local part, as ownerHandle reads them.
const personKey = new Map<string, string>();
for (const u of users) {
  const key = handleKey(u.handle || u.email.split("@")[0] || "");
  if (key && !personKey.has(key)) personKey.set(key, u.email);
}
const botNames = new Map<string, Set<string>>();
for (const b of bots)
  if (channelBotId(b.email))
    (
      botNames.get(b.email) ?? botNames.set(b.email, new Set()).get(b.email)!
    ).add(b.name);

// a) A channel bot whose name is a person's key (the case this change is for).
const personBot = [...botNames].filter(([, names]) =>
  [...names].some((n) => personKey.has(handleKey(n))),
);
// b) Two bots with one name.
const byName = new Map<string, Set<string>>();
for (const [email, names] of botNames)
  for (const n of names)
    (
      byName.get(handleKey(n)) ??
      byName.set(handleKey(n), new Set()).get(handleKey(n))!
    ).add(email);
const sharedName = [...byName.values()].filter((s) => s.size > 1).length;
// c) One bot with more than one name across its rooms.
const manyNames = [...botNames.values()].filter((s) => s.size > 1).length;
// d) People whose handle is reserved now (they keep it; listed for a decision).
const reserved = users.filter(
  (u) => u.handle && reservedHandle(u.handle),
).length;
// e) People whose handles share a key (`dex.silva` and `dex-silva`).
const keys = new Map<string, number>();
for (const u of users)
  if (u.handle)
    keys.set(handleKey(u.handle), (keys.get(handleKey(u.handle)) ?? 0) + 1);
const sharedKey = [...keys.values()].filter((n) => n > 1).length;
// f) Rooms where a tag reads as two things (a bot or agent vs a member, or two of them): shared/refs/collide.ts.
const rooms = new Map<string, NamesRoom>();
const room = (id: string) =>
  rooms.get(id) ?? rooms.set(id, { people: [], agents: [] }).get(id)!;
for (const p of people)
  room(p.book_id).people.push({ email: p.email, handle: p.handle });
for (const a of agents)
  room(a.book_id).agents.push({ id: a.id, email: a.email, name: a.name });
let roomsWithClash = 0;
for (const r of rooms.values()) if (roomClashes(r).length) roomsWithClash++;
// g) People with no handle yet; h) the namespace after the deploy's backfill.
const noHandle = users.filter((u) => !u.handle).length;
const owned = new Set(rows.map((r) => `${r.kind}:${r.owner}`));
const personNoRow = users.filter(
  (u) => u.handle && !owned.has(`person:${u.email}`),
).length;
const botNoRow = [...botNames.keys()].filter(
  (e) => !owned.has(`bot:${e}`),
).length;

console.log(
  JSON.stringify(
    {
      bots: botNames.size,
      people: users.length,
      a_bot_named_like_a_person: personBot.length,
      b_bots_sharing_a_name: sharedName,
      c_bots_with_many_names: manyNames,
      d_people_with_a_reserved_handle: reserved,
      e_handles_sharing_a_key: sharedKey,
      f_rooms_with_a_clash: roomsWithClash,
      g_people_without_handle: noHandle,
      h_handles_rows: rows.length,
      h_people_with_handle_but_no_row: personNoRow,
      h_bots_without_row: botNoRow,
    },
    null,
    2,
  ),
);

if (process.argv.includes("--plan")) {
  // The rename, one batch per bot: a free `<name>-bot` (then -bot-2…) in the namespace, written to its row and to every
  // live seat, the old name kept in agent_names (as an agent's rename does). The person keeps their @.
  const taken = new Set([...personKey.keys(), ...rows.map((r) => r.key)]);
  const now = Date.now();
  console.log(
    "-- One-off rename of the bots whose @handle a person has. Review, then run with wrangler d1 execute.",
  );
  const seatsTo = (email: string, name: string) =>
    [
      `INSERT OR IGNORE INTO agent_names (agent_id, book_id, owner, name, at) SELECT agent_id, book_id, email, name, ${now} FROM room_agents WHERE email = ${quote(email)} AND kind = 'channel' AND removed_at IS NULL AND name != ${quote(name)};`,
      `UPDATE room_agents SET name = ${quote(name)} WHERE email = ${quote(email)} AND kind = 'channel' AND removed_at IS NULL AND name != ${quote(name)};`,
    ].join("\n");
  for (const [email, names] of personBot) {
    // It has a handle of its own already (it got `-bot` when it was installed in a room after the deploy): only its
    // older seats still have the person's name.
    const own = rows.find((r) => r.kind === "bot" && r.owner === email);
    if (own) {
      if ([...names].some((n) => n !== own.handle))
        console.log(seatsTo(email, own.handle));
      continue;
    }
    const base = handleKey([...names][0]!);
    let next = "";
    for (let i = 1; i <= 9 && !next; i++) {
      const h = withSuffix(base, i === 1 ? "-bot" : `-bot-${i}`);
      if (!taken.has(handleKey(h)) && !reservedHandle(h)) next = h;
    }
    if (!next) {
      console.log(`-- no free name for ${email}: pick one by hand`);
      continue;
    }
    taken.add(next);
    console.log(
      [
        `INSERT INTO handles (key, handle, kind, owner, created_at) VALUES (${quote(handleKey(next))}, ${quote(next)}, 'bot', ${quote(email)}, ${now});`,
        seatsTo(email, next),
      ].join("\n"),
    );
  }
}
