<script lang="ts">
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { NotificationToast } from "../pwa/service";
  /** What made the sound, while you look at the app: "<room> · <thread>" and "<sender>: <text>" in the corner. A
   *  click opens that message; it goes away by itself after a few seconds (pwa/service.ts showToast). */
  let {
    toast,
    open,
    dismiss,
    t,
  }: {
    toast: NotificationToast | null;
    open(toast: NotificationToast): void;
    dismiss(): void;
    t(text: string, vars?: Record<string, string | number>): string;
  } = $props();
</script>

{#if toast}{#key toast.key}<div
      data-notification-toast
      role="status"
      class="fixed top-4 right-4 z-[60] flex w-[min(22rem,calc(100vw-2rem))] items-start gap-1 rounded-xl border border-border bg-popover py-1 pr-1 pl-1 font-sans text-sm text-popover-foreground shadow-lg transition duration-200 motion-reduce:transition-none starting:-translate-y-2 starting:opacity-0"
    >
      <button
        type="button"
        data-notification-open
        aria-label={t("Abrir a mensagem")}
        class="min-w-0 flex-1 cursor-pointer rounded-lg px-2.5 py-2 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
        onclick={() => open(toast)}
      >
        <span class="block truncate font-medium">{toast.title}</span>
        <span class="mt-0.5 line-clamp-2 block text-xs text-muted-foreground"
          >{toast.body}</span
        >
      </button>
      <IconButton
        data-notification-close
        label={t("Fechar")}
        class="mt-1 shrink-0"
        onclick={dismiss}><Icon icon="x" size={16} /></IconButton
      >
    </div>{/key}{/if}
