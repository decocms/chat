// The D1 audit of name collisions that exist today (refs plan PR 3, shared/refs/collide.ts): for each room, the agents
// whose full form `<handle>-<agent>` is a member's @handle (check 1) or another agent's full form (check 2). Read only.
// This repository and its logs are public: it prints counts, never a name, email or room.
//   bun scripts/refs-collision-audit.ts            (needs a wrangler login or CLOUDFLARE_API_TOKEN)
import { execFileSync } from "node:child_process";
import { roomClashes, type NamesRoom } from "../shared/refs";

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

const people = d1<{ book_id: string; email: string; handle: string | null }>(
  `SELECT m.book_id, m.email, u.handle FROM members m LEFT JOIN users u ON u.email = m.email`,
);
const agents = d1<{ book_id: string; id: string; email: string; name: string }>(
  `SELECT book_id, id, email, name FROM room_agents`,
);
const rooms = new Map<string, NamesRoom>();
const room = (id: string) =>
  rooms.get(id) ?? rooms.set(id, { people: [], agents: [] }).get(id)!;
for (const p of people)
  room(p.book_id).people.push({ email: p.email, handle: p.handle });
for (const a of agents)
  room(a.book_id).agents.push({ id: a.id, email: a.email, name: a.name });

let withClash = 0,
  person = 0,
  agent = 0;
for (const r of rooms.values()) {
  const c = roomClashes(r);
  if (c.length) withClash++;
  for (const x of c) "person" in x.with ? person++ : agent++;
}
const out = {
  rooms: rooms.size,
  members: people.length,
  agents: agents.length,
  rooms_with_clash: withClash,
  clash_person: person,
  clash_agent: agent,
};
console.log(JSON.stringify(out, null, 2));
