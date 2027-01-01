<script lang="ts">
  import Select from "../../../lib/studio/Select.svelte";
  import SelectContent from "../../../lib/studio/SelectContent.svelte";
  import SelectItem from "../../../lib/studio/SelectItem.svelte";
  import SelectTrigger from "../../../lib/studio/SelectTrigger.svelte";
  import SelectValue from "../../../lib/studio/SelectValue.svelte";
  import Matrix from "../Matrix.svelte";

  /** Every look and size of a Select in each state. */
  const PROJECTS = [
    { value: "all", label: "All projects" },
    { value: "site", label: "Site" },
  ];
  const STATE_ROWS = [
    "outline-default",
    "outline-sm",
    "outline-xs",
    "filled-default",
    "filled-sm",
    "filled-xs",
  ] as const;
  const STATE_LABELS = {
    "outline-default": "outline · 36",
    "outline-sm": "outline · 32",
    "outline-xs": "outline · 28",
    "filled-default": "filled · 36",
    "filled-sm": "filled · 32",
    "filled-xs": "filled · 28",
  };
  const ROW_VARIANT = {
    "outline-default": "outline",
    "outline-sm": "outline",
    "outline-xs": "outline",
    "filled-default": "filled",
    "filled-sm": "filled",
    "filled-xs": "filled",
  } as const;
  const ROW_SIZE = {
    "outline-default": "default",
    "outline-sm": "sm",
    "outline-xs": "xs",
    "filled-default": "default",
    "filled-sm": "sm",
    "filled-xs": "xs",
  } as const;
  const STATES = [undefined, "hover", "focus-visible", undefined, undefined];
</script>

<Matrix
  columns={["Default", "Hover", "Focus", "Placeholder", "Disabled"]}
  rows={STATE_ROWS}
  labels={STATE_LABELS}
>
  {#snippet cell(row, index)}
    <Select
      value={index === 3 ? "" : "all"}
      items={PROJECTS}
      disabled={index === 4}
    >
      <SelectTrigger
        variant={ROW_VARIANT[row]}
        size={ROW_SIZE[row]}
        data-pseudo={STATES[index]}
      >
        <SelectValue placeholder="Pick a project" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all" label="All projects">All projects</SelectItem>
        <SelectItem value="site" label="Site">Site</SelectItem>
      </SelectContent>
    </Select>
  {/snippet}
</Matrix>
