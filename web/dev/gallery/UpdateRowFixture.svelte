<script lang="ts">
  import AgentAddRow from "../../features/agents/AgentAddRow.svelte";
  import UpdateRow from "../../features/user-center/UpdateRow.svelte";
  import UserCenter from "../../features/user-center/UserCenter.svelte";
  import { noop } from "./fixture";
  // The new version's row in the user center: at the foot of a sidebar and, with `&phone`, on top of the phone's list
  // (`dev/gallery.html?probe=update-row&theme=dark&lang=en`). `&notes=0`: a release with no notes. An update does not
  // reload here, `data-updates` counts it (scripts/room-layout-browser.ts).
  const q = new URLSearchParams(location.search),
    lang = q.get("lang") === "en" ? "en" : "pt";
  document.documentElement.dataset.theme =
    q.get("theme") === "dark" ? "dark" : "light";
  const note = {
    version: "1.11.222",
    pt: ["Links de sala abrem no app"],
    en: ["Room links open in the app"],
  };
  const load = window.fetch.bind(window);
  window.fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input instanceof Request ? input.url : input).includes("/auth/app")
        ? Response.json({
            version: note.version,
            tag: `v${note.version}`,
            assets: {},
            notes: q.get("notes") === "0" ? [] : [note],
          })
        : load(input, init),
    window.fetch,
  );
  let updates = $state(0);
  const count = () => {
    updates++;
  };
</script>

{#snippet row()}<UpdateRow {lang} onreload={count} />{/snippet}

<div data-update-row-probe data-updates={updates} class="h-dvh bg-sidebar p-2">
  {#if q.has("phone")}<UserCenter phone>{@render row()}</UserCenter
    >{:else}<aside
      class="flex h-full w-room-sidebar flex-col overflow-hidden rounded-xl border border-border bg-background p-2 text-sidebar-foreground"
    >
      <UserCenter
        >{@render row()}<AgentAddRow {lang} onclick={noop} /></UserCenter
      >
    </aside>{/if}
</div>
