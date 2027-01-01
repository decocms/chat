<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import AgentLogo from "../agents/AgentLogo.svelte";
  import { machineLabel } from "../agents/wizard";
  import { homeText } from "../home/copy";
  import { clientName, type LigarOption } from "./agents";
  /** An agent on one of your open computers that was never in this room, and "Ligar como @nome". */
  let {
    option,
    lang,
    disabled,
    onjoin,
  }: {
    option: LigarOption;
    lang: "pt" | "en";
    disabled: boolean;
    onjoin: (option: LigarOption) => void;
  } = $props();
  const text = (key: Parameters<typeof homeText>[1]) => homeText(lang, key);
  const joinAs = () =>
    homeText(lang, "smartAgentLigarAs", { name: option.name });
  const join = () => onjoin(option);
</script>

<li
  data-smart-agent="never"
  data-smart-agent-option={option.name}
  class="flex flex-col gap-2 px-3 py-3"
>
  <span class="flex items-center gap-3"
    ><AgentLogo kind={option.kind} dim /><span
      class="flex min-w-0 flex-1 flex-col"
      ><span class="truncate text-sm"
        ><b class="font-medium">{clientName(option.kind)}</b>
        <span class="text-muted-foreground">@{option.name}</span></span
      ><span class="truncate text-xs text-muted-foreground"
        >{machineLabel(option.machine.name, lang)}{#if option.local}
          · {text("smartAgentThisComputer")}{/if}</span
      ></span
    ><span class="shrink-0 text-xs text-muted-foreground"
      >{text("smartAgentNever")}</span
    ></span
  >
  <span class="flex flex-wrap items-center gap-2 pl-12.5"
    ><Button
      size="sm"
      data-smart-agent-ligar={option.name}
      {disabled}
      onclick={join}>{joinAs()}</Button
    ><span class="text-xs text-muted-foreground"
      >{text("smartAgentLigarHint")}</span
    ></span
  >
</li>
