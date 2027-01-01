<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import { AGENT_TILES } from "../../../lib/components/agent";
  import { cn } from "../../../lib/studio/cn";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { ApplicationLanguage } from "../../application/copy";
  import { welcomeText } from "../copy";
  import { AI_NAME, type WelcomeAgent } from "../model";
  /** One AI to pick, in its own color, with the tool it opens under its name. */
  let {
    lang,
    agent,
    picked,
    disabled,
    onpick,
  }: {
    lang: ApplicationLanguage;
    agent: WelcomeAgent;
    /** The one you picked. */
    picked: WelcomeAgent | null;
    disabled: boolean;
    onpick: (agent: WelcomeAgent) => void;
  } = $props();
  const uid = $props.id();
  const chosen = () => picked === agent;
  const pick = () => onpick(agent);
</script>

<button
  type="button"
  data-welcome-agent={agent}
  aria-labelledby={`${uid}-text`}
  aria-pressed={chosen()}
  {disabled}
  onclick={pick}
  class={cn(
    "flex min-h-16 cursor-pointer items-center gap-3 rounded-xl px-3.5 py-2.5 text-left transition-[opacity,transform] duration-150 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-px disabled:cursor-default",
    // The one you did not pick goes quiet in the card's own colors (an orange tile at 40% turns muddy on dark).
    picked && !chosen() ? "bg-muted text-muted-foreground" : AGENT_TILES[agent],
  )}
>
  <Avatar
    subject={{ kind: "agent", via: agent }}
    size="md"
    class={cn(
      "ring-2 ring-current/25",
      picked && !chosen() && "opacity-60 grayscale",
    )}
  />
  <span id={`${uid}-text`} class="flex min-w-0 flex-1 flex-col">
    <span class="text-base leading-5 font-semibold">{AI_NAME[agent]}</span>
    <span class="text-xs opacity-80"
      >{welcomeText(lang, agent === "claude" ? "viaClaude" : "viaCodex")}</span
    >
  </span>
  <Icon
    icon={chosen() ? "check-circle" : "arrow-right"}
    size={18}
    class="shrink-0 opacity-80"
  />
</button>
