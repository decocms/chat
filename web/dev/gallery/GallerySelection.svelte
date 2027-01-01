<script lang="ts">
  import Card from "../../lib/studio/Card.svelte";
  import CardDescription from "../../lib/studio/CardDescription.svelte";
  import CardHeader from "../../lib/studio/CardHeader.svelte";
  import CardTitle from "../../lib/studio/CardTitle.svelte";
  import Checkbox from "../../lib/studio/Checkbox.svelte";
  import Label from "../../lib/studio/Label.svelte";
  import RadioGroup from "../../lib/studio/RadioGroup.svelte";
  import RadioGroupItem from "../../lib/studio/RadioGroupItem.svelte";
  import Select from "../../lib/studio/Select.svelte";
  import SelectContent from "../../lib/studio/SelectContent.svelte";
  import SelectItem from "../../lib/studio/SelectItem.svelte";
  import SelectTrigger from "../../lib/studio/SelectTrigger.svelte";
  import SelectValue from "../../lib/studio/SelectValue.svelte";
  import Switch from "../../lib/studio/Switch.svelte";
  import Field from "../../lib/components/Field.svelte";

  /** A checkbox, a switch, a radio group and a select. */
  let checked = $state.raw(false);
  let enabled = $state.raw(false);
  let choice = $state.raw("room");
  let filter = $state.raw("all");
  const visibility = [
    { value: "room", label: "Room members" },
    { value: "personal", label: "Only me" },
    { value: "disabled", label: "Unavailable", disabled: true },
  ];
  const filters = [
    { value: "all", label: "All rooms" },
    { value: "active", label: "Active rooms" },
  ];
</script>

<Card>
  <CardHeader>
    <CardTitle>Selection</CardTitle>
    <CardDescription
      >Keyboard controls use native semantics or Bits UI behavior.</CardDescription
    >
  </CardHeader>
  <div class="flex items-center gap-2">
    <Checkbox id="gallery-checkbox" bind:checked /><Label for="gallery-checkbox"
      >Include archived rooms</Label
    >
  </div>
  <div class="flex items-center gap-2">
    <Switch id="gallery-switch" bind:checked={enabled} /><Label
      for="gallery-switch">Notifications</Label
    >
  </div>
  <RadioGroup aria-label="Room visibility" bind:value={choice}>
    {#each visibility as item (item.value)}
      <div class="flex items-center gap-2">
        <RadioGroupItem
          id={`gallery-radio-${item.value}`}
          value={item.value}
          disabled={item.disabled}
        /><Label for={`gallery-radio-${item.value}`}>{item.label}</Label>
      </div>
    {/each}
  </RadioGroup>
  <Field id="gallery-filter" label="Show"
    >{#snippet children(props)}<Select items={filters} bind:value={filter}>
        <SelectTrigger {...props} class="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent class="font-sans">
          {#each filters as item (item.value)}<SelectItem
              value={item.value}
              label={item.label}>{item.label}</SelectItem
            >{/each}
        </SelectContent>
      </Select>{/snippet}</Field
  >
  <output
    data-selection-state
    class="block text-xs text-muted-foreground"
    aria-live="polite">{choice} · {filter}</output
  >
</Card>
