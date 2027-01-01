<script lang="ts">
  import { untrack } from "svelte";
  import Heading from "../../lib/ui/Heading.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import ConfirmDialog from "../../lib/components/ConfirmDialog.svelte";
  import type { SandboxSession } from "./session";
  import type { SandboxCredentials as Credentials } from "./credentials";
  import type { TerminalSession } from "./terminalSession";
  import { sandboxText, type SandboxCopyKey, type SandboxLocale } from "./copy";
  import { createCredentialForm } from "./credentialForm.svelte";
  import { createRemoval } from "./removal.svelte";
  import SandboxCredentials from "./SandboxCredentials.svelte";
  import SandboxOutcome from "./SandboxOutcome.svelte";
  import SandboxRow from "./SandboxRow.svelte";
  let {
    owner,
    credentials,
    terminal,
    lang = "pt",
  }: {
    owner: SandboxSession;
    credentials: Credentials;
    terminal: TerminalSession;
    lang?: SandboxLocale;
  } = $props();
  const ownerState = untrack(() => owner.state),
    credentialState = untrack(() => credentials.state);
  const view = $derived($ownerState);
  const saved = $derived($credentialState);
  const text = (key: SandboxCopyKey) => sandboxText(lang, key);
  const waits = (phase: string) => ["pending", "unconfirmed"].includes(phase);
  const busy = $derived(
    !owner.current() || waits(view.phase) || waits(saved.phase),
  );
  const form = createCredentialForm(() => ({
    owner,
    credentials,
    data: view.data,
    busy,
    text,
  }));
  const removal = createRemoval(() => ({
    owner,
    credentials,
    data: view.data,
    saved,
    busy,
  }));
  const refresh = () => void owner.refresh(true);
  const reviewCredentials = () => {
    credentials.review();
    refresh();
  };
  const review = () => {
    owner.review();
    refresh();
  };
  const create = () => {
    if (!busy) void owner.create();
  };
</script>

<section data-sandboxes class="space-y-4 font-sans text-sm text-foreground">
  <div class="flex items-center gap-2">
    <Heading
      level={3}
      class="m-0 flex-1 font-sans text-base font-semibold tracking-normal"
      >{text("title")}</Heading
    ><Button variant="ghost" size="sm" disabled={view.loading} onclick={refresh}
      >{text("refresh")}</Button
    >
  </div>
  {#if view.loading && !view.data}<p role="status">{text("loading")}</p>{/if}
  {#if view.readError}<p role="alert" class="text-destructive-text">
      {text("readFailed")}
    </p>{/if}
  {#if view.data}
    <SandboxCredentials
      {saved}
      {form}
      {busy}
      {lang}
      onremove={removal.askCredential}
      onreview={reviewCredentials}
    />
    {#each view.data.sandboxes as card (card.id)}<SandboxRow
        {card}
        log={view.logs[card.id]}
        locked={busy || !saved.connected}
        {owner}
        {lang}
        onterminal={terminal.open}
        onremove={removal.askSandbox}
      />{:else}<p class="text-muted-foreground">{text("empty")}</p>{/each}
    <SandboxOutcome
      {view}
      pending={view.phase === "pending" || saved.phase === "pending"}
      {lang}
      onreview={review}
    />
    <Button
      disabled={busy || !saved.connected || view.data.sandboxes.length >= 3}
      onclick={create}>{text("create")}</Button
    >
    <p class="m-0 text-xs text-muted-foreground">{text("costHelp")}</p>
    <p class="m-0 text-xs text-muted-foreground">
      {text(saved.connected ? "createLimit" : "keyRequired")}
    </p>
  {/if}
</section>
<ConfirmDialog
  open={removal.open}
  title={text(removal.title)}
  description={text(removal.body)}
  confirmLabel={text("remove")}
  cancelLabel={text("cancel")}
  confirmDisabled={removal.disabled}
  onconfirm={removal.confirm}
  onOpenChange={removal.change}
  returnFocus={removal.returnFocus}
/>
