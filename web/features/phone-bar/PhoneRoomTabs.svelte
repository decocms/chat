<script lang="ts">
  import PhoneBarItem from "../app-navigation/PhoneBarItem.svelte";
  import { PILL_FOOT, PILL_ROOM } from "./look";

  let {
    t,
    active,
    joined = false,
    onpick,
  }: {
    t: (key: string, vars?: Record<string, string | number>) => string;
    active: "threads" | "chat";
    joined?: boolean;
    onpick?(tab: "inbox" | "threads" | "chat"): void;
  } = $props();

  const inbox = () => onpick?.("inbox");
  const threads = () => onpick?.("threads");
  const chat = () => onpick?.("chat");
</script>

<div class={joined ? "contents" : PILL_FOOT}>
  <nav
    aria-label={t("Barra da sala")}
    aria-hidden={!onpick || undefined}
    inert={!onpick}
    data-phone-room-tabs={active}
    class={[
      joined ? "-mt-2 flex px-1.5 pb-1" : PILL_ROOM,
      "*:h-12 *:rounded-3xl **:data-rail-pill:hidden",
      "[:root[data-keyboard]_&]:hidden",
    ]}
  >
    <PhoneBarItem
      {t}
      label={t("Inbox")}
      icon="cube"
      vivid
      data-phone-room-tab="inbox"
      onclick={inbox}
    />
    <PhoneBarItem
      {t}
      label={t("Threads")}
      icon="layers-two-01"
      active={active === "threads"}
      data-phone-room-tab="threads"
      onclick={threads}
    />
    <PhoneBarItem
      {t}
      label={t("Chat")}
      aria-label={t("Chat da sala")}
      icon="message-circle-01"
      active={active === "chat"}
      data-phone-room-tab="chat"
      onclick={chat}
    />
  </nav>
</div>
