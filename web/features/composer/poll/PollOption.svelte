<script lang="ts">
  import { POLL_OPTION_LIMIT } from "../../../../shared/composition";
  import type { ChatBridge } from "../../../app/chatTypes";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import Input from "../../../lib/studio/Input.svelte";
  import type { PollOptions } from "./options.svelte";
  /** One option of the poll: its text, and the x that removes it. */
  let {
    options,
    index,
    value,
    t,
  }: {
    options: PollOptions;
    index: number;
    value: string;
    t: ChatBridge["t"];
  } = $props();
  const name = () => t("Opção {n}", { n: index + 1 });
  const edit = (event: Event & { currentTarget: HTMLInputElement }) =>
    options.edit(index, event.currentTarget.value);
  const goDown = (event: KeyboardEvent) => options.enter(index, event);
  const remove = (event: Event) => options.remove(index, event);
</script>

<div data-poll-option class="flex items-center gap-1.5">
  <Input
    class="flex-1"
    aria-label={name()}
    placeholder={name()}
    maxlength={POLL_OPTION_LIMIT}
    {value}
    disabled={options.busy}
    oninput={edit}
    onkeydown={goDown}
  /><IconButton
    label={t("Remover opção")}
    data-poll-remove={index}
    class="text-muted-foreground"
    disabled={!options.canRemove}
    onclick={remove}><Icon icon="x" size={16} /></IconButton
  >
</div>
