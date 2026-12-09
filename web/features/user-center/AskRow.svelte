<script lang="ts">
  import Notice from "./Notice.svelte";
  import { onDestroy, tick } from "svelte";
  import type { z } from "zod";
  import type { MeWait } from "../../../shared/schemas";
  import type { RoomTarget } from "../home/model";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import AskInput from "../composer/AskInput.svelte";
  import { createApplicationCopy } from "../application/copy";
  import {
    agentAsks,
    answerAsk,
    approveAsks,
    askApprove,
    askDeny,
    askRequest,
    bulkAsks,
  } from "./asks";

  type Wait = z.infer<typeof MeWait>;
  /**
   * "Seu agent precisa de você", a notice of the user center (Gimenes #6602, #6617, #6719): the oldest question one
   * of your agents is waiting on, from any room. The room's name opens the question there ("Ver na sala").
   * A permission shows its tool, what Claude says it does (two lines, all of it when opened) and its command or
   * arguments, on one line until a click opens all of it (monospace, wrapped, with its own scroll). It has "Aprovar"
   * and "Negar", which answer it right here as its buttons in the room do. With two or more permissions waiting,
   * "Aprovar os N pedidos" lists them, and a second click approves each one. It sets nothing for later requests:
   * the account's "Aprovar tudo" is only in Settings → Account (PO, Dec 2026: the card's "Aprovar tudo" approved
   * blindly). A plan or a question gets "Responder", which opens it.
   * With more questions the title counts them; the next one shows once this one is answered.
   */
  let {
    waits,
    lang,
    onopen,
    onanswered,
  }: {
    waits: readonly Wait[] | undefined;
    lang: "pt" | "en";
    onopen: (target: RoomTarget) => void;
    /** After an answer the room took: read /api/me again, so the wait goes. */
    onanswered: () => void;
  } = $props();
  const t = $derived(createApplicationCopy(lang));
  const uid = $props.id();
  const asks = $derived(agentAsks(waits));
  const current = $derived(asks[0]);
  // The answered ask stays drawn while its row leaves (Notice).
  let last = $state<(typeof asks)[number]>();
  $effect.pre(() => {
    if (current) last = current;
  });
  const ask = $derived(current ?? last);
  const request = $derived(ask ? askRequest(ask) : undefined);
  const approve = $derived(ask ? askApprove(ask) : undefined);
  const deny = $derived(ask ? askDeny(ask) : undefined);
  // A plan is read in the room: there it shows whole. Its card opens it and has no Aprovar.
  const answerable = $derived(!!approve && request?.kind === "permission");
  const bulk = $derived(bulkAsks(asks));
  let busy = $state(""),
    failed = $state(""),
    open = $state(""),
    confirming = $state(false);
  let bulkButton = $state<HTMLElement | null>(null),
    confirmButton = $state<HTMLElement | null>(null);
  // A new request starts closed; the confirmation goes when fewer than two are left.
  $effect.pre(() => {
    if (ask && open && open !== ask.ref) open = "";
  });
  $effect.pre(() => {
    if (bulk.length < 2) confirming = false;
  });
  let active = true;
  onDestroy(() => {
    active = false;
  });
  const title = $derived(
    asks.length > 1
      ? t("{n} agents precisam de você", { n: asks.length })
      : t("Seu agent precisa de você"),
  );
  const expanded = $derived(!!ask && open === ask.ref);
  const place = $derived(
    ask ? [ask.room, ask.topic].filter(Boolean).join(" · ") : "",
  );
  function show() {
    if (!ask) return;
    const id = Number(ask.ref.slice(1));
    onopen({
      roomId: ask.book_id,
      thread: ask.thread || "main",
      messageId: Number.isSafeInteger(id) ? id : undefined,
    });
  }
  async function answer(value: string) {
    const current = ask;
    if (!current || busy) return;
    busy = value;
    failed = "";
    const ok = await answerAsk(current, value);
    if (!active) return;
    busy = "";
    if (ok) onanswered();
    else failed = current.ref;
  }
  async function confirm() {
    const list = bulk;
    if (busy || list.length < 2) return;
    busy = "all";
    failed = "";
    const missed = await approveAsks(list);
    if (!active) return;
    busy = "";
    confirming = false;
    if (missed.length < list.length) onanswered();
    if (missed.length) failed = ask?.ref ?? "";
  }
  async function startConfirm() {
    confirming = true;
    await tick();
    confirmButton?.focus();
  }
  async function cancelConfirm() {
    confirming = false;
    await tick();
    bulkButton?.focus();
  }
  function escape(event: KeyboardEvent) {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    void cancelConfirm();
  }
  const summary = (wait: Wait) => {
    const item = askRequest(wait);
    return item.kind === "permission"
      ? { tool: item.tool, text: item.line || item.about }
      : { tool: "", text: "" };
  };
  // Phones: the buttons are as tall as a finger needs (h-8), the sidebar keeps them small.
  const TOUCH = "pointer-coarse:h-8 pointer-coarse:px-3";
