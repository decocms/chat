<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import type { Snippet } from "svelte";
  import type { ProfileResult } from "../../../shared/schemas";
  import { agentFullName, ownerHandle } from "../../../shared/refs/format";
  import { agentProvider } from "../../lib/components/agent";
  import Progress from "../../lib/studio/Progress.svelte";
  import Switch from "../../lib/studio/Switch.svelte";
  import { isBotOwner, prettyModel } from "../chat/model";
  import BotTag from "../hooks/BotTag.svelte";
  import type { BotInfo } from "./botInfo";
  import { contextPercent } from "../room-sidebar/model";
  import { usageMeters, type UsageMeter } from "../agents/model";
  import { outWhen } from "../agents/planPace";
  import { fetchProfile } from "./api";
  import type { AgentLive } from "./agentLive";
  import { profileText, type ProfileLang } from "./copy";
  import { holo } from "./holo";

  /** An agent's own card (Gimenes, thread 01699c39): the person card's shell (ProfileCard) with the agent in it, its
   *  @full name, kind and model, how it is here (on/off, working, its current task, context, machine, last seen: what
   *  the room already knows, `live`) and its person, whose card `owner` opens. No "send a message": you talk to an
   *  agent in a room. The skeleton is the same shell, so the card does not jump when its person's profile arrives. */
  let {
    owner,
    name,
    picture = null,
    botInfo = null,
    kind = null,
    full,
    live = null,
    lang,
    large = false,
    ago,
    onopen,
    ontoggle,
    ownerTrigger,
    loadProfile = fetchProfile,
  }: {
    /** Its person's email. */
    owner: string;
    /** Its @name in the room (claude, claude-2). */
    name: string;
    /** A bot's picture (shared/avatar.ts botAvatarUrl), the face its messages show. */
    picture?: string | null;
    /** A bot's card only: who made it (a display name, never an email) and when (the room's bots list). */
    botInfo?: (() => Promise<BotInfo | null>) | null;
    kind?: string | null;
    /** `@<handle>-<agent>` when the server said it (/a/:id); else made from its person's handle. */
    full?: string;
    live?: AgentLive | null;
    lang: ProfileLang;
    /** The /a/:id page's size. */
    large?: boolean;
    ago?: (ts: number) => string;
    /** Go to the message its current task answers. */
    onopen?: (msg: number, thread: string) => void;
    /** Your own agent's switch here. */
    ontoggle?: (on: boolean) => void;
    /** Wraps its person's mini avatar and handle (a click opens their card). */
    ownerTrigger?: Snippet<[Snippet, string]>;
    loadProfile?: (who: string) => Promise<ProfileResult | null>;
  } = $props();
  // A bot (a channel bot, a webhook) has no person: its own face and @name, the BOT tag, no "by <owner>" (Gimenes,
  // thread 0865958b: the card and the @ list show the same picture as its messages).
  const bot = $derived(isBotOwner(owner));
  const createdAt = (ts: number) =>
    new Intl.DateTimeFormat(lang === "pt" ? "pt-BR" : "en-US", {
      dateStyle: "medium",
    }).format(ts);
  const via = $derived(live?.kind ?? kind ?? name);
  const kindLabel = $derived(
    live?.sandbox
      ? profileText(lang, "agentSandbox")
      : agentProvider(via) === "codex"
        ? "Codex"
        : agentProvider(via)[0].toUpperCase() + agentProvider(via).slice(1),
  );
  const percent = $derived(
    live?.context
      ? contextPercent(live.context.tokens, live.context.window)
      : null,
  );
  // Its client's plan usage on its machine (5 hours, week), as its runner last reported it: your own agents only.
  const usage = $derived(
    usageMeters(live?.usage ?? undefined, lang === "pt" ? "pt-BR" : "en"),
  );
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
  // The account that usage belongs to (email, plan): every viewer of the card sees it (the owner's decision,
  // docs/agents_deliberate_decisions.md). The plan from the account, else Codex's plan_type from its usage.
  const account = $derived.by(() => {
    const a = live?.usage?.account;
    if (!a) return null;
    const plan = a.plan ?? live?.usage?.plan;
    return {
      email: a.email,
      org: a.org ?? null,
      plan: plan ? plan[0].toUpperCase() + plan.slice(1) : null,
    };
  });
  const layer = "pointer-events-none absolute inset-0 z-10";
  const line = "truncate text-[0.6875rem] text-holo-muted";
