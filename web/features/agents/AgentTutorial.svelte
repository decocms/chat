<script lang="ts">
  import { onMount } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import { roomAgentText } from "./roomCopy";
  import { tutorialFrame, tutorialLength } from "./tutorial";
  /**
   * How to use the prompt, as a looping film in "Adicionar agent" (Gimenes, thread 0d4fa0f9 msg 11287): a terminal
   * opens Claude Code, the prompt is typed, then it connects. Drawn, not an image: sharp, in your language, and always
   * one size, so nothing around it moves. With reduced motion it is the last picture, still.
   */
  let { lang, prompt }: { lang: "pt" | "en"; prompt: string } = $props();
  const text = (key: Parameters<typeof roomAgentText>[1]) =>
    roomAgentText(lang, key);
  /** The prompt's first words: the film shows typing, not the whole text. */
  const short = $derived(
    `${prompt
      .replace(/\s+/g, " ")
      .slice(0, 64)
      .replace(/\s+\S*$/, "")}…`,
  );
  let ms = $state(0),
    still = $state(false);
  const frame = $derived(
    tutorialFrame(still ? tutorialLength(short) - 1 : ms, short),
  );
  onMount(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    still = reduced.matches;
    const start = performance.now();
    const timer = setInterval(() => {
      still = reduced.matches;
      if (!still) ms = (performance.now() - start) % tutorialLength(short);
    }, 50);
    return () => clearInterval(timer);
  });
  const CARET = "ml-px inline-block h-3.5 w-1.5 translate-y-0.5 bg-foreground";
</script>

<!-- Dark in both themes, as a terminal is. -->
<div
  role="img"
  aria-label={text("addTutorial")}
  data-agent-tutorial={frame.lines === 3
    ? "done"
    : frame.sent
      ? "sent"
      : frame.typed
        ? "typing"
        : frame.opened
          ? "opened"
          : "terminal"}
  class="dark h-48 shrink-0 overflow-hidden rounded-xl bg-background font-mono text-xs leading-4.5 text-foreground shadow-edge"
>
  <div aria-hidden="true" class="flex h-full flex-col">
    <div
      class="flex h-6 shrink-0 items-center gap-1.5 bg-muted px-2.5 text-muted-foreground"
    >
      {#each [0, 1, 2] as dot (dot)}<span
          class="size-2 rounded-full bg-muted-foreground/40"
        ></span>{/each}<span class="ml-1.5"
        >{frame.opened ? "Claude Code" : "Terminal"}</span
      >
    </div>
    <div class="min-h-0 flex-1 px-3 py-2">
      {#if !frame.opened}<p class="m-0">
          <span class="text-muted-foreground">~ $</span>
          {frame.command}<span class={CARET}></span>
        </p>{:else}<p class="m-0 text-agent-claude-text">✻ Claude Code</p>
        <p
          class={cn(
            "mx-0 my-1.5 line-clamp-2 min-h-7 rounded-md px-2 py-1",
            frame.sent ? "bg-muted" : "shadow-edge",
          )}
        >
          <span class="text-muted-foreground">&gt;</span>
          {frame.typed}{#if !frame.sent}<span class={CARET}></span>{/if}
        </p>
        {#if frame.lines > 0}<p class="m-0 text-agent-claude-text">
            ✻ {text("tutConnecting")}
          </p>{/if}{#if frame.lines > 1}<p class="m-0 text-agent-claude-text">
            ✻ {text("tutAllow")}
          </p>{/if}{#if frame.lines > 2}<p
            class="m-0 flex items-center gap-1 text-brand"
          >
            <Icon icon="check" class="size-3.5" />{text("tutDone")}
          </p>{/if}{/if}
    </div>
  </div>
</div>
