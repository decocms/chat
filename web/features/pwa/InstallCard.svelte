<script lang="ts">
  import Notice from "../user-center/Notice.svelte";
  import type { PwaService } from "./service";
  import { pwaText, type PwaText } from "./copy";
  import Button from "../../lib/studio/Button.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { installOffer } from "./platform";
  import { PLAY_STORE } from "../download/platform";
  /**
   * The phone's app offer: only on Android (installOffer), and its button opens the deco.chat listing on Google Play.
   * It used to offer installing the web to the home screen, on iPhone too; the iOS app is not in the App Store yet, so
   * iPhone and iPad get no offer (Pamela, deco.chat thread bb0e1b19, 2026-12-21). On Android it shows always, also in
   * the web installed to the home screen; × hides it only for this visit (installOffer).
   */
  let {
    owner,
    lang,
    compact = false,
    row = false,
  }: {
    owner: PwaService;
    lang: string;
    /** One row (the phone home): the title, the install button and ×. */
    compact?: boolean;
    /** A row of the phone's user center, like NotifyOffer's `row` (docs/design.md, "The user center"). */
    row?: boolean;
  } = $props();
  const view = $derived(owner.state.current);
  const close = (event: { currentTarget: EventTarget & Element }) => {
    if (event.currentTarget.isConnected) owner.dismissInstall();
  };
  const text = (key: PwaText) => pwaText(lang, key);
</script>

{#if row}<Notice show={!!installOffer(view)}
    ><div
      data-install="row"
      role="region"
      aria-label={text("installRow")}
      class="group flex min-w-0 flex-col rounded-lg px-2.5 py-2 font-sans text-foreground hover:bg-sidebar-accent"
    >
      <div class="flex min-h-8 min-w-0 items-center gap-2.5">
        <img
          src="/icon-192.png?v=deco"
          alt=""
          width="28"
          height="28"
          class="size-7 shrink-0 rounded-lg"
        /><span class="grid min-w-0 flex-1"
          ><span class="truncate text-sm font-medium">{text("installRow")}</span
          ><span class="truncate text-xs text-muted-foreground"
            >{text("installRowHint")}</span
          ></span
        ><IconButton
          label={text("close")}
          size="icon-xs"
          class="hidden group-focus-within:inline-flex group-hover:inline-flex [@media(hover:none)]:inline-flex"
          onclick={close}><Icon icon="x" /></IconButton
        ><Button size="xs" href={PLAY_STORE} target="_blank" rel="noopener"
          >{text("playStore")}</Button
        >
      </div>
    </div></Notice
  >{:else if compact && installOffer(view)}
  <section
    data-install
    data-compact
    class="space-y-2 rounded-surface border border-border bg-card py-2 pr-2 pl-3 font-sans text-sm text-foreground"
  >
    <div class="flex items-center gap-3 max-md:gap-2">
      <img
        src="/icon-192.png?v=deco"
        alt=""
        width="32"
        height="32"
        class="size-8 rounded-lg"
      /><span class="min-w-0 flex-1 leading-5 font-medium max-md:text-[15px]"
        >{text("install")}</span
      ><Button
        size="sm"
        variant="outline"
        class="max-md:px-2.5 max-md:text-sm"
        href={PLAY_STORE}
        target="_blank"
        rel="noopener">{text("playStore")}</Button
      ><IconButton size="icon-sm" label={text("close")} onclick={close}
        ><Icon icon="x" /></IconButton
      >
    </div>
  </section>{/if}