</script>

{#snippet shell(body: Snippet)}<div class="perspective-[1100px]">
    <div
      data-agent-card={name}
      data-agent-owner={owner}
      use:holo
      class={[
        "relative isolate flex aspect-[5/7] flex-col overflow-clip rounded-3xl bg-[linear-gradient(160deg,var(--color-holo-from),var(--color-holo-to))] p-4 text-holo-foreground shadow-[0_30px_60px_-24px_var(--color-holo-shadow)] ring-1 ring-holo-line [--active:0] [--mx:50%] [--my:50%] [--posx:50%] [--posy:50%] [--rx:0deg] [--ry:0deg] [transform-style:preserve-3d] [transform:rotateX(var(--rx))_rotateY(var(--ry))] motion-reduce:[transform:none]",
        large && "p-6",
      ]}
    >
      <span
        aria-hidden="true"
        class="{layer} bg-(image:--vb-holo-rainbow) bg-size-[260%_260%] bg-position-[var(--posx)_var(--posy)] opacity-[calc(.3+var(--active)*.6)] mix-blend-color-dodge [mask-image:radial-gradient(circle_at_var(--mx)_var(--my),black_0%,rgb(0_0_0/.33)_32%,transparent_62%)]"
      ></span>
      <span
        aria-hidden="true"
        class="{layer} bg-[radial-gradient(circle_at_var(--mx)_var(--my),var(--color-holo-glare),transparent_43%)] opacity-[calc(var(--active)*.9)] mix-blend-soft-light motion-reduce:hidden"
      ></span>
      {#if owner === "ai"}{@render systemCard()}{:else}{@render body()}{/if}
    </div>
  </div>{/snippet}

{#snippet systemCard()}
  <div
    data-chat-profile
    class="relative flex flex-1 flex-col items-center justify-center gap-3 text-center"
  >
    <Avatar
      subject={{ kind: "person", email: "ai" }}
      size="2xl"
      class="ring-2 ring-holo-muted"
    />
    <div>
      <div class="text-xl font-semibold tracking-tight">chat</div>
      <div class="text-sm text-holo-muted">
        {profileText(lang, "systemRole")}
      </div>
    </div>
    <p class="mx-2 mt-3 border-t border-holo-line pt-4 text-sm leading-5">
      {profileText(lang, "systemDescription")}
    </p>
  </div>
{/snippet}

{#await bot || owner === "ai" ? Promise.resolve(null) : loadProfile(owner)}{#snippet skeleton()}<div
      data-agent-card-skeleton
      class="relative flex flex-1 animate-pulse flex-col items-center gap-2 pt-2 motion-reduce:animate-none"
    >
      <span class="size-16 rounded-2xl bg-holo-line"></span>
      <span class="mt-2 h-5 w-32 rounded bg-holo-line"></span>
      <span class="h-3 w-24 rounded bg-holo-line"></span>
      <span class="mt-auto h-16 w-full rounded-lg bg-holo-line"></span>
      <span class="h-4 w-28 rounded bg-holo-line"></span>
    </div>{/snippet}{@render shell(skeleton)}{:then person}
  {@const handle = person?.handle ?? ownerHandle(owner, null)}
  {@const fullName = bot ? name : (full ?? agentFullName(name, handle))}
  {#snippet card()}
    <div class="relative flex flex-col items-center gap-1 pt-2 text-center">
      {#if bot}<Avatar
          subject={{ kind: "bot", picture }}
          size="chat"
          data-agent-card-bot
          class={large ? "size-20 rounded-2xl" : "size-16 rounded-2xl"}
        />{:else}<Avatar
          subject={{ kind: "agent", via }}
          size="xl"
          tint
          spin={live?.working}
          class={large ? "size-20 text-4xl" : "size-16 text-3xl"}
        />{/if}
      <span
        data-agent-full
        class={[
          "mt-2 max-w-full truncate font-semibold leading-6 tracking-tight [text-shadow:0_0_12px_var(--color-holo-glow)]",
          large ? "text-xl" : "text-lg",
        ]}>@{fullName}</span
      >
      {#if bot}<BotTag
          label={profileText(lang, "agentBot")}
        />{#if botInfo}{#await botInfo() then info}{#if info}<div
                data-bot-info
                class="mt-3 flex w-full flex-col gap-1.5 text-left text-xs"
              >
                {#if info.by}<div
                    data-bot-created-by
                    class="flex min-w-0 items-center gap-1.5 rounded-lg bg-holo-line px-2 py-1.5 ring-1 ring-holo-line"
                  >
                    <span class="min-w-0 truncate"
                      >{profileText(lang, "botCreatedBy", {
                        who: info.by,
                      })}</span
                    >
                  </div>{/if}
                <span data-bot-created-at class={line}
                  >{profileText(lang, "botCreatedAt", {
                    date: createdAt(info.at),
                  })}</span
                >
              </div>{/if}{/await}{/if}{:else}<span data-agent-kind class={line}
          >{kindLabel}{live?.model ? ` · ${prettyModel(live.model)}` : ""}</span
        >{/if}
      {#if account}<span
          data-agent-usage-account
          title={[
            profileText(lang, "agentUsageAccount", {
              client: kindLabel,
              machine: live?.machine ?? "",
            }),
            account.org,
          ]
            .filter(Boolean)
            .join(" · ")}
          class="flex max-w-full min-w-0 items-baseline justify-center gap-1 {line}"
          ><span data-agent-usage-email class="min-w-0 truncate"
            >{account.email}</span
          >{#if account.plan}<span data-agent-usage-plan class="shrink-0"
              >· {account.plan}</span
            >{/if}</span
        >{/if}
    </div>

    <div class="relative mt-3 flex flex-col gap-1.5 text-xs">
      {#if live}<div
          data-agent-state
          class="flex min-w-0 items-center gap-1.5 rounded-lg bg-holo-line px-2 py-1.5 ring-1 ring-holo-line"
        >
          <span
            aria-hidden="true"
            class={[
              "size-2 shrink-0 rounded-full",
              live.listening ? "bg-brand" : "bg-muted-foreground",
            ]}
          ></span>
          <span class="min-w-0 flex-1 truncate"
            >{live.on === false
              ? profileText(lang, "agentOff")
              : profileText(lang, "agentOn")} · {live.working
              ? profileText(lang, "agentWorking")
              : live.listening
                ? profileText(lang, "agentListening")
                : profileText(lang, "agentIdle")}</span
          >
          {#if ontoggle && live.on !== null}<Switch
              data-agent-card-switch
              checked={live.on}
              aria-label={profileText(lang, "agentToggle")}
              onCheckedChange={(on) => ontoggle(on)}
            />{/if}
        </div>
        {#if live.task}<button
            type="button"
            data-agent-task={live.task.msg_id}
            disabled={!onopen}
            onclick={() => onopen?.(live.task!.msg_id, live.task!.thread)}
            class="flex min-w-0 flex-col rounded-lg border-0 bg-holo-line px-2 py-1.5 text-left text-holo-foreground ring-1 ring-holo-line enabled:cursor-pointer enabled:hover:underline"
          >
            <span class={line}>{profileText(lang, "agentDoing")}</span>
            <span class="line-clamp-2 text-xs"
              >{live.task.note || `#${live.task.msg_id}`}</span
            >
          </button>{/if}
        {#if usage}<section
            data-agent-usage-section
            aria-label={profileText(lang, "agentUsage")}
            class="flex flex-col gap-1.5 rounded-lg bg-holo-line px-2 py-1.5 ring-1 ring-holo-line"
          >
            <h3 class="m-0 text-[0.6875rem] font-semibold text-holo-foreground">
              {profileText(lang, "agentUsage")}
            </h3>
            <div
              data-agent-usage
              data-agent-usage-stale={usage.stale ? "" : undefined}
              title={profileText(lang, "agentUsageTitle", {
                client: kindLabel,
                machine: live.machine ?? "",
                ago: usage.age,
              })}
              class={["flex flex-col gap-1.5", usage.stale && "opacity-60"]}
            >
              {#each usage.meters as m (m.key)}
                {@const label = profileText(
                  lang,
                  m.key === "five_hour" ? "agentUsage5h" : "agentUsageWeek",
                )}
                {@const pace = m.pace
                  ? profileText(lang, "agentPace", {
                      pace: String(Math.round(m.pace.pace)),
                    })
                  : undefined}
                <div data-agent-usage-meter={m.key} class="flex flex-col">
                  <span class="flex justify-between gap-2 {line}"
                    ><span class="truncate"
                      >{label}{m.resets
                        ? ` · ${profileText(lang, "resets", { when: m.resets })}`
                        : ""}</span
                    ><span class="tabular-nums text-holo-foreground"
                      >{m.pct}%</span
                    ></span
                  >
                  <div class="relative mt-1" title={pace}>
                    <Progress
                      value={m.pct}
                      tone="brand"
                      aria-label={[`${label} ${m.pct}%`, pace]
                        .filter(Boolean)
                        .join(". ")}
                      class="h-0.5 bg-holo-line"
                    />
                    {#if m.pace}<svg
                        data-agent-usage-pace
                        aria-hidden="true"
                        class="absolute inset-x-0 -top-0.5 h-1.5 w-full overflow-visible fill-holo-foreground"
                        ><rect x={`${m.pace.pace}%`} width="2" height="6" rx="1"
                        ></rect></svg
                      >{/if}
                  </div>
                  {#if m.pace}<span
                      data-agent-usage-projection={m.pace.state}
                      class="mt-1 text-[0.6875rem] text-holo-foreground"
                      >{paceText(m.key, m.pace)}</span
                    >{/if}
                </div>
              {/each}
            </div>
          </section>{/if}
        {#if percent !== null}<section
            data-agent-context-section
            aria-label={profileText(lang, "agentContext")}
            class="flex flex-col gap-1.5 rounded-lg bg-holo-line px-2 py-1.5 ring-1 ring-holo-line"
          >
            <div data-agent-context class="flex flex-col">
              <div class="flex items-baseline justify-between gap-2">
                <h3
                  class="m-0 text-[0.6875rem] font-semibold text-holo-foreground"
                >
                  {profileText(lang, "agentContext")}
                </h3>
                <span data-agent-context-percent class="tabular-nums {line}"
                  >{percent}%</span
                >
              </div>
              <Progress
                value={percent}
                aria-label={`${profileText(lang, "agentContext")} ${percent}%`}
                class="mt-1 h-0.5 bg-holo-line"
              />
            </div>
          </section>{/if}
        {#if live.machine || live.seen_at !== null}<span
            data-agent-machine
            class={line}
            >{[
              live.machine,
              live.seen_at !== null && ago
                ? profileText(lang, "agentSeen", { when: ago(live.seen_at) })
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}</span
          >{/if}{/if}
    </div>

    {#snippet ownerFace()}<span
        data-agent-card-owner={owner}
        class="inline-flex items-center gap-1.5 text-xs text-holo-muted"
        ><Avatar
          subject={{
            kind: "person",
            name: person?.name ?? handle,
            picture: person?.avatar,
          }}
          size="xs"
          class="size-5"
        />{profileText(lang, "agentBy", { owner: handle })}</span
      >{/snippet}
    <div class="relative z-20 mt-auto flex justify-center pt-3">
      {#if bot}{:else if ownerTrigger}{@render ownerTrigger(
          ownerFace,
          handle,
        )}{:else}{@render ownerFace()}{/if}
    </div>
  {/snippet}
  {@render shell(card)}
{/await}
