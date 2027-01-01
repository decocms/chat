<script lang="ts">
  import AgentFoot from "../../features/agents/AgentFoot.svelte";
  import { agentFoot } from "./agentFoot";
  import { noop } from "./fixture";
  /** "Your agents" loading, then loaded with every face kind (working, on, off, a cloud sandbox): the browser check
   *  (scripts/room-layout-browser.ts) measures each face against the others and the skeleton's, and that "Adicionar
   *  agent" stays in one place while the list changes. Adding works: a colleague of nobody, no server. */
  /** `?agents=0`: none yet. `?computers=0`: no computer on (the dialog opens on the prompt). `?phone`: the top bar's
   *  marks. `?lang=pt`. */
  const q = new URLSearchParams(location.search);
  const lang = q.get("lang") === "pt" ? "pt" : "en";
  const page = agentFoot(q.get("agents") !== "0", q.get("computers") !== "0");
</script>

<div class="flex h-dvh flex-col bg-sidebar">
  <div class="flex gap-2 p-2">
    <button type="button" onclick={page.load}>Load agents</button>
    <button type="button" onclick={page.unload}>Unload</button>
    <button type="button" onclick={page.arrive}>Arrive</button>
  </div>
  <!-- At the foot of a full-height column, as in the room's sidebar. -->
  <div data-agent-foot-probe class="mt-auto w-72 p-2">
    <AgentFoot
      owner={page.owner}
      {lang}
      origin="https://chat.decocms.com"
      onopen={noop}
      phone={q.has("phone")}
      faces={q.has("phone")}
    />
  </div>
</div>
