<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { ChatBridge } from "../../app/chatTypes";

  /** The round buttons over the composer, as in WhatsApp (Gimenes df22340d msgs 3639, 3648), the same on a phone and a
   *  computer: ↓ while you are away from the newest message, with the number of messages that came below since you
   *  left it; @ over it while a mention of you is unread, to the next one. */
  let {
    show,
    count,
    mentions,
    vb,
    onclick,
    onmention,
  }: {
    show: boolean;
    count: number;
    mentions: number;
    vb: Pick<ChatBridge, "t">;
    onclick: () => void;
    onmention?: () => void;
  } = $props();
  const label = $derived(
    count === 1
      ? vb.t("1 mensagem nova. Ir para a mais recente")
      : count
        ? vb.t("{n} mensagens novas. Ir para a mais recente", { n: count })
        : vb.t("Ir para a mensagem mais recente"),
  );
  const mentionLabel = $derived(
    mentions === 1
      ? vb.t("1 menção a você. Ir para ela")
      : vb.t("{n} menções a você. Ir para a próxima", { n: mentions }),
  );
  const ROUND =
    "pointer-events-auto relative size-10 rounded-full shadow-md transition-[opacity,scale] duration-150 ease-[var(--vb-ease-out-cubic)] starting:scale-90 starting:opacity-0 motion-reduce:transition-none";
  const COUNT =
    "absolute -top-1.5 -right-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 font-mono text-[11px] leading-none font-semibold tabular-nums ring-2 ring-background";
</script>

<!-- Sticky at the foot of the chat's scroller, so they ride over the messages just above the composer. -->
{#if show || (mentions && onmention)}<div
    class="pointer-events-none sticky bottom-0 z-10 h-0 self-end"
    data-chat-latest-slot
  >
    <div class="absolute right-0 bottom-3 flex flex-col items-center gap-2">
      {#if mentions && onmention}<Button
          variant="outline"
          size="icon"
          aria-label={mentionLabel}
          title={mentionLabel}
          data-chat-mention-next
          data-chat-mention-count={mentions}
          class={ROUND}
          onclick={onmention}
          ><span aria-hidden="true" class="text-base font-semibold">@</span
          ></Button
        >{/if}
      {#if show}<Button
          variant="outline"
          size="icon"
          aria-label={label}
          title={label}
          data-chat-latest
          data-chat-latest-count={count}
          class={ROUND}
          {onclick}
          ><Icon icon="arrow-down" size={18} />{#if count}<span
              aria-hidden="true"
              data-chat-latest-badge
              class={[COUNT, "bg-brand text-brand-foreground"]}
              >{count > 99 ? "99+" : count}</span
            >{/if}</Button
        >{/if}
    </div>
  </div>{/if}
