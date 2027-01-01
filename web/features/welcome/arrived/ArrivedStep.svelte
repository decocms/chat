<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import type { ApplicationLanguage } from "../../application/copy";
  import { welcomeText } from "../copy";
  import type { Step } from "./stage";
  let {
    lang,
    step,
    agent,
  }: { lang: ApplicationLanguage; step: Step; agent: string } = $props();
  const words = () => welcomeText(lang, step.key, { agent });
</script>

<li
  class={["flex items-center gap-2", step.state === "now" && "text-foreground"]}
  data-step={step.state}
>
  {#if step.state === "done"}<Icon
      icon="check-circle"
      size={14}
      class="text-success"
    />{:else if step.state === "now"}<Spinner class="size-3.5" />{:else}<span
      class="size-3.5 shrink-0 rounded-full border-[1.5px] border-input"
    ></span>{/if}{words()}
</li>
