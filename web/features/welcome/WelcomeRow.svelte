<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import type { ApplicationLanguage } from "../application/copy";
  import { welcomeText } from "./copy";
  import type { WelcomeRowState } from "./model";
  /**
   * "Boas-vindas" at the top of the Inbox's sidebar (Rafael, msg 265): it opens the guide's conversation. Its second
   * line says what is left; once your agent is online the row is the Inbox's ("depois isso vira o Inbox").
   */
  let {
    lang,
    state,
    current,
    onopen,
  }: {
    lang: ApplicationLanguage;
    state: WelcomeRowState;
    current: boolean;
    onopen: () => void;
  } = $props();
  const inbox = $derived(state === "online");
</script>

<button
  type="button"
  data-welcome-row={state}
  aria-current={current ? "page" : undefined}
  onclick={onopen}
  class={cn(
    "mx-0.5 mt-2 flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    current && "bg-sidebar-accent",
  )}
>
  <span
    class={cn(
      "flex size-8 shrink-0 items-center justify-center rounded-lg",
      inbox ? "bg-brand text-brand-foreground" : "bg-card shadow-edge",
    )}><Icon icon={inbox ? "inbox-01" : "stars-01"} size={16} /></span
  >
  <span class="flex min-w-0 flex-1 flex-col">
    <span class="truncate text-sm font-medium"
      >{welcomeText(lang, inbox ? "rowInbox" : "row")}</span
    >
    <span class="truncate text-xs text-muted-foreground"
      >{welcomeText(lang, inbox ? "rowInboxNote" : "rowConnect")}</span
    >
  </span>
  {#if !inbox}<span
      aria-hidden="true"
      class="size-2 shrink-0 rounded-full bg-brand"
    ></span>{/if}
</button>