</script>

<Notice show={!!current}
  >{#if ask && request}<div
      data-agent-ask={ask.ref}
      role="region"
      aria-label={title}
      class="flex min-w-0 flex-col gap-1.5 rounded-lg px-2.5 py-2 font-sans text-foreground"
    >
      <div class="flex min-w-0 items-center gap-2.5">
        <span
          aria-hidden="true"
          class="flex size-7 shrink-0 items-center justify-center rounded-lg bg-sidebar-accent text-muted-foreground"
          ><Icon icon="clock" size={16} /></span
        ><span class="grid min-w-0 flex-1"
          ><span class="truncate text-sm font-medium" {title}>{title}</span
          ><button
            type="button"
            data-agent-ask-open
            title={place}
            aria-label={t("Ver o pedido na sala {room}", { room: place })}
            class="-mx-0.5 flex min-w-0 cursor-pointer items-center gap-1 rounded-sm border-0 bg-transparent px-0.5 text-left text-xs text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
            onclick={show}
            ><span class="truncate">{place}</span><span class="shrink-0"
              >· {t("Ver na sala")}</span
            ><Icon icon="arrow-right" size={12} class="shrink-0" /></button
          ></span
        >
      </div>
      {#if request.kind === "permission"}<div
          data-agent-ask-request
          class="ml-9.5 flex min-w-0 flex-col gap-1 rounded-md bg-background px-2 py-1.5 text-xs leading-5"
        >
          <p id="{uid}-summary" class="m-0 min-w-0 break-words">
            <span class="font-medium"
              >{request.tool || t("uma ferramenta")}</span
            >{#if request.server}<span class="text-muted-foreground"
                >{` · ${request.server}`}</span
              >{/if}{#if request.about}<span
                data-agent-ask-about
                title={expanded ? undefined : request.about}
                class={[
                  "text-muted-foreground",
                  expanded ? "block" : "line-clamp-2",
                ]}>{request.about}</span
              >{/if}
          </p>
          {#if request.input.kind !== "none"}<button
              type="button"
              data-agent-ask-input-toggle
              aria-expanded={expanded}
              aria-controls="{uid}-input"
              aria-label={expanded
                ? t("Esconder o pedido completo")
                : t("Mostrar o pedido completo")}
              title={expanded ? undefined : request.line}
              class="-mx-1 flex min-w-0 cursor-pointer items-center gap-1 rounded-sm border-0 bg-transparent px-1 text-left text-xs text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              onclick={() => (open = expanded ? "" : ask.ref)}
              ><Icon
                icon={expanded ? "chevron-down" : "chevron-right"}
                size={12}
                class="shrink-0"
              />{#if expanded}{t("Pedido completo")}{:else}<span
                  class="truncate font-mono text-foreground"
                  >{request.line}</span
                >{/if}</button
            >{#if expanded}<div
                id="{uid}-input"
                data-agent-ask-input
                class="max-h-40 min-w-0 overflow-y-auto overscroll-contain rounded-sm bg-muted px-1.5 py-1"
              >
                <AskInput input={request.input} />
              </div>
              {#if request.cut}<p class="m-0 text-muted-foreground">
                  {t("O fim do comando ficou na sala.")}
                </p>{/if}{/if}{/if}
        </div>{:else}<p
          class="m-0 ml-9.5 line-clamp-2 text-xs leading-5 break-words text-muted-foreground"
          title={request.kind === "question" ? request.text : undefined}
        >
          {request.kind === "question"
            ? request.text
            : t("Quer seguir com um plano. Leia na sala antes de aprovar.")}
        </p>{/if}
      <div class="ml-9.5 flex flex-wrap gap-1">
        {#if answerable && approve}<Button
            size="xs"
            class={TOUCH}
            disabled={!!busy}
            aria-busy={busy === approve || undefined}
            aria-describedby="{uid}-summary"
            data-agent-ask-approve
            onclick={(event) => {
              if (event.currentTarget.isConnected) void answer(approve);
            }}>{t("Aprovar")}</Button
          >{#if deny}<Button
              size="xs"
              variant="outline"
              class={TOUCH}
              disabled={!!busy}
              aria-busy={busy === deny || undefined}
              aria-describedby="{uid}-summary"
              data-agent-ask-deny
              onclick={(event) => {
                if (event.currentTarget.isConnected) void answer(deny);
              }}>{t("Negar")}</Button
            >{/if}{#if bulk.length > 1 && !confirming}<Button
              size="xs"
              variant="ghost"
              class={TOUCH}
              disabled={!!busy}
              data-agent-ask-all
              bind:ref={bulkButton}
              onclick={startConfirm}
              >{t("Aprovar os {n} pedidos", { n: bulk.length })}</Button
            >{/if}{:else}<Button
            size="xs"
            variant="ghost"
            class={TOUCH}
            onclick={(event) => {
              if (event.currentTarget.isConnected) show();
            }}>{t("Responder")}</Button
          >{/if}
      </div>
      {#if confirming && bulk.length > 1}<div
          data-agent-ask-confirm
          role="group"
          aria-labelledby="{uid}-confirm"
          class="ml-9.5 flex min-w-0 flex-col gap-1.5 rounded-md bg-background px-2 py-1.5 text-xs leading-5"
        >
          <p id="{uid}-confirm" class="m-0 font-medium">
            {t("Aprovar estes {n} pedidos?", { n: bulk.length })}
          </p>
          <ul class="m-0 flex min-w-0 list-none flex-col gap-0.5 p-0">
            {#each bulk as item (item.ref)}{@const line = summary(item)}
              <li
                class="flex min-w-0 gap-1.5"
                title={[item.room, line.tool, line.text]
                  .filter(Boolean)
                  .join(" · ")}
              >
                <span class="shrink-0 font-medium"
                  >{line.tool || t("uma ferramenta")}</span
                ><span class="truncate font-mono text-muted-foreground"
                  >{line.text}</span
                >
              </li>{/each}
          </ul>
          <div class="flex flex-wrap gap-1">
            <Button
              size="xs"
              class={TOUCH}
              disabled={!!busy}
              aria-busy={busy === "all" || undefined}
              bind:ref={confirmButton}
              onkeydown={escape}
              onclick={confirm}
              >{t("Aprovar os {n}", { n: bulk.length })}</Button
            ><Button
              size="xs"
              variant="ghost"
              class={TOUCH}
              disabled={!!busy}
              onkeydown={escape}
              onclick={cancelConfirm}>{t("Cancelar")}</Button
            >
          </div>
        </div>{/if}
      {#if failed === ask.ref}<p
          role="alert"
          class="m-0 pl-9.5 text-xs text-destructive"
        >
          {t("Não deu pra enviar. Tente de novo.")}
        </p>{/if}
    </div>{/if}</Notice
>
