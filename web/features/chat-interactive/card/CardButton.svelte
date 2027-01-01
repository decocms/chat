<script lang="ts">
  import { valueText } from "../../../../shared/card";
  import Button from "../../../lib/studio/Button.svelte";
  import CardAnswer from "./CardAnswer.svelte";
  import { CARD_PILL, pillTone, pillVariant } from "../pill";
  import type { CardNodeProps } from "./types";

  /** A button that changes the card, or one that answers the agent. */
  let { id, element, body }: CardNodeProps<"Button"> = $props();
  const action = $derived(element.props.action);
  const variant = $derived(
    pillVariant(
      pillTone(
        element.props.style === "primary",
        element.props.style === "danger",
      ),
    ),
  );
  /** What the agent gets as the answer. */
  const value = () =>
    (action && "reply" in action && valueText(action.reply)) ||
    element.props.value ||
    element.props.label;
  const run = () => {
    if (action) body.run(action);
  };
</script>

{#if action && !("reply" in action)}<Button
    data-card-action={id}
    class={CARD_PILL}
    size="sm"
    {variant}
    disabled={"callTool" in action}
    title={"callTool" in action
      ? body.t("Ferramentas ainda não rodam no app web")
      : undefined}
    onclick={run}>{element.props.label}</Button
  >{:else}<CardAnswer
    label={element.props.label}
    value={value()}
    {variant}
    {body}
  />{/if}
