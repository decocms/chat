<script lang="ts">
  // The ⇅ of a list's bar (approved mock "ordenar"): a SidebarBarButton in the bar's buttons, before the search
  // (the Inbox: + · ⇅ · search; a room: Não lidas · Fixados · ⇅ · search). It opens a menu with two groups,
  // Mostrar and Ordenar, a ✓ on each choice, and a foot that says whose choice it is, with Restaurar. Away from the
  // default the ⇅ is pressed (filled, as "Não lidas" on): no blue, no dot.
  import Icon from "../../lib/studio/Icon.svelte";
  import DropdownMenu from "../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuTrigger from "../../lib/studio/DropdownMenuTrigger.svelte";
  import DropdownMenuContent from "../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuLabel from "../../lib/studio/DropdownMenuLabel.svelte";
  import DropdownMenuCheckboxItem from "../../lib/studio/DropdownMenuCheckboxItem.svelte";
  import DropdownMenuSeparator from "../../lib/studio/DropdownMenuSeparator.svelte";
  import DropdownMenuItem from "../../lib/studio/DropdownMenuItem.svelte";
  import SidebarBarButton from "../../lib/components/SidebarBarButton.svelte";
  import {
    DEFAULT_PREFS,
    LIST_SHOWS,
    isDefaultPrefs,
    listSorts,
    type ListKey,
    type ListShow,
    type ListSort,
  } from "./model";
  import { listOrder, setListOrder } from "./store";
  import { showLabel, sortLabel } from "./copy";
  let {
    list,
    me,
    t,
  }: {
    list: ListKey;
    /** Your email: the choice is yours (model.ts listOrderKey). */
    me: string;
    t: (pt: string, vars?: Record<string, string | number>) => string;
  } = $props();
  const prefs = $derived(listOrder(me, list));
  const changed = $derived(!isDefaultPrefs($prefs));
  const showHint = (show: ListShow) =>
    show === "you"
      ? t("Pedem algo a você")
      : show === "them"
        ? t("Você escreveu por último")
        : "";
  const sortHint = (sort: ListSort) =>
    sort === "recent"
      ? t("Mais novo primeiro")
      : sort === "notif"
        ? t("@ e números no topo")
        : t("Abertas por recência, feitas no fim");
  const scope = $derived(
    list === "inbox"
      ? t("Só para o Inbox, só para você")
      : list === "dms"
        ? t("Só para suas DMs, só para você")
        : t("Só para esta sala, só para você"),
  );
</script>

{#snippet choice(label: string, hint: string, isDefault: boolean)}<span
    class="flex min-w-0 flex-1 flex-col"
    ><span class="truncate">{label}</span>{#if hint}<span
        class="truncate text-xs text-muted-foreground">{hint}</span
      >{/if}</span
  >{#if isDefault}<span class="shrink-0 text-xs text-muted-foreground"
      >{t("padrão")}</span
    >{/if}{/snippet}

<DropdownMenu>
  <DropdownMenuTrigger>
    {#snippet child({ props })}<SidebarBarButton
        {...props}
        data-list-order={list}
        pressed={changed}
        label={changed
          ? t("Ordenar e mostrar (alterado)")
          : t("Ordenar e mostrar")}
        tooltip={t("Ordenar e mostrar")}
        ><Icon icon="switch-vertical-01" size={15} /></SidebarBarButton
      >{/snippet}
  </DropdownMenuTrigger>
  <DropdownMenuContent
    align="end"
    class="w-72 max-w-[calc(100vw-2rem)] font-sans"
    data-list-order-menu={list}
  >
    <DropdownMenuLabel class="text-xs text-muted-foreground"
      >{t("Mostrar")}</DropdownMenuLabel
    >
    {#each LIST_SHOWS as show (show)}<DropdownMenuCheckboxItem
        data-list-show={show}
        checked={$prefs.show === show}
        closeOnSelect={false}
        onCheckedChange={() => setListOrder(me, list, { ...$prefs, show })}
        >{@render choice(
          showLabel(show, t),
          showHint(show),
          show === DEFAULT_PREFS.show,
        )}</DropdownMenuCheckboxItem
      >{/each}
    <DropdownMenuSeparator />
    <DropdownMenuLabel class="text-xs text-muted-foreground"
      >{t("Ordenar")}</DropdownMenuLabel
    >
    {#each listSorts(list) as sort (sort)}<DropdownMenuCheckboxItem
        data-list-sort={sort}
        checked={$prefs.sort === sort}
        closeOnSelect={false}
        onCheckedChange={() => setListOrder(me, list, { ...$prefs, sort })}
        >{@render choice(
          sortLabel(sort, t),
          sortHint(sort),
          sort === DEFAULT_PREFS.sort,
        )}</DropdownMenuCheckboxItem
      >{/each}
    <DropdownMenuSeparator />
    <div class="flex items-center gap-2 py-1 pr-1 pl-2">
      <span class="min-w-0 flex-1 truncate text-xs text-muted-foreground"
        >{scope}</span
      >
      <DropdownMenuItem
        data-list-order-reset
        disabled={!changed}
        class="shrink-0 py-1 text-xs font-medium"
        onSelect={() => setListOrder(me, list, DEFAULT_PREFS)}
        >{t("Restaurar")}</DropdownMenuItem
      >
    </div>
  </DropdownMenuContent>
</DropdownMenu>
