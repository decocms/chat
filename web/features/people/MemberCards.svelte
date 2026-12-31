<script lang="ts">
  import { cn } from "../../lib/studio/cn";
  import MemberRow from "./MemberRow.svelte";
  import type { Panel } from "./panel.svelte";
  import type { PeopleState } from "./session";

  /** Preview option B (`?team=b`): in a wide column, one card per person in a grid; a narrow one keeps the list. */
  let {
    list,
    panel,
    view,
  }: { list: readonly string[]; panel: Panel; view: PeopleState } = $props();
</script>

<div
  data-member-grid
  class="space-y-0.5 @xl:grid @xl:grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] @xl:gap-2 @xl:space-y-0"
>
  {#each list as email (email)}<div
      data-member-card
      class={cn(
        "min-w-0 @xl:rounded-xl @xl:border @xl:border-border @xl:bg-card @xl:p-1",
        // Your own card holds your agents and their setup: the whole row.
        email === panel.props.room.me && "@xl:col-span-full",
      )}
    >
      <MemberRow {email} {panel} {view} />
    </div>{/each}
</div>
