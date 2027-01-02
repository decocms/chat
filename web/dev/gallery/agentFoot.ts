import type { ComponentProps } from "svelte";
import type { AgentsResult } from "../../../shared/schemas";
import type AgentFoot from "../../features/agents/AgentFoot.svelte";
import { createCell } from "../../lib/cell.svelte";

const row = (
  id: string,
  kind: "claude" | "codex" | "opencode",
  on: boolean,
  working = false,
  week = 0,
) => ({
  id,
  name: id,
  kind,
  machine: "m1",
  machine_name: "Mac",
  managed: true,
  online: true,
  on,
  listening: on && !working,
  working,
  ...(week && {
    usage: {
      seven_day: { pct: week, resets_at: Date.now() / 1000 + 200_000 },
      at: Date.now(),
    },
  }),
});
const mine = [
  row("claude", "claude", true, true, 32),
  row("codex", "codex", true, false, 94),
  row("opencode", "opencode", false, false, 18),
];
const loaded: AgentsResult = {
  claude_on: true,
  sandboxes: [],
  agents: [],
  machines: [
    {
      id: "sb_1",
      name: "cloud",
      kind: "sandbox",
      online: true,
      seen_at: 0,
      on: true,
    },
  ],
  mine,
  callable: [
    ...mine.map((p) => ({
      id: p.id,
      name: p.name,
      email: "me@example.com",
      source: "agent" as const,
      kind: p.kind,
      machine: p.machine,
      process: null,
      on: p.on,
      listening: p.listening,
      context: null,
    })),
    {
      id: "sb_1",
      name: "cloud",
      email: "me@example.com",
      source: "sandbox" as const,
      kind: "claude",
      machine: "sb_1",
      process: null,
      on: true,
      listening: true,
      context: null,
    },
  ],
};
const COMPUTERS: NonNullable<AgentsResult["machines"]> = [
  {
    id: "m1",
    name: "bugmac",
    kind: "herdr-app",
    online: true,
    seen_at: 0,
    on: true,
    kinds: { claude: "2.1.4", codex: "0.71.0" },
  },
  {
    id: "m2",
    name: "BugMachine",
    kind: "herdr-app",
    online: true,
    seen_at: 0,
    on: true,
    kinds: { claude: "2.1.4", codex: "0.71.0" },
  },
  {
    id: "m3",
    name: "old-macbook",
    kind: "herdr-app",
    online: false,
    seen_at: 0,
    on: true,
    kinds: { claude: "2.0.0" },
  },
];

/** The agents of a person, with no server: they load, unload and arrive when the page says so. */
export function agentFoot(some: boolean, computers: boolean) {
  const start: AgentsResult = {
    ...(some ? loaded : { ...loaded, mine: [], callable: [], machines: [] }),
    machines: [
      ...((some && loaded.machines) || []),
      ...(computers ? COMPUTERS : []),
    ],
  };
  const state = createCell<{
    data: AgentsResult | null;
    now: number;
    askedAt: number;
    hasAgent: boolean;
  }>({ data: null, now: 0, askedAt: 0, hasAgent: true });
  const change = (next: (data: AgentsResult) => AgentsResult) =>
    state.update((s) => ({ ...s, data: s.data && next(s.data) }));
  let names = 0;
  function arrive(kind: "claude" | "codex", name: string, machine: string) {
    const p = {
      ...row(`new${++names}`, kind, true),
      name,
      machine,
      machine_name: machine === "m2" ? "BugMachine" : "bugmac",
    };
    change((data) => ({
      ...data,
      mine: [...(data.mine ?? []), p],
      callable: [
        ...(data.callable ?? []),
        {
          id: p.id,
          name,
          email: "me@example.com",
          source: "agent" as const,
          kind,
          machine,
          process: null,
          on: true,
          listening: true,
          context: null,
        },
      ],
    }));
  }
  const owner = {
    account: "me@example.com",
    roomId: "aaaaaaaaaaaa",
    current: () => true,
    state,
    /** The first try is refused as a name in use (409), as when another person has it. */
    async addAgent(a: { machine: string; kind: "claude"; name: string }) {
      await new Promise((done) => setTimeout(done, 400));
      if (a.name === "claude") return 409;
      arrive(a.kind, a.name, a.machine);
      return null;
    },
    async removeAgent(id: string) {
      change((data) => ({
        ...data,
        mine: data.mine?.filter((p) => p.id !== id),
        callable: data.callable?.filter((p) => p.id !== id),
      }));
      return null;
    },
  } as unknown as ComponentProps<typeof AgentFoot>["owner"];
  const show = (data: AgentsResult | null) =>
    state.update((s) => ({ ...s, data }));
  return {
    owner,
    load: () => show(start),
    unload: () => show(null),
    arrive: () => arrive("claude", "by-hand", "m2"),
  };
}
