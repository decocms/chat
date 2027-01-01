<script lang="ts">
  import DropdownMenu from "../../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuContent from "../../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuItem from "../../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuRadioGroup from "../../../lib/studio/DropdownMenuRadioGroup.svelte";
  import DropdownMenuRadioItem from "../../../lib/studio/DropdownMenuRadioItem.svelte";
  import DropdownMenuSeparator from "../../../lib/studio/DropdownMenuSeparator.svelte";
  import DropdownMenuTrigger from "../../../lib/studio/DropdownMenuTrigger.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { docDecisionsOpen } from "../decisionsInDoc";
  import { paneIcons } from "../paneIcons";
  /** ⋯ in every thread, the main one too: Doc da sala / Doc da thread (a thread's), and Decisões. */
  let {
    scope,
    decisions,
    onscope,
    t,
  }: {
    /** The doc on screen; null in the main conversation, which has only the room's. */
    scope: "room" | "thread" | null;
    /** Whether the decision log is on screen; null when the host has none. */
    decisions: boolean | null;
    onscope: (scope: string) => void;
    t: (key: string) => string;
  } = $props();
  const showDecisions = () => docDecisionsOpen.set(true);
</script>

<DropdownMenu>
  <DropdownMenuTrigger>
    {#snippet child({ props: trigger })}<IconButton
        {...trigger}
        label={t("Mais opções")}
        tooltipSide="bottom"
        size="icon"
        class="text-muted-foreground hover:text-foreground"
        data-document-more><Icon icon="dots-horizontal" size={18} /></IconButton
      >{/snippet}
  </DropdownMenuTrigger>
  <DropdownMenuContent align="end" class="w-56 font-sans">
    {#if scope}<DropdownMenuRadioGroup
        bind:value={() => scope ?? "room", onscope}
      >
        <DropdownMenuRadioItem value="room" data-document-scope="room"
          ><span class="min-w-0 flex-1 truncate">{t("Doc da sala")}</span
          ></DropdownMenuRadioItem
        >
        <DropdownMenuRadioItem value="thread" data-document-scope="thread"
          ><span class="min-w-0 flex-1 truncate">{t("Doc da thread")}</span
          ></DropdownMenuRadioItem
        >
      </DropdownMenuRadioGroup>{/if}
    {#if decisions !== null}{#if scope}<DropdownMenuSeparator
        />{/if}<DropdownMenuItem
        data-document-decisions
        onSelect={showDecisions}
        ><Icon icon={paneIcons.decisions} /><span
          class="min-w-0 flex-1 truncate">{t("Decisões")}</span
        >{#if decisions}<Icon
            icon="check"
            class="text-foreground"
          />{/if}</DropdownMenuItem
      >{/if}
  </DropdownMenuContent>
</DropdownMenu>
