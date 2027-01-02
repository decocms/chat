<script lang="ts">
  import type { Debate } from "../../../shared/room";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { Translate } from "../../lib/translate";
  import { minutesLeft } from "./form";

  /** On top of a thread with an open debate: "Agents conversando · 14/40 mensagens · 9 min restantes · Parar". */
  const {
    debate,
    used,
    t,
    onstop,
  }: {
    debate: Debate;
    /** The agent messages so far (the room's count, or more from the messages here). */
    used: number;
    t: Translate;
    onstop: () => void;
  } = $props();
  let now = $state(Date.now());
  const count = () =>
    t("{used}/{max} mensagens", {
      used: Math.min(used, debate.messages),
      max: debate.messages,
    });
  const left = () => t("{n} min restantes", { n: minutesLeft(debate, now) });
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 15_000);
    return () => clearInterval(timer);
  });
</script>

<div
  data-debate-bar
  role="status"
  class="mx-4 mt-3 flex items-center gap-2 rounded-lg border border-border bg-muted px-3 py-2 text-sm"
>
  <Icon icon="message-dots-square" class="shrink-0 text-muted-foreground" />
  <p
    class="m-0 flex min-w-0 flex-1 flex-col md:flex-row md:items-center md:gap-1.5"
  >
    <span class="font-medium">{t("Agents conversando")}</span><span
      aria-hidden="true"
      class="hidden text-muted-foreground md:inline">·</span
    ><span class="whitespace-nowrap text-muted-foreground tabular-nums"
      >{count()} · {left()}</span
    >
  </p>
  <Button
    variant="outline"
    size="sm"
    data-debate-stop
    class="shrink-0"
    onclick={onstop}><Icon icon="stop-square" />{t("Parar")}</Button
  >
</div>
