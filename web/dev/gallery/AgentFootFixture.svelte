<script lang="ts">
  import { writable } from "svelte/store";
  import type { ComponentProps } from "svelte";
  import AgentFoot from "../../features/agents/AgentFoot.svelte";
  import type { AgentsResult } from "../../../shared/schemas";
  /** "Your agents" loading, then loaded with every face kind (working, on, off, a cloud sandbox): the browser check
   *  (scripts/room-layout-browser.ts) measures each face against the others and the skeleton's. */
  const row = (
    id: string,
    kind: "claude" | "codex" | "opencode",
    on: boolean,
    working = false,
  ) => ({
    id,
    name: id,
    kind,
    machine: "m1",
    machine_name: "Mac",
    managed: false,
    online: true,
    on,
    listening: on,
    working,
  });
  const mine = [
    row("claude", "claude", true, true),
    row("codex", "codex", true),
    row("opencode", "opencode", false),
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
  const state = writable<{
    data: AgentsResult | null;
    now: number;
    askedAt: number;
    hasAgent: boolean;
  }>({ data: null, now: 0, askedAt: 0, hasAgent: true });
  const owner = {
    account: "me@example.com",
    roomId: "room1",
    current: () => true,
    state,
  } as unknown as ComponentProps<typeof AgentFoot>["owner"];
</script>

<div data-agent-foot-probe class="w-72 bg-sidebar p-2">
  <button
    type="button"
    onclick={() => state.update((s) => ({ ...s, data: loaded }))}
    >Load agents</button
  >
  <AgentFoot {owner} lang="en" origin="https://example.com" onopen={() => {}} />
</div>
