<script lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import type { Message } from "../../../shared/room";
  import type { InboxBrief } from "../../../shared/inboxBrief";
  import type { ChatBridge } from "../../app/chatTypes";
  import Button from "../../lib/studio/Button.svelte";
  import Checkbox from "../../lib/studio/Checkbox.svelte";
  import Drawer from "../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../lib/studio/DrawerContent.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import SheetTitle from "../../lib/studio/SheetTitle.svelte";
  import { cn } from "../../lib/studio/cn";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import { BOX_ROWS, claimKeys, triageMinutes } from "./brief";
  import { ACTIONS, BOX, HEAD, LIST, MORE, ROW } from "./day/look";
  import { rowKey } from "./day/rowKeys";
  import { BriefDay } from "./day/day.svelte";
  import { RowPress } from "./day/press.svelte";
  import type { BriefPort, BriefSource } from "./day/summary.svelte";
  import { briefWords } from "./day/words";
  import TriageFocus from "./TriageFocus.svelte";
  import UndoBar from "./UndoBar.svelte";
  /**
   * chat's summary of the day in the smart Inbox (shared/inboxBrief.ts; approved mock v5, Pamela m7690, deco.chat
   * thread 2ab5c1c0): the greeting with the counts, "Triar agora" on top (optional), then every box at once, each one
   * short ("Precisa de você" 3 rows, "Parecem concluídas" and "Paradas" 2, each with its own "+N mais"). Each row is one
   * title and "what · since"; a click opens its thread. On a computer, hover or focus shows its actions: Concluir (E),
   * Adiar (S) and Dispensar (D) on what needs you, ✓ and "Não fechar" (M) on what looks done, "Lembrar" on what is
   * stuck. On a phone a long press opens them in a sheet. "Dispensar N paradas…" (deco.chat thread 732daf8a, C) opens a
   * list to review. Every action goes to the server at once; a refused one comes back with its error. Concluir, Adiar,
   * Dispensar and Manter aberta have 5 s of "Desfazer" (UndoBar, Z or ⌘Z; deco.chat thread 1bc9d93e). "N dispensadas ·
   * ver" lists what you dismissed today, with "Trazer de volta".
   * "Triar agora" (T) is a focus mode (TriageFocus), a continuous queue (thread 1bc9d93e, direction B): what gets a new
   * answer while you triage joins it, next, with "voltou"; the top says "Feito hoje: N · N esperando". Esc goes back to
   * the summary, where it says "Continuar triagem". It ends when nothing is waiting: "Tudo em dia" (Dex, the counts, what
   * comes next; one line once seen). No agent needed.
   */
  const props: {
    brief: InboxBrief;
    message: Message;
    roomId: string;
    port: BriefPort;
    vb: ChatBridge;
  } = $props();
  const words = briefWords(
    (pt, vars) => props.vb.t(pt, vars),
    (ts) => props.vb.ago(ts),
  );
  const t = words.t;
  // Computer or phone: the app's one breakpoint (MOBILE_QUERY, Tailwind's md).
  const phone = new MediaQuery(MOBILE_QUERY);
  const source = (): BriefSource => ({
    id: `${props.roomId}:${props.message.id}`,
    brief: props.brief,
    port: props.port,
    t,
  });
  const day = new BriefDay(source);
  const { summary, triage, undo, dismissed } = day;
  const { sweep, reminder } = day;
  const press = new RowPress(() => !phone.current, summary.open);
  const lang = $derived(props.vb.locale?.startsWith("en") ? "en" : "pt");
  const wide = $derived(!phone.current);
  const icon = (book: string) => props.port.icon?.(book) ?? null;
  const groups = $derived(summary.groups);
  const more = summary.more;
  const parts = $derived(words.headline(groups.total));
  const counts = $derived(words.counts(summary.counts));
  const hello = () => {
    const { name } = props.brief;
    return `${words.hello(props.message.ts)}${name ? `, ${name}` : ""}`;
  };
  const triageState = () => {
    if (triage.on) return "on";
    return summary.allDone ? "end" : undefined;
  };
  $effect(() => claimKeys(props.message.id));
  const onkey = (event: KeyboardEvent) => day.key(event, props.message.id);
  const onRowKey = (event: KeyboardEvent) => rowKey(event, summary);
</script>

