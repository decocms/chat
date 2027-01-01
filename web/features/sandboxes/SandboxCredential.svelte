<script lang="ts" module>
  /** How to get each one, in a terminal. */
  const COMMANDS = {
    key: "npx freestyle@latest tokens create deco-chat",
    token: "claude setup-token",
  } as const;
</script>

<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import { sandboxText, type SandboxCopyKey, type SandboxLocale } from "./copy";

  /** Your Freestyle key or your Claude token: connected, or the command that makes one and the field for it. */
  let {
    kind,
    configured,
    value = $bindable(),
    busy,
    lang,
    onsave,
    oncopy,
    onremove,
  }: {
    kind: "key" | "token";
    configured: boolean | null;
    /** What is typed. */
    value: string;
    busy: boolean;
    lang: SandboxLocale;
    onsave: (kind: "key" | "token") => void;
    oncopy: (command: string) => void;
    onremove: (
      action: "remove-key" | "remove-token",
      trigger: HTMLElement,
    ) => void;
  } = $props();
  const text = (key: SandboxCopyKey) => sandboxText(lang, key);
  const remove = (event: MouseEvent & { currentTarget: HTMLElement }) =>
    onremove(`remove-${kind}`, event.currentTarget);
  const copy = () => oncopy(COMMANDS[kind]);
  const save = (event: SubmitEvent) => {
    event.preventDefault();
    onsave(kind);
  };
</script>

<div class="space-y-2 rounded-surface border border-border p-3">
  <div class="flex items-center gap-2">
    <strong class="flex-1">{text(kind)}</strong><span
      class="text-muted-foreground"
      >{text(configured ? "connected" : "missing")}</span
    >{#if configured}<Button
        variant="ghost"
        size="sm"
        disabled={busy}
        onclick={remove}>{text("remove")}</Button
      >{/if}
  </div>
  {#if !configured}
    <div class="flex items-center gap-2">
      <code class="min-w-0 flex-1 overflow-auto font-mono text-xs"
        >{COMMANDS[kind]}</code
      ><Button variant="outline" size="sm" onclick={copy}>{text("copy")}</Button
      >
    </div>
    <form class="flex gap-2" onsubmit={save}>
      <Input
        type="password"
        bind:value
        aria-label={text(kind)}
        autocomplete="off"
        required
        disabled={busy}
      />
      <Button type="submit" disabled={busy}>{text("save")}</Button>
    </form>
  {/if}
</div>
