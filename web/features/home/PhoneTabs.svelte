<script lang="ts">
  // The phone's two home tabs (Pamela's Inbox v2), at the foot of the screen: Inbox (`/?inbox`, the briefing) and
  // Conversas (`/`, the one list). The Inbox's number is the app's red number (the conversations unread for you, as
  // the cube and the app icon count them); Conversas only gets a red dot while a conversation is unread.
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import VibeCube from "./VibeCube.svelte";
  let {
    current,
    count = 0,
    dot = false,
    t,
    oninbox,
    onchats,
  }: {
    current: "inbox" | "chats";
    count?: number;
    dot?: boolean;
    t: (pt: string, vars?: Record<string, string | number>) => string;
    oninbox: () => void;
    onchats: () => void;
  } = $props();
  const TAB =
    "relative flex h-14 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 border-0 bg-transparent font-sans text-[11px] leading-4 font-medium outline-offset-[-4px] focus-visible:outline-2 focus-visible:outline-ring";
</script>

<nav
  data-phone-tabs
  aria-label={t("Abas do início")}
  class="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
>
  <button
    type="button"
    data-phone-tab="inbox"
    aria-current={current === "inbox" ? "page" : undefined}
    class={cn(
      TAB,
      current === "inbox" ? "text-foreground" : "text-muted-foreground",
    )}
    onclick={() => {
      if (current !== "inbox") oninbox();
    }}
    ><span class="relative"
      ><VibeCube
        size="xs"
      />{#if count}<!-- Every notification number is red (Gimenes). --><span
          data-phone-tab-count
          class="absolute -top-1.5 -right-2.5 min-w-4 rounded-full bg-destructive px-1 text-center text-[10px] leading-4 font-semibold text-destructive-foreground tabular-nums"
          >{count > 99 ? "99+" : count}</span
        >{/if}</span
    >{t("Inbox")}</button
  >
  <button
    type="button"
    data-phone-tab="chats"
    aria-current={current === "chats" ? "page" : undefined}
    class={cn(
      TAB,
      current === "chats" ? "text-foreground" : "text-muted-foreground",
    )}
    onclick={() => {
      if (current !== "chats") onchats();
    }}
    ><span class="relative"
      ><Icon icon="message-circle-01" size={24} />{#if dot}<span
          data-phone-tab-dot
          aria-hidden="true"
          class="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-destructive"
        ></span>{/if}</span
    >{t("Conversas")}</button
  >
</nav>
