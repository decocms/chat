<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import { studioType } from "../../lib/components/type";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../lib/studio/PopoverTrigger.svelte";
  import { cn } from "../../lib/studio/utils";
  import RailButton from "../app-navigation/RailButton.svelte";
  import type { OrgsText } from "./copy";
  import type { Org } from "./model";
  /**
   * The rail's optional org filter (one button, under the Inbox): "Todas as orgs" is the default, so the rail keeps
   * every room you can open, whatever its org (Viktor, 1:18:31). A pick shows only that org's rooms and the button
   * takes the org's logo. Each org's row also opens its main room.
   */
  let {
    orgs,
    counts,
    value = $bindable(null),
    open = $bindable(false),
    text,
    onmain,
  }: {
    /** Your orgs and the orgs where you are a guest. */
    orgs: readonly Org[];
    /** Rooms of each org in your navigation. */
    counts: Readonly<Record<string, number>>;
    /** The org shown, or null for all. */
    value?: string | null;
    open?: boolean;
    text: OrgsText;
    onmain?: (org: Org) => void;
  } = $props();
  const picked = $derived(orgs.find((org) => org.id === value) ?? null);
  const total = $derived(Object.values(counts).reduce((a, b) => a + b, 0));
  const count = (n: number) =>
    n === 1 ? text("roomCount") : text("roomsCount", { n });
</script>

{#snippet row(org: Org | null)}<li class="flex items-center gap-1">
    <button
      type="button"
      role="menuitemradio"
      aria-checked={value === (org?.id ?? null)}
      data-org-filter={org?.id ?? "all"}
      class={cn(
        "flex h-10 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-2 text-left font-sans text-sm text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring",
        value === (org?.id ?? null) && "bg-accent",
      )}
      onclick={() => {
        value = org?.id ?? null;
        open = false;
      }}
    >
      {#if org}<Avatar
          subject={{ kind: "room", title: org.name, picture: org.logo }}
          size="xs"
          aria-hidden="true"
        />{:else}<span
          class="flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"
          ><Icon icon="grid-01" size={14} /></span
        >{/if}
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="truncate">{org ? org.name : text("allOrgs")}</span>
        <span class="truncate text-xs text-muted-foreground"
          >{count(org ? (counts[org.id] ?? 0) : total)}</span
        >
      </span>
      {#if value === (org?.id ?? null)}<Icon
          icon="check"
          size={16}
          class="shrink-0"
        />{/if}
    </button>
    {#if org?.mainRoomId && onmain}<IconButton
        label={text("mainRoomOf", { org: org.name })}
        tooltipSide="right"
        class="shrink-0 text-muted-foreground"
        onclick={() => {
          open = false;
          onmain(org);
        }}><Icon icon="home-02" /></IconButton
      >{/if}
  </li>{/snippet}

<Popover bind:open>
  <PopoverTrigger>
    {#snippet child({ props })}<RailButton
        {...props}
        label={picked
          ? `${text("filterOrgs")} · ${picked.name}`
          : text("filterOrgs")}
        icon={picked ? undefined : "grid-01"}
        data-org-filter-button
        >{#if picked}<Avatar
            subject={{ kind: "room", title: picked.name, picture: picked.logo }}
            size="xs"
            aria-hidden="true"
            class="size-7"
          />{/if}</RailButton
      >{/snippet}
  </PopoverTrigger>
  <PopoverContent
    side="right"
    align="start"
    sideOffset={8}
    data-org-filter-menu
    aria-label={text("filterOrgs")}
    class={cn(studioType, "flex w-72 flex-col gap-1 p-1.5 text-foreground")}
  >
    <p class="m-0 px-2 pt-1.5 text-sm font-semibold">{text("filterOrgs")}</p>
    <p class="m-0 px-2 pb-1 text-xs text-muted-foreground">
      {text("filterHint")}
    </p>
    <ul role="menu" class="m-0 list-none space-y-0.5 p-0">
      {@render row(null)}
      {#each orgs as org (org.id)}{@render row(org)}{/each}
    </ul>
    {#if value}<Button
        variant="ghost"
        size="sm"
        class="justify-start"
        onclick={() => {
          value = null;
          open = false;
        }}><Icon icon="x" />{text("allOrgs")}</Button
      >{/if}
  </PopoverContent>
</Popover>
