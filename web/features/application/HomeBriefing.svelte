<script lang="ts" module>
  const KBD =
    "rounded border border-border bg-background px-1.5 font-sans text-[11px] leading-[18px] text-muted-foreground";
</script>

<script lang="ts">
  // The Inbox's briefing (Pamela's v2): the date, a short title from the phrase bank, at most two sentences and at
  // most three buttons, over the one list (briefing.ts). It does not repeat the list: a button or a name in the
  // summary lights its row there (`onlight`), and opens it (`onopen`). On a computer it stands right of the list while
  // nothing is open; on a phone it is the Inbox tab, with bigger buttons and a way to the list (Conversas).
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import VibeCube from "../home/VibeCube.svelte";
  import {
    BRIEFING_BUTTONS,
    WEEKDAYS,
    briefingSummary,
    briefingTitle,
    localDay,
    sky,
    type BriefingCopy,
    type BriefingRequest,
  } from "./briefing";
  import { listRequests, type InboxListRow } from "./threadInbox";
  let {
    rows,
    t,
    locale,
    now,
    phone = false,
    total = 0,
    onopen,
    onlight,
    onlist,
  }: {
    /** The one list, in its order: the briefing reads its requests. */
    rows: readonly InboxListRow[];
    t: BriefingCopy;
    locale: string;
    /** The device's clock (ms): the date line and the phrase. */
    now: number;
    /** The phone's Inbox tab: 48px buttons and the way to Conversas. */
    phone?: boolean;
    /** How many conversations the list has (the phone's "Ver conversas · N"). */
    total?: number;
    onopen: (row: InboxListRow) => void;
    /** A button or a name points at a row (its key), or nothing (null). */
    onlight?: (key: string | null) => void;
    /** The phone: go to the list. */
    onlist?: () => void;
  } = $props();
  type Request = InboxListRow & { request: BriefingRequest };
  const requests = $derived(listRequests(rows) as Request[]);
  const date = $derived(new Date(now));
  const hour = $derived(date.getHours());
  // Who waits the longest on a message for you (only a person: a task or your agent has no name to say).
  const waiting = $derived(
    requests
      .filter((row) => row.request.who)
      .sort((a, b) => a.request.ts - b.request.ts)[0] ?? null,
  );
  const title = $derived(
    briefingTitle(
      {
        n: requests.length,
        quick: !!requests[0]?.request.quick,
        urgent: requests.filter((row) => row.request.kind === "b").length,
        hour,
        dow: date.getDay(),
        waitName: waiting?.request.who ?? null,
        waitHours: waiting ? (now - waiting.request.ts) / 3_600_000 : 0,
      },
      t,
      localDay(date),
    ),
  );
  const placeOf = (row: InboxListRow) =>
    row.kind === "thread" ? row.item.title : row.pinned ? t("Você") : row.title;
  const summary = $derived(
    requests.length
      ? briefingSummary(
          requests.map((row) => ({
            key: row.key,
            request: row.request,
            title: row.kind === "thread" ? row.item.title : null,
          })),
          t,
        )
      : [
          [
            {
              text: t(
                "Nada te esperando. O que anda sem você continua na lista.",
              ),
            },
          ],
        ],
  );
  const buttons = $derived(requests.slice(0, BRIEFING_BUTTONS));
  const more = $derived(Math.max(0, requests.length - BRIEFING_BUTTONS));
  const dateLine = $derived(
    `${t(WEEKDAYS[date.getDay()]!)}, ${new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "long",
    }).format(date)}`,
  );
  const byKey = (key: string) => rows.find((row) => row.key === key);
  const light = (key: string | null) => onlight?.(key);
</script>

<section
  data-home-briefing
  data-briefing-rule={title.rule}
  aria-label={t("Caixa de entrada")}
  class={cn(
    "flex h-full min-h-0 flex-col overflow-auto font-sans text-foreground",
    phone ? "px-5 pt-4 pb-28" : "items-center justify-center px-10 py-14",
  )}
