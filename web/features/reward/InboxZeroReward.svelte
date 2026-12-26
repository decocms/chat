<script lang="ts">
  // The inbox-zero reward (Gui, thread fd290244, option C): the photo of the day (the city of your time zone, else a
  // landscape) with your network on top: who you unblocked today, how many threads you closed, and your days at zero
  // in a row. The photo fills the whole panel (the caller places it, `absolute inset-0`; Gui, thread 4cdc181a msg 8906),
  // with the text over a scrim at its foot. It takes the place of an empty list (`children`, drawn when there is no
  // reward, then `footer`) only when you emptied it
  // today (model.ts rewardShows). `compact`: a room's empty "Pra você" and Conversas on a computer. `large`: the
  // phone's Inbox at zero.
  import { untrack, type Snippet } from "svelte";
  import Avatar from "../../lib/components/Avatar.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import type { DayPhoto } from "../../../shared/schemas";
  import {
    loadLog,
    localDay,
    onLogChange,
    rewardShows,
    rewardSummary,
    streak as streakOf,
    updateLog,
    withZero,
  } from "./model";
  import { dayPhoto } from "./photo";

  let {
    size,
    me,
    open,
    room,
    t,
    avatarVersion,
    class: className,
    children,
    footer,
  }: {
    size: "compact" | "large";
    /** Your email: the log is per person. */
    me: string;
    /** The threads still open for you in this list (the reward shows at 0). */
    open: number;
    /** One room's threads only (a room's "Pra você"); none: every room. */
    room?: string;
    t: (text: string, vars?: Record<string, string | number>) => string;
    avatarVersion?: (email: string) => number | null | undefined;
    class?: string;
    /** The list's own empty state, when there is no reward. */
    children?: Snippet;
    /** What stays under the list's empty state, and goes over the photo's foot with the reward (a room's open-threads pill). */
    footer?: Snippet;
  } = $props();

  const today = localDay(Date.now());
  let log = $state(untrack(() => loadLog(me, today)));
  $effect(() => {
    const who = me;
    log = loadLog(who, today);
    return onLogChange(() => (log = loadLog(who, today)));
  });
  const summary = $derived(rewardSummary(log, today, room));
  const shows = $derived(!!me && rewardShows(open, summary.threads));
  // A day the reward showed is a day at zero (the streak).
  $effect(() => {
    if (shows) untrack(() => updateLog(me, today, (l) => withZero(l, today)));
  });
  const streak = $derived(streakOf(log.zero, today));

  let photo = $state<DayPhoto | null>(null),
    shown = $state(false);
  $effect(() => {
    if (!shows) return;
    let live = true;
    void dayPhoto(size).then((p) => {
      if (live) photo = p;
    });
    return () => {
      live = false;
    };
  });

  const large = $derived(size === "large");
  const faces = $derived(summary.who.slice(0, large ? 8 : 5));
  const more = $derived(summary.who.length - faces.length);
  /** "Ana, Bruno e 2 agents": the people by first name, the agents counted. */
  const names = $derived.by(() => {
    const people = summary.who.flatMap((one) =>
      one.kind === "person" ? [one.name.split(" ")[0] || one.name] : [],
    );
    const agents = summary.who.length - people.length;
    const parts = people.slice(0, 3);
    const rest = people.length - parts.length;
    if (rest)
      parts.push(
        rest === 1 ? t("mais 1 pessoa") : t("mais {n} pessoas", { n: rest }),
      );
    if (agents)
      parts.push(agents === 1 ? t("1 agent") : t("{n} agents", { n: agents }));
    if (parts.length < 2) return parts[0] ?? "";
    return `${parts.slice(0, -1).join(", ")} ${t("e")} ${parts.at(-1)}`;
  });
  const stats = $derived(
    [
      summary.threads === 1
        ? t("1 thread fechada")
        : t("{n} threads fechadas", { n: summary.threads }),
      streak > 1 && t("{n} dias seguidos", { n: streak }),
    ].filter((part): part is string => !!part),
  );
