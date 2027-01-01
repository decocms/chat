<script lang="ts">
  import Heading from "../../../lib/ui/Heading.svelte";
  import { agentText } from "../copy";
  import type { grantGroups } from "../model";
  import type { AgentFormatting } from "../types";
  import GrantRow from "./GrantRow.svelte";
  /** One card: a header row per client, then one row per connection (check to remove). */
  let {
    groups,
    selected,
    vb,
    lang,
    onpick,
  }: {
    groups: ReturnType<typeof grantGroups>;
    selected: readonly string[];
    vb: AgentFormatting;
    lang: "pt" | "en";
    onpick: (id: string, checked: boolean) => void;
  } = $props();
</script>

<div
  class="overflow-hidden rounded-xl border border-border bg-card divide-y divide-border"
  aria-label={agentText(lang, "connectedTitle")}
  role="group"
>
  {#each groups as group (group.client)}<section class="divide-y divide-border">
      <Heading
        level={3}
        class="m-0 flex items-center justify-between bg-muted/40 px-4 py-2.5 font-sans text-sm font-semibold"
        >{group.client}<span class="text-xs font-normal text-muted-foreground"
          >{group.rows.length}</span
        ></Heading
      >{#each group.rows as { grant } (grant.id)}<GrantRow
          {grant}
          {vb}
          {lang}
          picked={selected.includes(grant.id)}
          {onpick}
        />{/each}
    </section>{/each}
</div>