>
  <div class={cn("flex w-full flex-col", !phone && "max-w-[540px]")}>
    {#if !requests.length}<span
        data-briefing-zero
        class="mb-5 grid size-14 place-items-center rounded-2xl bg-brand-lime-tint"
        ><VibeCube size="base" /></span
      >{/if}
    <p
      data-briefing-date
      class="m-0 flex items-center gap-2 text-sm text-muted-foreground"
    >
      <Icon
        icon={sky(hour)}
        size={16}
        class={cn(
          "shrink-0",
          sky(hour) === "moon-01"
            ? "text-brand-purple-text"
            : sky(hour) === "sun"
              ? "text-brand-yellow-dark"
              : "text-warning",
        )}
      />{dateLine}
    </p>
    <h1
      data-briefing-title
      class={cn(
        "m-0 mt-2 font-medium tracking-tight text-balance",
        phone ? "text-[1.75rem] leading-9" : "text-[2rem] leading-10",
      )}
    >
      {title.text}
    </h1>
    {#if summary.length}<p
        data-briefing-summary
        class={cn(
          "m-0 mt-3 text-muted-foreground",
          phone ? "text-base leading-6" : "text-[17px] leading-7",
        )}
      >
        {#each summary as sentence, s (s)}{#if s}{" "}{/if}{#each sentence as part, p (p)}{#if part.key}{@const key =
                part.key}<button
                type="button"
                data-briefing-name={key}
                class="cursor-pointer border-0 bg-transparent p-0 font-[inherit] text-foreground underline decoration-border decoration-1 underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-ring"
                onpointerenter={() => light(key)}
                onpointerleave={() => light(null)}
                onfocus={() => light(key)}
                onblur={() => light(null)}
                onclick={() => {
                  const row = byKey(key);
                  if (row) onopen(row);
                }}>{part.text}</button
              >{:else}{part.text}{/if}{/each}{/each}
      </p>{/if}
    {#if buttons.length}<div
        data-briefing-actions
        class={cn("mt-6 flex gap-2", phone ? "flex-col" : "flex-wrap")}
      >
        {#each buttons as row, index (row.key)}<button
            type="button"
            data-briefing-action={row.key}
            class={cn(
              "flex min-w-0 cursor-pointer items-center gap-2 rounded-full border font-sans text-sm font-medium outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring",
              phone
                ? "h-12 w-full rounded-control px-4 text-base"
                : "h-10 max-w-full px-4",
              index === 0
                ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90"
                : "border-border bg-background text-foreground hover:bg-muted",
            )}
            onpointerenter={() => light(row.key)}
            onpointerleave={() => light(null)}
            onfocus={() => light(row.key)}
            onblur={() => light(null)}
            onclick={() => onopen(row)}
            ><span class="shrink-0">{t(row.request.verb)}</span><span
              class={cn(
                "min-w-0 truncate font-normal",
                index === 0 ? "opacity-80" : "text-muted-foreground",
              )}>{placeOf(row)}</span
            >{#if phone}<Icon
                icon="chevron-right"
                size={16}
                class="ml-auto shrink-0 opacity-60"
              />{/if}</button
          >{/each}
      </div>
      {#if more}<p
          data-briefing-more
          class="m-0 mt-4 flex items-center gap-2 text-sm text-muted-foreground"
        >
          <span class="size-2 shrink-0 rounded-full bg-special"></span>{more ===
          1
            ? t("+1 marcado na lista")
            : t("+{n} marcados na lista", { n: more })}
        </p>{/if}
    {:else}<p
        data-briefing-quiet
        class="m-0 mt-5 text-sm text-muted-foreground"
      >
        {t("Se chegar algo, aparece aqui.")}
      </p>{/if}
    {#if phone}{#if onlist}<button
          type="button"
          data-briefing-list
          class="mt-8 flex cursor-pointer items-center gap-1.5 self-start border-0 bg-transparent p-0 font-sans text-sm text-muted-foreground hover:text-foreground"
          onclick={() => onlist?.()}
          >{t("Ver conversas")}{#if total}<span class="tabular-nums"
              >· {total}</span
            >{/if}<Icon icon="arrow-right" size={14} /></button
        >{/if}
    {:else}<p
        data-briefing-keys
        aria-hidden="true"
        class="m-0 mt-12 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground"
      >
        <span class="flex items-center gap-1"
          ><kbd class={KBD}>J</kbd><kbd class={KBD}>K</kbd>{t(
            "anda na lista",
          )}</span
        ><span class="flex items-center gap-1"
          ><kbd class={KBD}>↵</kbd>{t("abre")}</span
        ><span class="flex items-center gap-1"
          ><kbd class={KBD}>Esc</kbd>{t("volta pra cá")}</span
        >
      </p>{/if}
  </div>
</section>
