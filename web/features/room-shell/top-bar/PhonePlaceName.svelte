<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";

  /** A room, a conversation, the Inbox, or what is open over the chat, on a phone. */
  const {
    title,
    under,
    crumb,
    sealed,
    privately,
  }: {
    title: string;
    under: string | undefined;
    /** The room's name before the title. */
    crumb: string | undefined;
    /** Only you see it: a lock before the second line. */
    sealed: boolean;
    /** A private room: the label of its lock. */
    privately: string | undefined;
  } = $props();
</script>

<span class="flex min-w-0 flex-col items-start"
  ><span
    class="flex max-w-full min-w-0 items-center gap-1 text-base leading-5 font-semibold"
    >{#if crumb !== undefined}<span
        class="max-w-24 min-w-0 truncate text-muted-foreground">{crumb}</span
      ><Icon
        icon="chevron-right"
        size={14}
        class="shrink-0 text-subtle-foreground"
      />{/if}<span data-phone-thread class="min-w-0 truncate">{title}</span
    >{#if privately}<Icon
        icon="lock-01"
        size={14}
        data-private-room-badge
        role="img"
        aria-hidden="false"
        aria-label={privately}
        class="shrink-0 text-muted-foreground"
      />{/if}</span
  >{#if under !== undefined}<span
      data-phone-room
      class="flex max-w-full min-w-0 items-center gap-1 text-xs leading-4 text-muted-foreground"
      >{#if sealed}<Icon icon="lock-01" size={12} class="shrink-0" />{/if}<span
        class="truncate">{under}</span
      ></span
    >{/if}</span
>
