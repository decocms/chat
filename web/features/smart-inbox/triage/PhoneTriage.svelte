<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { RowLook } from "../day/look";
  import ItemActions from "./ItemActions.svelte";
  import PhoneItem from "./PhoneItem.svelte";
  import ReplyBox from "./ReplyBox.svelte";
  import type { TriageScreen } from "./screen.svelte";
  import TriageProgress from "./TriageProgress.svelte";
  /** Phone: a full-screen sheet; swipe the item sideways to move. */
  let {
    screen,
    look,
    done,
    waiting,
  }: {
    screen: TriageScreen;
    look: RowLook;
    done: number;
    waiting: number;
  } = $props();
  const t = $derived(look.words.t);
  const triage = $derived(screen.triage);
</script>

<div class="fixed inset-0 z-50 animate-in bg-scrim fade-in-0" data-triage-scrim>
  <div
    bind:this={screen.root}
    tabindex="-1"
    role="dialog"
    aria-modal="true"
    aria-label={t("Triagem")}
    data-triage-focus="sheet"
    class="absolute inset-x-0 top-10 bottom-0 flex animate-in flex-col overflow-hidden rounded-t-[20px] bg-card font-sans text-sm text-foreground shadow-edge outline-none slide-in-from-bottom-full"
  >
    <div
      class="mx-auto mt-2 mb-1 h-1.5 w-9 shrink-0 rounded-full bg-subtle-foreground/60"
    ></div>
    <header class="flex shrink-0 items-center gap-2 px-3 pt-0.5 pb-1.5">
      <IconButton
        label={t("Sair")}
        class="rounded-full text-muted-foreground"
        data-triage-exit
        onclick={triage.actions.exit}><Icon icon="x" size={20} /></IconButton
      >
      <span class="flex-1"
        ><TriageProgress {screen} {done} {waiting} {t} /></span
      >
      <IconButton
        label={t("Abrir a thread")}
        class="rounded-full text-muted-foreground"
        data-triage-open
        onclick={triage.actions.open}
        ><Icon icon="link-external-01" size={18} /></IconButton
      >
    </header>
    <PhoneItem {screen} {look} />
    {#if triage.error}<p
        role="alert"
        class="m-0 px-4 pb-1 text-xs text-destructive-text"
      >
        {triage.error}
      </p>{/if}
    {#if screen.reply.on}<div
        class="shrink-0 border-t border-border px-3 pt-2 pb-5.5"
      >
        <ReplyBox {screen} {look} />
      </div>{:else}<div
        class="flex shrink-0 justify-around gap-0.5 border-t border-border px-1.5 pt-1.5 pb-5.5"
      >
        <ItemActions {screen} {look} />
      </div>{/if}
  </div>
</div>
