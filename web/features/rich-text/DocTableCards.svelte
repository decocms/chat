<script lang="ts">
  import type { Snippet } from "svelte";
  import type { RichNode } from "./types";
  import ToggleGroup from "../../lib/studio/ToggleGroup.svelte";
  import ToggleGroupItem from "../../lib/studio/ToggleGroupItem.svelte";
  import { cardVariants } from "../../lib/studio/card";
  import { tableShape } from "./tableShape";
  /** A GFM table in a narrow doc (Pamela, deco.chat thread f1559c1d): each body row is a card, its first cell the
   *  title and the other cells label and value. "Tabela" shows the grid again, with a sideways scroll and the first
   *  column fixed. The labels and the toggle cannot be selected, so a copy of the text has each value once. */
  let {
    node,
    lang,
    cell,
    grid,
  }: {
    node: Extract<RichNode, { kind: "element" }>;
    lang?: string;
    /** Draws a cell's contents with the doc's renderer (links, code, mentions, chips). */
    cell: Snippet<[readonly RichNode[]]>;
    /** Draws the table as the grid. */
    grid: Snippet;
  } = $props();
  const en = $derived(lang === "en");
  const shape = $derived(tableShape(node)!);
  let view = $state<"cards" | "table">("cards");
  const empty = (cells: readonly RichNode[] | undefined) =>
    !cells?.some((item) => item.kind !== "text" || item.text.trim());
</script>

<div data-doc-table={view} class="my-3">
  <div data-doc-table-toggle class="mb-2 flex justify-end select-none">
    <ToggleGroup
      type="single"
      variant="segmented"
      size="sm"
      aria-label={en ? "Table view" : "Vista da tabela"}
      bind:value={
        () => view,
        (next) => {
          // A click on the chosen option sends "": the choice stays.
          if (next === "cards" || next === "table") view = next;
        }
      }
      ><ToggleGroupItem value="cards" class="px-2.5 text-xs"
        >{en ? "Cards" : "Cartões"}</ToggleGroupItem
      ><ToggleGroupItem value="table" class="px-2.5 text-xs"
        >{en ? "Table" : "Tabela"}</ToggleGroupItem
      ></ToggleGroup
    >
  </div>
  {#if view === "cards"}
    <ul class="m-0 grid list-none gap-2 p-0">
      {#each shape.rows as row, index (index)}
        <li
          data-doc-table-card
          class={cardVariants({ size: "flush", class: "min-w-0" })}
        >
          <div class="grid gap-1.5 px-4 py-3 text-sm leading-5">
            {#if empty(row[0])}<p
                class="m-0 font-medium text-muted-foreground select-none"
              >
                {en ? `Row ${index + 1}` : `Linha ${index + 1}`}
              </p>
            {:else}<p class="m-0 min-w-0 font-medium break-words">
                {@render cell(row[0]!)}
              </p>{/if}
            <dl
              class="m-0 grid grid-cols-[minmax(0,6rem)_minmax(0,1fr)] gap-x-3 gap-y-1"
            >
              {#each shape.labels.slice(1) as label, column (column)}
                <dt
                  class="min-w-0 text-xs leading-5 break-words text-muted-foreground select-none"
                >
                  {@render cell(label)}
                </dt>
                <dd class="m-0 min-w-0 break-words">
                  {@render cell(row[column + 1] ?? [])}
                </dd>
              {/each}
            </dl>
          </div>
        </li>
      {/each}
    </ul>
  {:else}
    <!-- The grid scrolls sideways; its first column stays in view. -->
    <div
      class="max-w-full overflow-x-auto rounded-control [&_table]:my-0 [&_table]:w-max [&_table]:min-w-full [&_td]:max-w-64 [&_td]:min-w-32 [&_th]:max-w-64 [&_th]:min-w-32 [&_tr>:first-child]:sticky [&_tr>:first-child]:left-0 [&_tr>:first-child]:z-10 [&_tr>:first-child]:bg-background"
    >
      {@render grid()}
    </div>
  {/if}
</div>
