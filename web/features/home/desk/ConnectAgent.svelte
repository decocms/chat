<script lang="ts" module>
  const MARKS = (["claude", "codex", "gemini"] as const).map((via) => ({
    kind: "agent" as const,
    via,
  }));
</script>

<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { setupPrompt } from "../../smart-inbox/agents";
  import { homeText, type HomeLanguage } from "../copy";
  /** Connecting an agent, inline under the greeting: the agents' marks, the instruction itself and one click to copy it
   *  for Claude Code. */
  let { lang }: { lang: HomeLanguage } = $props();
  const text = (key: Parameters<typeof homeText>[1]) => homeText(lang, key);
  const setup = setupPrompt(location.origin);
  let status = $state<"" | "copied" | "copyFailed">("");
  const failed = () => status === "copyFailed";
  async function copy() {
    try {
      if (!navigator.clipboard) throw Error("unavailable");
      await navigator.clipboard.writeText(setup);
      status = "copied";
    } catch {
      status = "copyFailed";
    }
  }
</script>

<div
  data-home-connect
  class="flex w-full flex-col gap-2.5 rounded-2xl bg-card p-3 text-left shadow-edge"
>
  <div class="flex items-center gap-2.5">
    <span class="flex shrink-0 items-center -space-x-1.5"
      >{#each MARKS as subject (subject.via)}<Avatar
          {subject}
          size="xs"
          tint
          class="rounded-full ring-2 ring-card"
        />{/each}</span
    >
    <b class="min-w-0 flex-1 truncate font-medium">{text("setup")}</b>
    <Button size="sm" class="shrink-0" onclick={copy}
      >{#if status === "copied"}<Icon icon="check" size={14} />{/if}<span
        class="max-md:hidden"
        >{text(status === "copied" ? "copied" : "deskCopyAgent")}</span
      ><span class="md:hidden"
        >{text(status === "copied" ? "copied" : "copy")}</span
      ></Button
    >
  </div>
  <code
    class="block rounded-control bg-muted px-3 py-2 font-mono text-xs leading-5 break-words text-foreground select-all"
    >{setup}</code
  >{#if !status}<p class="m-0 text-xs text-muted-foreground">
      {text("deskConnectHelp")}
    </p>{:else}<p
      role={failed() ? "alert" : "status"}
      class={[
        "m-0 text-xs",
        failed() ? "text-destructive-text" : "text-muted-foreground",
      ]}
    >
      {text(failed() ? "copyFailed" : "deskCopied")}
    </p>{/if}
</div>
