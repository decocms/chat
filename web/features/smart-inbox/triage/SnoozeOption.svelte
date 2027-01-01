<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { KBD_CLASS } from "../../app-navigation/shortcut";
  /** One line of the snooze menu; on a computer, with its number key. */
  let {
    option,
    label,
    wide,
    onchoose,
  }: {
    option: number;
    label: string;
    wide: boolean;
    onchoose: (option: number) => void;
  } = $props();
  const choose = () => onchoose(option);
</script>

<Button
  variant="menu"
  size="sm"
  data-triage-snooze-option={option}
  onclick={choose}
  ><Icon icon={option === 3 ? "calendar" : "clock"} size={16} /><span
    class="flex-1 text-left">{label}</span
  >{#if wide}<kbd class={KBD_CLASS}>{option}</kbd>{/if}</Button
>
