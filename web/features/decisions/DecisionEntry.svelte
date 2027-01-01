<script lang="ts">
  import type { Decision, PanelProps } from "../../app/panels";
  import { agentVia } from "../../lib/components/agent";
  import Avatar from "../../lib/components/Avatar.svelte";
  import { issueText } from "./look";

  /** What was decided, by whom and when, and how its delete goes. */
  let {
    decision,
    label,
    clock,
    pending,
    issue,
    vb,
  }: {
    decision: Decision;
    /** Its kind: "decidido", "aprovado". */
    label: string;
    clock: Intl.DateTimeFormat;
    pending: boolean;
    issue: string | undefined;
    vb: PanelProps["vb"];
  } = $props();
</script>

<span class="block text-sm leading-5 whitespace-pre-wrap break-words">
  {decision.text}
</span>
<span
  class="mt-1.5 flex flex-wrap items-center gap-x-1 text-xs leading-4 text-muted-foreground"
>
  <span>{vb.t(label)} ·</span>
  {#if decision.email}<span
      data-decision-avatar
      class="relative mr-0.5 inline-flex shrink-0"
      ><Avatar
        subject={{
          kind: "person",
          email: decision.email,
          version: vb.avatarVersion(decision.email),
        }}
        size="2xs"
        data-avatar="person"
        class="size-4 shadow-[0_0_0_1.5px_var(--vb-background)]"
      />{#if decision.via}<Avatar
          subject={{ kind: "agent", via: agentVia(decision) }}
          size="3xs"
          tint
          class="absolute -right-1 -bottom-1 rounded-full text-[7px] shadow-[0_0_0_1.5px_var(--vb-background)]"
        />{/if}</span
    ><span class="break-words"
      >{vb.name(decision.email)}{decision.via ? ` · ${vb.t("via agent")}` : ""} ·</span
    >{:else}<span class="break-words">{decision.who} ·</span>{/if}
  <time datetime={new Date(decision.ts).toISOString()}
    >{clock.format(decision.ts)}</time
  >
</span>
{#if pending}<span
    role="status"
    class="block mt-1 text-xs text-muted-foreground"
  >
    {vb.t("Aguardando confirmação…")}
  </span>{/if}
{#if issue}<span
    role="alert"
    class="block mt-1 whitespace-pre-wrap break-words text-sm text-destructive-text"
  >
    {issueText(issue, vb.t)}
  </span>{/if}
