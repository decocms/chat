<script lang="ts">
  import Progress from "../../lib/studio/Progress.svelte";
  import { cn } from "../../lib/studio/utils";
  import { usageMeters, type UsageMeter } from "../agents/model";
  import { outWhen } from "../agents/planPace";
  import type { AgentLive } from "./agentLive";
  import { profileText, type ProfileLang } from "./copy";

  /** An agent's plan usage (5 hours, week) as its runner last reported it: your own agents only (`live.usage`). Each
   *  meter is a bar with the pace tick (how much of the window has passed) and, in full, the projection sentence.
   *  The agent card (`AgentCard`, `tone="holo"`) and Equipe's agents card (`TeamAgentsCard`, full or `mini`) use it. */
  let {
    usage,
    lang,
    client,
    machine,
    tone = "plain",
    mini = false,
  }: {
    usage: AgentLive["usage"];
    lang: ProfileLang;
    /** The client's name, for the title ("Claude"). */
    client: string;
    machine: string | null;
    tone?: "holo" | "plain";
    /** One line: 5h and Semana side by side, no reset and no projection. */
    mini?: boolean;
  } = $props();
  const meters = $derived(
    usageMeters(usage ?? undefined, lang === "pt" ? "pt-BR" : "en"),
  );
  const holo = $derived(tone === "holo");
  const line = $derived(
    cn(
      "truncate text-[0.6875rem]",
      holo ? "text-holo-muted" : "text-muted-foreground",
    ),
  );
  const strong = $derived(
    holo ? "text-holo-foreground" : "text-popover-foreground",
  );
  const track = $derived(holo ? "h-0.5 bg-holo-line" : "h-1 bg-muted");
  const tick = $derived(holo ? "fill-holo-foreground" : "fill-foreground");
  const label = (key: UsageMeter["key"]) =>
    profileText(lang, key === "five_hour" ? "agentUsage5h" : "agentUsageWeek");
  const paceTitle = (m: UsageMeter) =>
    m.pace
      ? profileText(lang, "agentPace", {
          pace: String(Math.round(m.pace.pace)),
        })
      : undefined;
  /** The conclusion of a meter's projection, in one sentence. */
  const paceText = (
    key: UsageMeter["key"],
    pace: NonNullable<UsageMeter["pace"]>,
  ) =>
    pace.state === "left"
      ? profileText(lang, "agentPaceLeft", { left: String(pace.left) })
      : pace.state === "out"
        ? profileText(lang, "agentPaceOut", {
            when: outWhen(key, pace.out, lang),
          })
        : profileText(lang, "agentPaceOn");
</script>

{#snippet bar(m: UsageMeter)}<div
    class={cn("relative", mini ? "min-w-0 flex-1" : "mt-1")}
    title={paceTitle(m)}
  >
    <Progress
      value={m.pct}
      tone="brand"
      aria-label={[`${label(m.key)} ${m.pct}%`, paceTitle(m)]
        .filter(Boolean)
        .join(". ")}
      class={track}
    />
    {#if m.pace}<svg
        data-agent-usage-pace
        aria-hidden="true"
        class={cn(
          "absolute inset-x-0 h-1.5 w-full overflow-visible",
          holo ? "-top-0.5" : "-top-px",
          tick,
        )}><rect x={`${m.pace.pace}%`} width="2" height="6" rx="1"></rect></svg
      >{/if}
  </div>{/snippet}

{#if meters}{@const title = profileText(lang, "agentUsageTitle", {
    client,
    machine: machine ?? "",
    ago: meters.age,
  })}{#if mini}<div
      data-agent-usage
      data-agent-usage-mini
      data-agent-usage-stale={meters.stale ? "" : undefined}
      {title}
      class={cn("grid grid-cols-2 gap-4", meters.stale && "opacity-60")}
    >
      {#each meters.meters as m (m.key)}<div
          data-agent-usage-meter={m.key}
          class="flex min-w-0 items-center gap-1.5 text-[0.6875rem]"
        >
          <span class="shrink-0 text-muted-foreground">{label(m.key)}</span>
          {@render bar(m)}
          <span class={cn("shrink-0 tabular-nums", strong)}>{m.pct}%</span>
        </div>{/each}
    </div>{:else}<section
      data-agent-usage-section
      aria-label={profileText(lang, "agentUsage")}
      class={cn(
        "flex flex-col gap-1.5",
        holo && "rounded-lg bg-holo-line px-2 py-1.5 ring-1 ring-holo-line",
      )}
    >
      <h3 class={cn("m-0 text-[0.6875rem] font-semibold", strong)}>
        {profileText(lang, "agentUsage")}
      </h3>
      <div
        data-agent-usage
        data-agent-usage-stale={meters.stale ? "" : undefined}
        {title}
        class={cn("flex flex-col gap-1.5", meters.stale && "opacity-60")}
      >
        {#each meters.meters as m (m.key)}
          <div data-agent-usage-meter={m.key} class="flex flex-col">
            <span class={cn("flex justify-between gap-2", line)}
              ><span class="truncate"
                >{label(m.key)}{m.resets
                  ? ` · ${profileText(lang, "resets", { when: m.resets })}`
                  : ""}</span
              ><span class={cn("tabular-nums", strong)}>{m.pct}%</span></span
            >
            {@render bar(m)}
            {#if m.pace}<span
                data-agent-usage-projection={m.pace.state}
                class={cn(
                  "mt-1 text-[0.6875rem]",
                  !holo && m.pace.state === "out" ? "text-warning" : strong,
                )}>{paceText(m.key, m.pace)}</span
              >{/if}
          </div>
        {/each}
      </div>
    </section>{/if}{/if}
