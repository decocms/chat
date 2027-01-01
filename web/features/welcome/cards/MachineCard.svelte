<script lang="ts">
  import { untrack } from "svelte";
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import type { ApplicationLanguage } from "../../application/copy";
  import { welcomeText, type WelcomeCopyKey } from "../copy";
  import { CARD } from "../look";
  import { AGENT_NAME, type WelcomeAgent } from "../model";
  import type { WelcomeSession } from "../session";
  /** A computer of yours that can open the agent you picked: one tap. */
  let {
    lang,
    pick,
    machine,
    session,
  }: {
    lang: ApplicationLanguage;
    pick: WelcomeAgent;
    /** The computer's name. */
    machine: string;
    session: WelcomeSession;
  } = $props();
  const view = untrack(() => session.state);
  const connect = () => void session.connect();
  const say = (key: WelcomeCopyKey) => welcomeText(lang, key);
</script>

<div class={CARD}>
  <div class="flex items-center gap-3">
    <Avatar subject={{ kind: "agent", via: pick }} size="base" />
    <div class="flex min-w-0 flex-1 flex-col">
      <span class="text-sm font-medium">{AGENT_NAME[pick]}</span>
      <span class="truncate text-xs text-muted-foreground">{machine}</span>
    </div>
    <Button disabled={view.current.connecting === "busy"} onclick={connect}
      >{#if view.current.connecting === "busy"}<Spinner class="size-4" />{say(
          "connecting",
        )}{:else}{say("connect")}{/if}</Button
    >
  </div>
  {#if view.current.connecting === "failed"}<p
      class="m-0 text-xs text-destructive-text"
    >
      {say("connectFailed")}
    </p>{/if}
</div>
