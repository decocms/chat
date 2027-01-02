<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { railNames } from "../../app-navigation/railNames";
  import { KBD_CLASS } from "../../app-navigation/shortcut";
  import type { RowLook } from "../day/look";
  import ItemActions from "./ItemActions.svelte";
  import type { TriageScreen } from "./screen.svelte";
  import ThreadColumn from "./ThreadColumn.svelte";
  import TriageItem from "./TriageItem.svelte";
  import TriageProgress from "./TriageProgress.svelte";
  /** Computer: over the sidebar and the room, the rail (68 px, 232 px with names) still beside it. */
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
  const item = $derived(screen.item);
  const saving = () => triage.saving;
</script>

<div
  bind:this={screen.root}
  tabindex="-1"
  role="dialog"
  aria-modal="true"
  aria-label={t("Triagem")}
  data-triage-focus="wide"
  class="fixed inset-y-2 right-2 {railNames.current
    ? 'left-[232px]'
    : 'left-[68px]'} z-50 flex min-w-0 animate-in flex-col overflow-hidden rounded-surface bg-background font-sans text-sm text-foreground shadow-edge outline-none fade-in-0 slide-in-from-bottom-1"
>
  <header
    class="grid h-13 shrink-0 grid-cols-[1fr_auto_1fr] items-center border-b border-border pr-3 pl-4"
  >
    <span class="flex items-center gap-2 text-[13px] text-muted-foreground"
      ><Icon icon="inbox-01" size={16} />{t("Triagem")}</span
    >
    <TriageProgress {screen} {done} {waiting} {t} />
    <span class="flex justify-end"
      ><Button
        variant="ghost"
        size="xs"
        class="font-normal text-muted-foreground"
        data-triage-exit
        onclick={triage.actions.exit}
        ><kbd class={KBD_CLASS}>esc</kbd>{t("Sair")}</Button
      ></span
    >
  </header>
  <div class="flex min-h-0 flex-1">
    <div class="flex min-w-0 flex-1 flex-col">
      <div class="min-h-0 flex-1 overflow-y-auto">
        {#key item?.key}{#if item}<div
              data-triage-item={item.key}
              aria-busy={saving()}
              data-triage-saving={saving() ? "" : undefined}
              class="mx-auto flex max-w-[42.5rem] animate-in flex-col gap-4.5 px-10 pt-8 pb-6 duration-150 fade-in-0 slide-in-from-right-4"
            >
              <TriageItem
                {item}
                peek={triage.reads.peeks[item.key]}
                {look}
                onopen={triage.actions.open}
              />
            </div>{/if}{/key}
      </div>
      <footer
        class="flex shrink-0 items-center gap-1 border-t border-border px-3 py-2"
      >
        <ItemActions {screen} {look} />
        <span class="flex-1"></span>
        {#if triage.error}<span
            role="alert"
            class="text-xs text-destructive-text">{triage.error}</span
          >{:else}<span
            data-triage-hint
            class="min-w-0 truncate text-xs text-muted-foreground"
            >{t(
              "Dá para voltar a um item com K ou ← e escolher outra ação.",
            )}</span
          >{/if}
      </footer>
    </div>
    <ThreadColumn {screen} {look} />
  </div>
</div>
