<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import type { Room, Message } from "../../../shared/room";
  import type { ChatActions, ChatBridge } from "../../app/chatTypes";
  import type { Choices } from "./model";
  import { answerOf, canAnswer } from "./model";
  import { createInteractiveSession, idleState } from "./session";
  import Button from "../../lib/studio/Button.svelte";
  import { PILL, quietPill } from "./pill";
  import Icon from "../../lib/studio/Icon.svelte";
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  import { askRule, ruleText } from "../composer/asks";
  let {
    choices,
    message,
    room,
    actions,
    vb,
  }: {
    choices: Choices;
    message: Message;
    room: Room;
    actions: ChatActions;
    vb: ChatBridge;
  } = $props();
  let active = true,
    status = $state(idleState());
  const session = untrack(() =>
    createInteractiveSession(
      room.id,
      message.id,
      (next) => (status = next),
      undefined,
      "permission",
    ),
  );
  const answer = $derived(answerOf(room, message));
  const approved = $derived(!!answer && /^\s*aprov/i.test(answer.text));
  const actionable = $derived(canAnswer(room, message) && !choices.closed);
  /** "Aprovar sempre": the rule that this permission makes (its tool and the host of its URLs), or none. */
  const rule = $derived(askRule(message));
  let ruleFailed = $state(false);
  $effect(() => {
    const snapshot = room;
    untrack(() => session.sync(snapshot));
  });
  onDestroy(() => {
    active = false;
    session.dispose();
  });
  function select(value: "Aprovar" | "Negar", event: MouseEvent) {
    if (
      !active ||
      !actionable ||
      !(event.currentTarget instanceof HTMLElement) ||
      !event.currentTarget.isConnected
    )
      return;
    // One click, no confirmation (Gimenes #7427, #7430): Aprovar and Negar answer at once.
    void session.reply(value, actions.request);
  }
  /** "Aprovar sempre": the room keeps the rule (yours, for your agents in this room), then Aprovar answers this ask. */
  async function always(event: MouseEvent) {
    const made = rule;
    if (
      !active ||
      !actionable ||
      !made ||
      !(event.currentTarget instanceof HTMLElement) ||
      !event.currentTarget.isConnected
    )
      return;
    ruleFailed = false;
    const result = await actions
      .request({
        t: "approveRule.add",
        tool: made.tool,
        host: made.host ?? null,
      })
      .catch(() => ({ ok: false as const }));
    if (!active) return;
    if (!result.ok) {
      ruleFailed = true;
      return;
    }
    void session.reply("Aprovar", actions.request);
  }
</script>

<div data-permission class="space-y-2 font-sans text-sm text-foreground">
  {#if answer}<p
      role="status"
      class="m-0 rounded-control border border-border bg-muted p-3"
    >
      {approved
        ? "✓ " + vb.t("Aprovado por {who}", { who: vb.name(answer.author) })
        : "✕ " + vb.t("Negado por {who}", { who: vb.name(answer.author) })} · {vb.hhmm(
        answer.ts,
      )}
    </p>
  {:else if choices.closed}<p class="m-0 text-muted-foreground">
      {vb.t("foi pro terminal")}
    </p>
  {:else if actionable}<div class="flex flex-wrap gap-2">
      <Button
        data-permission-value="Aprovar"
        size="sm"
        class={PILL}
        disabled={status.phase === "pending" || status.phase === "unconfirmed"}
        onclick={(event) => select("Aprovar", event)}>{vb.t("Aprovar")}</Button
      >{#if rule}<Tooltip>
          <TooltipTrigger>
            {#snippet child({ props })}<Button
                {...props}
                data-permission-always
                variant="outline"
                size="sm"
                class={PILL}
                disabled={status.phase === "pending" ||
                  status.phase === "unconfirmed"}
                onclick={(event: MouseEvent) => void always(event)}
                ><Icon icon="zap" size={14} />{vb.t("Aprovar sempre")}</Button
              >{/snippet}
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={6} class="max-w-72"
            >{vb.t(
              "Aprova agora e cria a regra: {rule}. Só para os seus agents nesta sala.",
              { rule: ruleText(rule, vb.t) },
            )}</TooltipContent
          >
        </Tooltip>{/if}<Button
        data-permission-value="Negar"
        variant="outline"
        size="sm"
        class={PILL}
        disabled={status.phase === "pending" || status.phase === "unconfirmed"}
        onclick={(event) => select("Negar", event)}>{vb.t("Negar")}</Button
      >
    </div>
  {:else}<div class="flex flex-wrap gap-2">
      {#each choices.options as option}<span class={quietPill(false)}
          >{option}</span
        >{/each}
    </div>
    <small class="text-muted-foreground"
      >{vb.t("esperando {who}", { who: vb.name(message.author) })}</small
    >{/if}
  {#if ruleFailed}<p role="alert" class="m-0 text-xs text-destructive">
      {vb.t("Não deu pra criar a regra. Tente de novo.")}
    </p>{/if}
  {#if status.phase !== "idle"}<p
      role={status.phase === "error" ? "alert" : "status"}
      class="m-0 text-xs text-muted-foreground"
    >
      {status.phase === "pending"
        ? vb.t("Enviando…")
        : status.phase === "unconfirmed"
          ? vb.t(
              "Ainda sem confirmação. Confira a sala antes de enviar novamente.",
            )
          : status.error}
    </p>{/if}
</div>