</script>

{#if !shows}{@render children?.()}{@render footer?.()}{:else}<section
    data-inbox-zero-reward={size}
    aria-label={t("Tudo em dia")}
    class={cn(
      "relative isolate flex flex-col justify-end overflow-hidden bg-photo-scrim font-sans text-photo-foreground",
      large
        ? "min-h-80 gap-4 px-8 pt-8 pb-10 max-md:px-6"
        : "min-h-52 gap-2.5 p-4",
      className,
    )}
  >
    {#if photo}<img
        src={photo.url}
        alt=""
        decoding="async"
        referrerpolicy="no-referrer"
        onload={() => (shown = true)}
        class={cn(
          "absolute inset-0 -z-20 size-full object-cover transition-opacity duration-700 ease-out motion-reduce:transition-none",
          shown ? "opacity-100" : "opacity-0",
        )}
      />{/if}
    <!-- The scrim: the text stays legible on any photo, in light and dark (the photo's tokens do not change). -->
    <div
      aria-hidden="true"
      class="absolute inset-0 -z-10 bg-linear-to-t from-photo-scrim/95 via-photo-scrim/45 to-photo-scrim/5"
    ></div>

    <div class="flex items-center gap-1.5 text-photo-muted-foreground">
      <Icon icon="check-circle" size={large ? 16 : 13} />
      <span
        class={cn(
          "font-medium tracking-wide uppercase",
          large ? "text-xs" : "text-[10.5px]",
        )}>{room ? t("Pra você zerado") : t("Inbox zerado")}</span
      >
    </div>
    <h2
      class={cn(
        "m-0 font-medium tracking-tight text-balance",
        large
          ? "text-4xl max-md:text-[28px] max-md:leading-9"
          : "text-base leading-snug",
      )}
    >
      {names ? t("Você destravou {who}.", { who: names }) : t("Tudo em dia.")}
    </h2>
    {#if faces.length}<div data-reward-who class="flex items-center">
        {#each faces as one, index (one.kind === "person" ? `p:${one.email}` : `a:${one.name}`)}<span
            title={one.name}
            class={cn(
              "rounded-full ring-2 ring-photo-scrim",
              index && (large ? "-ml-2" : "-ml-1.5"),
            )}
            ><Avatar
              subject={one.kind === "person"
                ? {
                    kind: "person",
                    email: one.email,
                    version: avatarVersion?.(one.email),
                    name: one.name,
                  }
                : {
                    kind: "agent",
                    via: one.via,
                    mark: one.name === "vibe" ? "✦" : undefined,
                  }}
              size={large ? "sm" : "xs"}
            /></span
          >{/each}{#if more > 0}<span
            class={cn(
              "grid place-items-center rounded-full bg-photo-foreground/20 font-medium tabular-nums ring-2 ring-photo-scrim",
              large ? "-ml-2 size-8 text-xs" : "-ml-1.5 size-6 text-[10.5px]",
            )}>+{more}</span
          >{/if}
      </div>{/if}
    {#if stats.length}<p
        data-reward-stats
        class={cn(
          "m-0 text-photo-muted-foreground tabular-nums",
          large ? "text-sm" : "text-xs",
        )}
      >
        {stats.join(" · ")}
      </p>{/if}
    {#if photo}<p
        data-reward-credit
        class={cn(
          "m-0 text-pretty break-words text-photo-muted-foreground",
          large ? "text-xs" : "text-[10.5px]",
        )}
      >
        {#if photo.city}<span>{`${photo.city} · `}</span>{/if}<a
          href={photo.page}
          target="_blank"
          rel="noopener noreferrer"
          class="cursor-pointer text-inherit underline-offset-2 hover:underline"
          >{t("Foto: {author} / Wikimedia Commons, {license}", {
            author: photo.author,
            license: photo.license,
          })}</a
        >
      </p>{/if}
    {#if footer}<div class="mt-1">{@render footer()}</div>{/if}
  </section>{/if}
