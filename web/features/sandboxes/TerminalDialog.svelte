<script lang="ts">
  import { untrack } from "svelte";
  import type { SandboxLocale } from "./copy";
  import type { TerminalSession } from "./terminalSession";
  import TerminalWindow from "./TerminalWindow.svelte";
  let { owner, lang = "pt" }: { owner: TerminalSession; lang?: SandboxLocale } =
    $props();
  const view = untrack(() => owner.state);
</script>

{#key view.current.generation}<TerminalWindow
    {owner}
    view={view.current}
    ticket={view.current.generation}
    {lang}
  />{/key}
