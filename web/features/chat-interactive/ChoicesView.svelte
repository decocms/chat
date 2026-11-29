<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import type { Room, Message } from "../../../shared/room";
  import type { ChatActions, ChatBridge } from "../../app/chatTypes";
  import type { Choices } from "./model";
  import { answerOf, canAnswer } from "./model";
  import { mergeProps } from "bits-ui";
  import TapTooltip from "../../lib/components/TapTooltip.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { buttonVariants } from "../../lib/studio/button";
  import { cn } from "../../lib/studio/utils";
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
    selected = $state<number[]>([]);
  let previous = untrack(() => message.choices);
  $effect(() => {
    const source = message.choices;
    if (source !== previous)
      untrack(() => {
        previous = source;
        selected = [];
      });
  });
  onDestroy(() => {
    active = false;
  });
  const answer = $derived(answerOf(room, message));
  const actionable = $derived(canAnswer(room, message) && !choices.closed);
  const picked = $derived(new Set(answer?.text.split(" · ") || []));
  function choose(index: number, checked = true) {
    const canonical =
      room.messages.find((m) => m.id === message.id) ||
      room.origins?.find((m) => m.id === message.id);
    if (
      !active ||
      !canonical ||
      canonical.choices !== message.choices ||
      !canAnswer(room, canonical) ||
      choices.closed
    )
      return;
    if (choices.multi)
      selected = checked
        ? [...selected.filter((i) => i !== index), index].sort((a, b) => a - b)
        : selected.filter((i) => i !== index);
    else selected = [index];
    const text =
      index === -1 && checked
        ? ""
        : selected
            .filter((i) => i >= 0)
            .map((i) => choices.options[i])
            .join(" · ");
    actions.draftReply({ messageId: message.id, thread: message.thread, text });
  }
  // A long option stays on one line and ends in "…" (it widened the thread before); the tooltip shows it in full,
  // only when it is cut. The label keeps the full text, so a screen reader reads all of it.
  const cut = (trigger: HTMLElement) => {
    const text = trigger.querySelector<HTMLElement>("[data-choice-label]");
    return !!text && text.scrollWidth > text.clientWidth;
  };
  const OPTION = "h-auto min-h-8 min-w-0 max-w-full justify-start text-left";
</script>

<!-- The options are real buttons in every state: yours to pick (they fill the reply box), the one picked (filled,
     ✓), or someone else's question (disabled, with whose it is under them). -->
{#snippet text(label: string)}<span data-choice-label class="min-w-0 truncate"
    >{label}</span
  >{/snippet}
{#snippet option(label: string, on: boolean, disabled: boolean)}{#snippet chip(
    props: Record<string, unknown>,
  )}<span
      {...props}
      class={cn(
        buttonVariants({ variant: on ? "default" : "outline", size: "sm" }),
        OPTION,
        "cursor-default active:translate-y-0",
        on ? "hover:bg-primary" : "hover:bg-card data-[state=open]:bg-card",
        disabled && !on && "text-muted-foreground hover:text-muted-foreground",
      )}
      >{#if on}<Icon icon="check" size={14} />{/if}{@render text(label)}</span
    >{/snippet}<TapTooltip {label} show={cut} trigger={chip} />{/snippet}
<div data-choices class="space-y-2 font-sans text-sm text-foreground">
  {#if answer}<div class="flex flex-wrap gap-2">
      {#each choices.options as label}{@render option(
          label,
          picked.has(label),
          true,
        )}{/each}{#if !choices.options.some( (label) => picked.has(label) )}{@render option(
          vb.t("Outro"),
          true,
          true,
        )}{/if}
    </div>
  {:else if actionable}<div
      role={choices.multi ? "group" : "radiogroup"}
      aria-label={vb.t("Escolha uma opção")}
      class="flex flex-wrap gap-2"
    >
      {#each [...choices.options, vb.t("Outro") + "…"] as label, index}{@const value =
          index === choices.options.length ? -1 : index}{@const on =
          selected.includes(value)}{#snippet pick(
          props: Record<string, unknown>,
        )}<button
            {...mergeProps(props, {
              onclick: () => choose(value, choices.multi ? !on : true),
            })}
            type="button"
            role={choices.multi ? "checkbox" : "radio"}
            aria-checked={on}
            class={cn(
              buttonVariants({
                variant: on ? "default" : "outline",
                size: "sm",
              }),
              OPTION,
            )}
            >{#if on && value !== -1}<Icon
                icon="check"
                size={14}
              />{/if}{@render text(label)}</button
          >{/snippet}<TapTooltip {label} show={cut} trigger={pick} />{/each}
    </div>
    <!-- "Outro…" only opens the reply box: nothing is sent yet, and the Claude waits until the person sends their
         answer (a person read the filled ✓ as answered, and their Claude hung). Say it where they look. -->
    {#if selected.includes(-1)}<small
        data-choices-other
        class="block font-medium text-foreground"
        >{vb.t(
          "Escreva sua resposta na caixa de mensagem e envie. Seu Claude espera por ela.",
        )}</small
      >{/if}
  {:else}<div class="flex flex-wrap gap-2" aria-disabled="true">
      {#each choices.options as label}{@render option(
          label,
          false,
          true,
        )}{/each}
    </div>
    <small class="block text-muted-foreground"
      >{choices.closed
        ? vb.t("foi pro terminal")
        : vb.t("esperando {who}", { who: vb.name(message.author) })}</small
    >{/if}
</div>
