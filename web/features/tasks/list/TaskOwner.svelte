<script lang="ts">
  import type { Task } from "../../../app/panels";
  import Select from "../../../lib/studio/Select.svelte";
  import SelectContent from "../../../lib/studio/SelectContent.svelte";
  import SelectItem from "../../../lib/studio/SelectItem.svelte";
  import SelectTrigger from "../../../lib/studio/SelectTrigger.svelte";
  import SelectValue from "../../../lib/studio/SelectValue.svelte";
  import type { Translate } from "../../../lib/translate";
  import type { OwnerChoice } from "./tasks";
  let {
    task,
    owners,
    t,
    onassign,
  }: {
    task: Task;
    owners: OwnerChoice[];
    t: Translate;
    onassign: (task: Task, owner: string) => void;
  } = $props();
  const assign = (owner: string) => onassign(task, owner);
</script>

<Select items={owners} bind:value={() => task.owner ?? "", assign}>
  <SelectTrigger
    data-owner={task.id}
    aria-label={t("Responsável")}
    size="xs"
    class="h-6 w-auto max-w-40 px-1.5 font-normal text-muted-foreground hover:text-foreground data-[variant=outline]:rounded-md data-[variant=outline]:bg-transparent data-[variant=outline]:shadow-none data-[variant=outline]:hover:bg-accent data-[placeholder]:text-muted-foreground"
  >
    <SelectValue placeholder={t("sem dono")} />
  </SelectTrigger>
  <SelectContent class="font-sans">
    {#each owners as owner (owner.value)}<SelectItem
        value={owner.value}
        label={owner.label}>{owner.label}</SelectItem
      >{/each}
  </SelectContent>
</Select>
