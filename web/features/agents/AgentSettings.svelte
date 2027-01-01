<script lang="ts">
  import { untrack } from "svelte";
  import type { AgentSettingsProps } from "./types";
  import { grantGroups } from "./model";
  import { agentText } from "./copy";
  import Button from "../../lib/studio/Button.svelte";
  import ConfirmDialog from "../../lib/components/ConfirmDialog.svelte";
  import GrantActions from "./settings/GrantActions.svelte";
  import GrantList from "./settings/GrantList.svelte";
  import { createGrantSelection } from "./settings/selection.svelte";
  import SetupInstructions from "./SetupInstructions.svelte";
  let {
    owner,
    origin,
    vb,
    lang = "pt",
    email = "",
  }: AgentSettingsProps = $props();
  const store = untrack(() => owner.state);
  const view = $derived($store);
  const text = (key: Parameters<typeof agentText>[1]) => agentText(lang, key);
  const grouped = () =>
    view.grants ? grantGroups(view.grants, Date.now()) : [];
  const groups = $derived(grouped());
  const selection = createGrantSelection(
    () => owner,
    () => view,
    () => groups,
  );
  const refresh = () => void owner.refresh();
  const watch = () => owner.watch();
  $effect(() => untrack(watch));
</script>

<section
  data-agent-settings
  class="space-y-3 font-sans text-sm tracking-normal [font-variation-settings:normal] text-foreground"
>
  {#if !view.grants && view.loading}<p
      role="status"
      class="m-0 text-muted-foreground"
    >
      {text("loading")}
    </p>{/if}
  {#if view.readError}<div role="alert" class="space-y-2 text-destructive-text">
      <p class="m-0">{text("readFailed")}</p>
      <Button variant="outline" onclick={refresh}>{text("retry")}</Button>
    </div>{/if}
  {#if view.grants?.agents.length}
    <GrantList
      {groups}
      selected={selection.selected}
      {vb}
      {lang}
      onpick={selection.pick}
    />
    <GrantActions
      {selection}
      {lang}
      loading={view.loading}
      onrefresh={refresh}
    />
  {:else if view.grants}<SetupInstructions
      {origin}
      {email}
      {lang}
      current={owner.current}
    />{/if}
  {#if view.phase === "error"}<p role="alert" class="m-0 text-destructive-text">
      {text("revokeFailed")}
    </p>{/if}
  {#if view.phase === "unconfirmed"}<div
      role="status"
      class="space-y-2 text-muted-foreground"
    >
      <p class="m-0">{text("unconfirmed")}</p>
      <Button variant="outline" onclick={selection.review}
        >{text("reviewed")}</Button
      >
    </div>{/if}
</section>
<ConfirmDialog
  bind:open={selection.asking}
  title={text("revokeTitle")}
  description={text("revokeBody")}
  confirmLabel={`${text("revoke")} (${selection.asked})`}
  cancelLabel={text("cancel")}
  busy={view.phase === "pending"}
  confirmDisabled={!selection.confirmable}
  error={view.phase === "error" ? text("revokeFailed") : ""}
  onconfirm={selection.revoke}
/>
