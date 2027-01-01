<script lang="ts" module>
  const TITLE =
    "flex min-w-0 items-center gap-2 transition-[opacity,translate] duration-300 ease-(--vb-ease-out-cubic) motion-reduce:transition-none";
</script>

<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { ApplicationLanguage } from "../application/copy";
  import { welcomeText, type WelcomeCopyKey } from "./copy";
  /** The conversation's header: the welcome's title, or the DM's (chat's face and name) in the same place. */
  let {
    lang,
    hidden,
    over,
    oninbox,
  }: {
    lang: ApplicationLanguage;
    /** The first run shows it only once the guide explains how the chat works. */
    hidden: boolean;
    /** The conversation is your DM with @chat. */
    over: boolean;
    /** On a phone the DM's header has the way to the Inbox. */
    oninbox?: () => void;
  } = $props();
  const say = (key: WelcomeCopyKey) => welcomeText(lang, key);
</script>

<header
  data-welcome-header
  class={[
    "flex h-13 shrink-0 items-center gap-2 border-b px-5 transition-[opacity,translate,border-color] duration-300 ease-(--vb-ease-out-cubic) motion-reduce:transition-none",
    hidden
      ? "pointer-events-none -translate-y-2 border-transparent opacity-0"
      : "border-border",
  ]}
>
  <span
    class="grid min-w-0 flex-1 items-center [&>*]:col-start-1 [&>*]:row-start-1"
    data-welcome-title={over ? "dm" : "welcome"}
  >
    <span
      aria-hidden={over}
      class={[TITLE, over && "pointer-events-none -translate-y-1 opacity-0"]}
      ><Icon icon="stars-01" size={16} /><span class="text-sm font-semibold"
        >{say("row")}</span
      ><span class="truncate text-xs text-muted-foreground"
        >{say("guideNote")}</span
      ></span
    >
    <span
      aria-hidden={!over}
      class={[TITLE, !over && "pointer-events-none translate-y-1 opacity-0"]}
      ><Avatar subject={{ kind: "chat" }} size="xs" /><span
        class="text-sm font-semibold">{say("guide")}</span
      ><span class="truncate text-xs text-muted-foreground"
        >{say("guideNote")}</span
      ></span
    >
  </span>
  {#if oninbox}<Button
      size="sm"
      variant="ghost"
      class="ml-auto shrink-0"
      data-welcome-to-inbox
      onclick={oninbox}><Icon icon="inbox-01" size={16} />{say("dmEnd")}</Button
    >{/if}
</header>
