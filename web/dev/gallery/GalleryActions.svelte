<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Card from "../../lib/studio/Card.svelte";
  import CardDescription from "../../lib/studio/CardDescription.svelte";
  import CardHeader from "../../lib/studio/CardHeader.svelte";
  import CardTitle from "../../lib/studio/CardTitle.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";

  /** Every button, and how often one was pressed. */
  let { onstatus }: { onstatus: (status: string) => void } = $props();
  let count = $state(0);
  const variants = [
    "default",
    "secondary",
    "outline",
    "ghost",
    "destructive",
    "link",
  ] as const;
  const add = () => {
    count += 1;
  };
  const activate = (variant: string) => () => {
    add();
    onstatus(`${variant} activated`);
  };
</script>

<Card>
  <CardHeader>
    <CardTitle>Actions</CardTitle>
    <CardDescription
      >Variants share focus, disabled and loading behavior.</CardDescription
    >
  </CardHeader>
  <div class="flex flex-wrap gap-2">
    {#each variants as variant (variant)}<Button
        {variant}
        onclick={activate(variant)}>{variant}</Button
      >{/each}
  </div>
  <div class="flex flex-wrap items-center gap-2">
    <Button disabled>Disabled</Button><Button disabled aria-busy="true"
      ><Spinner size="xs" />Saving</Button
    ><Button size="sm" variant="outline">Small</Button><IconButton
      label="Add item"
      onclick={add}><Icon icon="plus" /></IconButton
    ><Tooltip>
      <TooltipTrigger>
        {#snippet child({ props })}<Button
            {...props}
            variant="ghost"
            size="icon-sm"
            aria-label="Search rooms"><Icon icon="search-md" /></Button
          >{/snippet}
      </TooltipTrigger>
      <TooltipContent>Search rooms</TooltipContent>
    </Tooltip>
  </div>
  <p class="m-0 text-xs text-muted-foreground">
    Actions: {count}
  </p>
</Card>