<!-- T opens the triage; while it is open, TriageFocus takes the keys (capture, before the sidebar's lists see them). -->
<svelte:window onkeydowncapture={onkey} />

{#snippet avatar(book: string, room: string)}<RoomAvatar
    title={room}
    icon={icon(book)}
    {lang}
    size="2xs"
    surface="background"
  />{/snippet}

{#snippet dismissedOpen()}<li>
    <button
      type="button"
      data-brief-dismissed-open
      class={MORE}
      onclick={() => dismissed.show()}
      ><Icon icon="eye-off" size={14} />{dismissed.rows.length === 1
        ? t("1 dispensada · ver")
        : t("{n} dispensadas · ver", { n: dismissed.rows.length })}</button
    >
  </li>{/snippet}

{#snippet moreRow(key: "needs" | "done" | "stuck", n: number)}<li>
    <button
      type="button"
      data-brief-more={key}
      class={MORE}
      onclick={() => summary.toggle(key)}
      >{#if more[key]}<Icon icon="chevron-up" size={14} />{t(
          "Mostrar menos",
        )}{:else}{t("+{n} mais", { n })}{/if}</button
    >
  </li>{/snippet}

<div
  data-smart-brief={props.brief.day}
  data-triage={triageState()}
  class="flex max-w-[40rem] flex-col gap-2.5 font-sans text-sm"
>
  <p
    data-brief-headline
    class={cn(
      "m-0 leading-6",
      summary.allDone ? "text-muted-foreground" : "text-foreground",
    )}
  >
    {hello()}.
    {#if parts.length}{#each parts as part, i (part.text)}{#if i > 0}{i ===
          parts.length - 1
            ? ` ${t("e")} `
            : ", "}{/if}{#if part.strong && !summary.allDone}<b
            class="font-semibold">{part.text}</b
          >{:else}{part.text}{/if}{/each}.{:else}{t(
        "Nada esperando você agora.",
      )}{/if}
  </p>

  {#if summary.allDone && summary.local.endSeen}
    <!-- "Tudo em dia", once seen: one line. -->
    <p
      data-brief-end="line"
      class="m-0 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground"
    >
      <Icon icon="check" size={14} class="shrink-0 text-success" /><span
        class="font-medium text-foreground">{t("Tudo em dia")}</span
      >{#if counts}<span>· {counts}</span>{/if}<button
        type="button"
        class="cursor-pointer underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        onclick={summary.back}>{t("voltar ao resumo")}</button
      >
    </p>
  {:else if summary.allDone}
    <!-- "Tudo em dia" (mock v5, note 6): Dex with no background, the counts and what comes next. No confetti. -->
    <section
      data-brief-end="card"
      aria-label={t("Tudo em dia")}
      class="overflow-hidden rounded-surface border border-border bg-card"
    >
      <div
        class="flex items-center gap-3.5 px-4 py-3.5 max-md:flex-col max-md:items-start"
      >
        <img
          src="/inbox/dex-relax.webp"
          alt=""
          width="132"
          height="97"
          class="-my-1.5 h-auto w-33 shrink-0 max-md:w-29"
        />
        <div class="min-w-0 flex-1">
          <b class="block text-base font-semibold tracking-[-0.01em]"
            >{t("Tudo em dia")}</b
          >
          <span
            data-brief-done-today
            class="block text-[13px] text-muted-foreground"
            >{t("Feito hoje: {n}", { n: summary.done })}</span
          >
          {#if counts}<span
              data-brief-counts
              class="block text-[13px] text-muted-foreground">{counts}</span
            >{/if}
        </div>
      </div>
      <div
        class="flex flex-col gap-2.5 border-t border-border px-4 pt-3 pb-3.5"
      >
        <p
          data-brief-next
          class="m-0 flex items-start gap-2.5 text-[13px] text-muted-foreground"
        >
          <Icon icon="sun" size={16} class="mt-0.5 shrink-0" /><span
            ><b class="font-medium text-foreground">{t("O que vem agora.")}</b>
            {words.next(summary.counts)}{#if dismissed.any}
              <button
                type="button"
                data-brief-dismissed-link
                class="cursor-pointer underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                onclick={() => {
                  summary.back();
                  dismissed.show();
                }}>{t("Ver as dispensadas")}</button
              >{/if}</span
          >
        </p>
        <div>
          <Button variant="outline" size="sm" onclick={summary.back}
            >{t("Voltar ao resumo")}</Button
          >
        </div>
      </div>
    </section>
  {:else}
    {#if summary.queue.length}<div
        data-brief-cta
        class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-surface border border-border bg-card p-3"
      >
        <Button
          data-brief-triage={summary.done ? "continue" : "start"}
          size="lg"
          class="rounded-full"
          onclick={day.startTriage}
          ><Icon icon="list" size={14} />{summary.done
            ? t("Continuar triagem")
            : t("Triar agora")}<kbd
            class="rounded border border-primary-foreground/30 px-1 text-[11px] leading-4 max-md:hidden"
            >T</kbd
          ></Button
        ><span class="text-[13px] text-muted-foreground"
          >{summary.done
            ? t("Feito hoje: {d} · {n} esperando", {
                d: summary.done,
                n: summary.queue.length,
              })
            : summary.queue.length === 1
              ? t("1 item · uns {m} min · opcional", { m: triageMinutes(1) })
              : t("{n} itens · uns {m} min · opcional", {
                  n: summary.queue.length,
                  m: triageMinutes(summary.queue.length),
                })}</span
        >
      </div>{/if}

    {#if counts}<p
        data-brief-handled
        class="m-0 flex items-center gap-2 text-[13px] text-muted-foreground"
      >
        <Icon icon="check" size={14} class="shrink-0 text-success" />{t(
          "Feito aqui: {list}",
          { list: counts },
        )}
      </p>{/if}

    <!-- svelte-ignore a11y_no_static_element_interactions (the keys of its rows' buttons, which are focusable) -->
    <div class="contents" onkeydown={onRowKey}>
      {#if groups.needs.length}<section
          data-brief-needs
          aria-label={t("Precisa de você")}
          class={BOX}
        >
          <h3 class={HEAD}>
            <Icon icon="alert-circle" size={14} />{t("Precisa de você")} · {groups
              .total.needs}
          </h3>
          <ul class={LIST}>
            {#each more.needs ? groups.needs : groups.needs.slice(0, BOX_ROWS.needs) as n (n.key)}{@const late =
                n.verb === "decide" &&
                Date.now() - n.since > 864e5}{@const row = n}
              <li
                data-brief-need={n.key}
                class="group flex min-w-0 items-center hover:bg-accent/40 has-focus-visible:bg-accent/40"
              >
                <button
                  type="button"
                  data-brief-row={n.key}
                  class={ROW}
                  title={n.line
                    ? `${n.who ? `${n.who}: ` : ""}${n.line}`
                    : n.title}
                  {...press.on(row)}
                  >{@render avatar(n.book, n.room)}<span
                    class="flex min-w-0 flex-1 flex-col leading-[1.3]"
                    ><span class="truncate">{n.title}</span><span
                      class={cn(
                        "flex min-w-0 items-center gap-1 truncate text-xs",
                        late
                          ? "text-destructive-text"
                          : "text-muted-foreground",
                      )}
                      >{words.verb(n.verb)} · {t("há {t}", {
                        t: words.age(n.since),
                      })}{#if n.back}<span class="text-muted-foreground">·</span
                        ><span
                          data-brief-back={n.back}
                          class="inline-flex min-w-0 items-center gap-1 truncate rounded-full bg-link/15 px-1.5 text-[11px] leading-4 text-link"
                          ><Icon icon="reverse-left" size={11} />{wide
                            ? `${t("voltou")}: ${words.back(n.back)}`
                            : t("voltou")}</span
                        >{/if}</span
                    ></span
                  ></button
                ><span class={ACTIONS}
                  ><IconButton
                    label={t("Concluir (E)")}
                    tooltipSide="top"
                    data-brief-need-conclude={n.key}
                    class="text-success hover:text-success"
                    onclick={() => summary.conclude(row)}
                    ><Icon icon="check" size={16} /></IconButton
                  ><IconButton
                    label={t("Adiar até amanhã 9h (S)")}
                    tooltipSide="top"
                    data-brief-need-snooze={n.key}
                    class="text-muted-foreground"
                    onclick={() => summary.snooze(row)}
                    ><Icon icon="clock" size={16} /></IconButton
                  ><IconButton
                    label={t("Dispensar até precisar de você (D)")}
                    tooltipSide="top"
                    data-brief-need-dismiss={n.key}
                    class="text-muted-foreground"
                    onclick={() => summary.dismiss(row)}
                    ><Icon icon="bell-off-01" size={16} /></IconButton
                  ></span
                >
              </li>{/each}
            {#if groups.needs.length > BOX_ROWS.needs}{@render moreRow(
                "needs",
                groups.needs.length - BOX_ROWS.needs,
              )}{/if}
            {#if summary.sweep.length && !sweep.open}<li>
                <button
                  type="button"
                  data-brief-sweep-open
                  class={MORE}
                  onclick={sweep.show}
                  ><Icon icon="bell-off-01" size={14} />{summary.sweep
                    .length === 1
                    ? t("Dispensar 1 parada…")
                    : t("Dispensar {n} paradas…", {
                        n: summary.sweep.length,
                      })}</button
                >
              </li>{/if}
            {#if dismissed.offered}{@render dismissedOpen()}{/if}
          </ul>
        </section>{:else if dismissed.offered}<ul class="m-0 list-none p-0">
          {@render dismissedOpen()}
        </ul>{/if}

      {#if dismissed.shown}<section
          data-brief-dismissed
          aria-label={t("Dispensadas hoje")}
          class={BOX}
        >
          <div
            class="flex items-start gap-2 border-b border-border py-2.5 pr-2 pl-3"
          >
            <div class="min-w-0 flex-1">
              <b class="font-semibold">{t("Dispensadas hoje")}</b>
              <p class="m-0 text-[12.5px] text-muted-foreground">
                {t(
                  "Saíram do Inbox só para você. Voltam sozinhas quando alguém precisar de você, ou agora, se trouxer de volta.",
                )}
              </p>
            </div>
            <IconButton
              label={t("Fechar")}
              size="icon-sm"
              class="text-muted-foreground"
              data-brief-dismissed-close
              onclick={() => dismissed.hide()}
              ><Icon icon="x" size={16} /></IconButton
            >
          </div>
          <ul class={LIST}>
            {#each dismissed.rows as d (d.key)}<li
                data-brief-dismissed-row={d.key}
                class="flex min-w-0 items-center gap-2.5 py-2 pr-2 pl-3"
              >
                {@render avatar(d.book, d.room)}<span
                  class="flex min-w-0 flex-1 flex-col leading-[1.3]"
                  ><span class="line-clamp-2 md:truncate">{d.title}</span><span
                    class="truncate text-xs text-muted-foreground"
                    ><span class="max-md:hidden">{d.room} · </span>{t(
                      "dispensada há {t}",
                      { t: words.age(d.since) },
                    )}</span
                  ></span
                ><Button
                  variant="outline"
                  size="xs"
                  data-brief-bring-back={d.key}
                  disabled={dismissed.bringing.includes(d.key)}
                  onclick={() => void dismissed.bringBack(d)}
                  ><Icon
                    icon="reverse-left"
                    size={12}
                    class="max-md:hidden"
                  />{t("Trazer de volta")}</Button
                >
              </li>{/each}
          </ul>
        </section>{/if}

      {#if sweep.open && summary.sweep.length}<section
          data-brief-sweep
          aria-label={t("Dispensar {n} paradas", { n: summary.sweep.length })}
          class={BOX}
        >
          <div class="border-b border-border px-3 py-2.5">
            <b class="font-semibold"
              >{summary.sweep.length === 1
                ? t("Dispensar 1 parada")
                : t("Dispensar {n} paradas", { n: summary.sweep.length })}</b
            >
            <p class="m-0 text-[12.5px] text-muted-foreground">
              {t(
                "Saem do Inbox só para você e voltam quando alguém precisar de você. Desmarque o que quer manter.",
              )}
            </p>
          </div>
          <ul class={LIST}>
            {#each summary.sweep as s (s.key)}<li>
                <label
                  data-brief-sweep-row={s.key}
                  class="flex min-w-0 cursor-pointer items-center gap-2.5 px-3 py-2 hover:bg-accent/40"
                  ><Checkbox
                    checked={sweep.picked.includes(s.key)}
                    onCheckedChange={(on) =>
                      (sweep.picked = on
                        ? [...picked, s.key]
                        : sweep.picked.filter((k) => k !== s.key))}
                  />{@render avatar(s.book, s.room)}<span
                    class="min-w-0 flex-1 truncate">{s.title}</span
                  ><span
                    class="shrink-0 text-xs text-muted-foreground max-md:hidden"
                    >{words.verb(s.verb)} · {words.why(s.why)}</span
                  ></label
                >
              </li>{/each}
          </ul>
          <div
            class="flex items-center justify-end gap-2 border-t border-border px-3 py-2.5"
          >
            <Button
              variant="outline"
              size="sm"
              data-brief-sweep-cancel
              onclick={() => sweep.hide()}>{t("Cancelar")}</Button
            ><Button
              size="sm"
              data-brief-sweep-confirm
              disabled={!sweep.picked.length}
              onclick={sweep.confirm}
              >{t("Dispensar {n}", { n: sweep.picked.length })}</Button
            >
          </div>
        </section>{/if}

      {#if groups.done.length}<section
          data-brief-done
          aria-label={t("Parecem concluídas")}
          class={BOX}
        >
          <div
            class="flex min-h-9 items-center gap-2 border-b border-border py-1.5 pr-2 pl-3 text-[13px]"
          >
            <Icon icon="check" size={14} class="text-muted-foreground" /><span
              class="min-w-0 flex-1 truncate"
              >{t("Parecem concluídas")} · {groups.total.done}</span
            ><Button
              variant="outline"
              size="xs"
              data-brief-conclude
              onclick={summary.concludeAll}>{t("Concluir todas")}</Button
            >
          </div>
          <ul class={LIST}>
            {#each more.done ? groups.done : groups.done.slice(0, BOX_ROWS.done) as d (d.key)}{@const row =
                d}
              <li
                data-brief-done-row={d.key}
                class="group flex min-w-0 items-center hover:bg-accent/40 has-focus-visible:bg-accent/40"
              >
                <button
                  type="button"
                  data-brief-row={d.key}
                  class={ROW}
                  {...press.on(row)}
                  >{@render avatar(d.book, d.room)}<span
                    class="flex min-w-0 flex-1 flex-col leading-[1.3]"
                    ><span class="truncate">{d.title}</span><span
                      class="truncate text-xs text-muted-foreground"
                      >{words.proof(d)}</span
                    ></span
                  ></button
                ><span class={ACTIONS}
                  ><IconButton
                    label={t("Concluir (E)")}
                    tooltipSide="top"
                    data-brief-done-conclude={d.key}
                    class="text-success hover:text-success"
                    onclick={() => summary.conclude(row)}
                    ><Icon icon="check" size={16} /></IconButton
                  ><IconButton
                    label={t("Não fechar (M)")}
                    tooltipSide="top"
                    data-brief-done-keep={d.key}
                    class="text-muted-foreground"
                    onclick={() => summary.keep(row)}
                    ><Icon icon="x" size={16} /></IconButton
                  ></span
                >
              </li>{/each}
            {#if groups.done.length > BOX_ROWS.done}{@render moreRow(
                "done",
                groups.done.length - BOX_ROWS.done,
              )}{/if}
          </ul>
        </section>{/if}

      {#if groups.stuck.length}<section
          data-brief-stuck-box
          aria-label={t("Paradas")}
          class={BOX}
        >
          <h3 class={HEAD}>
            <Icon icon="clock" size={14} />{t("Paradas")} · {groups.total.stuck}
          </h3>
          <ul class={LIST}>
            {#each more.stuck ? groups.stuck : groups.stuck.slice(0, BOX_ROWS.stuck) as s (s.key)}<li
                data-brief-stuck={s.key}
              >
                <div class="flex min-w-0 items-center hover:bg-accent/40">
                  <button
                    type="button"
                    class={ROW}
                    onclick={() => summary.open(s)}
                    >{@render avatar(s.book, s.room)}<span
                      class="flex min-w-0 flex-1 flex-col leading-[1.3]"
                      ><span class="truncate">{s.title}</span><span
                        class="truncate text-xs text-muted-foreground"
                        >{s.who
                          ? `${t("espera {name}", { name: s.who.name })} · `
                          : ""}{t("há {t}", { t: words.age(s.since) })}</span
                      ></span
                    ></button
                  >{#if s.who && reminder.asking !== s.key}<span
                      class="shrink-0 pr-3"
                      ><Button
                        variant="outline"
                        size="xs"
                        data-brief-remind={s.key}
                        onclick={() => reminder.ask(s.key)}
                        >{t("Lembrar")}</Button
                      ></span
                    >{/if}
                </div>
                {#if reminder.asking === s.key}<div
                    data-brief-remind-confirm
                    class="flex flex-wrap items-center gap-2 border-t border-border bg-muted/40 px-3 py-2"
                  >
                    <span class="min-w-0 flex-1 text-muted-foreground"
                      >{t("Enviar na thread:")}
                      <span class="text-foreground">{words.remind(s)}</span
                      ></span
                    ><Button
                      data-brief-remind-cancel
                      variant="ghost"
                      size="sm"
                      disabled={reminder.sending}
                      onclick={() => reminder.cancel()}>{t("Cancelar")}</Button
                    ><Button
                      size="sm"
                      disabled={reminder.sending}
                      data-brief-remind-send
                      onclick={() => void reminder.send(s, words.remind(s))}
                      >{t("Enviar")}</Button
                    >
                  </div>{/if}
              </li>{/each}
            {#if groups.stuck.length > BOX_ROWS.stuck}{@render moreRow(
                "stuck",
                groups.stuck.length - BOX_ROWS.stuck,
              )}{/if}
          </ul>
        </section>{/if}
    </div>
  {/if}

  {#if summary.error}<p role="alert" class="m-0 text-sm text-destructive-text">
      {summary.error}
    </p>{/if}
</div>

{#if !wide}<Drawer bind:open={press.sheet}>
    <DrawerContent
      side="bottom"
      closeLabel={t("Cancelar")}
      onOpenAutoFocus={(event) => event.preventDefault()}
      data-brief-sheet
      class="gap-1 px-2 pb-2 font-sans"
    >
      {#if press.held}{@const row = press.held}
        <div
          class="flex items-center gap-2.5 border-b border-border px-2.5 pt-2 pb-2.5"
        >
          <RoomAvatar
            title={row.room}
            icon={icon(row.book)}
            {lang}
            size="xs"
            surface="background"
          /><span class="min-w-0 flex-1"
            ><SheetTitle class="m-0 truncate text-base font-semibold"
              >{row.title}</SheetTitle
            ><span class="block truncate text-[13px] text-muted-foreground"
              >{row.room} · {row.group === "needs"
                ? words.verb(row.verb)
                : t("parece concluída")}</span
            ></span
          >
        </div>
        <Button
          variant="menu"
          size="xl"
          data-brief-sheet-open
          onclick={() => press.act(summary.open)}
          ><Icon icon="link-external-01" size={18} />{t(
            "Abrir a thread",
          )}</Button
        ><Button
          variant="menu"
          size="xl"
          data-brief-sheet-conclude
          onclick={() => press.act(summary.conclude)}
          ><Icon icon="check" size={18} />{t("Concluir")}</Button
        >{#if row.group === "done"}<Button
            variant="menu"
            size="xl"
            data-brief-sheet-keep
            onclick={() => press.act(summary.keep)}
            ><Icon icon="x" size={18} />{t("Não fechar")}</Button
          >{:else}<Button
            variant="menu"
            size="xl"
            data-brief-sheet-snooze
            onclick={() => press.act(summary.snooze)}
            ><Icon icon="clock" size={18} />{t("Adiar até amanhã 9h")}</Button
          ><Button
            variant="menu"
            size="xl"
            data-brief-sheet-dismiss
            onclick={() => press.act(summary.dismiss)}
            ><Icon icon="bell-off-01" size={18} />{t(
              "Dispensar até precisar de você",
            )}</Button
          >{/if}<Button
          variant="menu"
          size="xl"
          class="justify-center text-muted-foreground"
          onclick={() => press.close()}>{t("Cancelar")}</Button
        >{/if}
    </DrawerContent>
  </Drawer>{/if}

{#if undo.current}<UndoBar
    did={undo.current.did}
    title={undo.current.row.title}
    state={undo.current.state}
    {wide}
    triage={triage.on}
    {t}
    onundo={undo.run}
    onclose={undo.close}
  />{/if}

{#if triage.on && triage.items.length}<TriageFocus
    items={triage.items}
    at={triage.at}
    done={summary.done}
    waiting={summary.queue.length}
    actions={triage.actions}
    {t}
    {lang}
    {icon}
    age={words.age}
    verb={words.verb}
    proof={words.proof}
    back={words.back}
    remindText={words.remind}
    peeks={triage.reads.peeks}
    threads={triage.reads.threads}
    rooms={triage.reads.rooms}
    vb={props.vb}
    error={triage.error}
    saving={triage.saving}
  />{/if}
