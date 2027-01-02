<script lang="ts">
  import CommandDialog from "../../lib/studio/CommandDialog.svelte";
  import CommandEmpty from "../../lib/studio/CommandEmpty.svelte";
  import CommandGroup from "../../lib/studio/CommandGroup.svelte";
  import CommandInput from "../../lib/studio/CommandInput.svelte";
  import CommandList from "../../lib/studio/CommandList.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import { backCloses } from "../phone-bar/backCloses.svelte";
  import type { ChatBridge, ChatMessage } from "../../app/chatTypes";
  import type { ForwardDestination } from "./destinations";
  import DestinationRow from "./picker/DestinationRow.svelte";
  import { createForwarding } from "./picker/forwarding.svelte";
  import { destinationGroups } from "./picker/groups";
  import { createThreadSearch } from "./picker/threadSearch.svelte";
  import type { ForwardPort } from "./types";
  /**
   * "Encaminhar para…": the open room's threads, your rooms and your DMs, and (as you type) the threads of your other
   * rooms. A choice goes there and fills its composer (ForwardPort.send); nothing is sent.
   */
  let {
    open = $bindable(false),
    port,
    messages,
    ranged,
    vb,
    ondone,
  }: {
    open?: boolean;
    port: ForwardPort;
    messages: readonly ChatMessage[];
    ranged: boolean;
    vb: Pick<ChatBridge, "t" | "locale">;
    ondone: () => void;
  } = $props();
  backCloses(
    () => open,
    () => {
      open = false;
    },
  );
  const lang = $derived(vb.locale?.startsWith("en") ? "en" : "pt");
  let query = $state.raw("");
  const search = createThreadSearch(
    () => open,
    () => query,
    () => port,
  );
  const forwarding = createForwarding(
    (row) => port.send(row, messages, ranged),
    finish,
    () => vb.t,
  );
  function finish() {
    open = false;
    ondone();
  }
  const destinations = () => (open ? port.destinations(query) : []);
  const local = $derived(destinations());
  const groups = $derived(destinationGroups(local, search.threads, vb.t));
  // A new search starts with no error, and a closed picker with nothing.
  $effect(() => {
    void query;
    if (open) return forwarding.clearError();
    query = "";
    forwarding.reset();
  });
  const choose = (row: ForwardDestination) => void forwarding.send(row);
</script>

<CommandDialog
  bind:open
  shouldFilter={false}
  title={vb.t("Encaminhar para…")}
  description={vb.t("Escolha a sala, a conversa ou a thread.")}
  class="top-[12dvh] translate-y-0 font-sans md:max-w-[36rem]"
>
  <div data-forward-picker class="contents">
    <CommandInput
      bind:value={query}
      placeholder={vb.t("Encaminhar para…")}
      autocomplete="off"
      spellcheck="false"
    />
    <CommandList
      aria-label={vb.t("Encaminhar para…")}
      class="max-h-[min(60dvh,26rem)]"
    >
      {#if !search.searching}<CommandEmpty
          >{vb.t("Nada com esse nome.")}</CommandEmpty
        >{/if}
      {#each groups as { group, label, rows } (group)}<CommandGroup
          heading={label}
        >
          {#each rows as row (row.key)}<DestinationRow
              {row}
              going={forwarding.busy}
              {lang}
              onchoose={choose}
            />{/each}
        </CommandGroup>{/each}
      {#if search.searching}<p
          role="status"
          class="m-0 flex items-center justify-center gap-2 px-4 py-3 text-xs text-muted-foreground"
        >
          <Spinner class="size-3.5" />{vb.t("Buscando threads…")}
        </p>{/if}
    </CommandList>
    {#if forwarding.error}<p
        role="alert"
        class="m-0 border-t border-border px-4 py-2.5 text-sm break-words text-destructive-text"
      >
        {forwarding.error}
      </p>{/if}
  </div>
</CommandDialog>
