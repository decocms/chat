<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { MeResult } from "../../../shared/schemas";
  import type { Facts } from "../../../shared/state/types";
  import { createApplicationCopy } from "../application/copy";
  import type { SearchSession } from "../app-navigation/search";
  import { searchGroups, searchRows } from "../app-navigation/searchRows";
  import type { MenuPoint } from "../app-navigation/roomMenuTrigger";
  import InboxRow from "../room-sidebar/InboxRow.svelte";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import ChatList from "./ChatList.svelte";
  import { homeIssue, homeText, type HomeLanguage } from "./copy";
  import { dmEntry, roomIcon, targetHref } from "./model";
  /**
   * The phone home's search results, in the list's place (HomeSearch, Gimenes msg 4159): the rows and groups of Cmd+K
   * (searchRows.ts, the same session and data), each drawn with the home list's own row. A room or DM is its row of
   * the list (ChatList, with its last line and badges); a thread, a message or a pasted link is the list's InboxRow
   * with its room's avatar. A tap opens it as Cmd+K does.
   */
  let {
    search,
    me,
    facts,
    now,
    lang,
    ago,
    onmenu,
    mentioned,
  }: {
    search: SearchSession;
    me: MeResult;
    facts: Facts;
    now: number;
    lang: HomeLanguage;
    ago: (time: number) => string;
    onmenu?: (id: string, trigger: HTMLElement, point?: MenuPoint) => void;
    mentioned?: ReadonlySet<string>;
  } = $props();
  const view = $derived(search.state);
  const text = (key: Parameters<typeof homeText>[1]) => homeText(lang, key);
  const t = $derived(createApplicationCopy(lang === "en" ? "en" : "pt"));
  const rows = $derived(
    searchRows({
      me,
      lang,
      query: $view.query,
      recent: [],
      result: $view.result,
      link: search.link($view.query),
    }),
  );
  const groups = $derived(searchGroups(rows, lang));
  const open = (row: (typeof rows)[number]) =>
    search.activateTarget(row.target);
  const retry = () => search.edit($view.query);
</script>

<section
  data-home-search-results
  aria-label={text("search")}
  aria-busy={$view.loading || undefined}
  class="w-full"
>
  {#each groups as { group, label, rows: entries } (group)}<h2
      class="m-0 px-4 pt-3 pb-1 text-xs font-medium text-muted-foreground"
    >
      {label}
    </h2>
    {#if group === "rooms" || group === "dms"}<ChatList
        only={entries.map(({ row }) => row.target.roomId)}
        {label}
        {me}
        {facts}
        {now}
        {lang}
        {ago}
        onnavigate={(target) => search.activateTarget(target)}
        {onmenu}
        {mentioned}
      />{:else}<ul class="m-0 w-full list-none px-2 py-0">
        {#each entries as { row } (row.key)}{@const room =
            row.room ?? me.books.find((book) => book.id === row.target.roomId)}
          {@const dm = room?.dm ? dmEntry(me, room.id) : undefined}
          <li>
            <InboxRow
              data-home-search-hit={group}
              href={targetHref(row.target)}
              title={group === "messages" ? row.detail : row.title}
              time={row.ts ? ago(row.ts) : null}
              muted={row.done}
              done={row.done}
              preview={{
                text: group === "messages" ? row.title : row.detail,
                who: null,
              }}
              {t}
              labels={{ you: t("Você") }}
              onopen={() => open(row)}
            >
              {#snippet avatar()}{#if room}<RoomAvatar
                    size="base"
                    title={dm ? dm.name : (room.title ?? "deco.chat")}
                    icon={roomIcon(room)}
                    person={dm}
                    {lang}
                    surface="background"
                  />{:else}<span
                    class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
                    ><Icon
                      icon={group === "link"
                        ? "link-01"
                        : group === "epics"
                          ? "target-04"
                          : "message-circle-01"}
                      class="size-5"
                    /></span
                  >{/if}{/snippet}
            </InboxRow>
          </li>{/each}
      </ul>{/if}{/each}
  {#if !rows.length && !$view.loading}<p
      data-home-search-empty
      class="m-0 px-4 py-10 text-center text-muted-foreground"
    >
      {text($view.query.trim().length >= 2 ? "noConversations" : "noMatches")}
    </p>{/if}
  {#if $view.loading && !rows.length}<p
      role="status"
      class="m-0 px-4 py-10 text-center text-muted-foreground"
    >
      {text("searching")}
    </p>{:else if $view.loading}<p role="status" class="sr-only">
      {text("searching")}
    </p>{/if}
  {#if $view.result?.failed}<div
      class="flex items-center gap-3 px-4 py-2 text-muted-foreground"
    >
      <p role="status" class="m-0 flex-1">{text("partial")}</p>
      <Button variant="outline" size="sm" onclick={retry}
        >{text("retry")}</Button
      >
    </div>{/if}
  {#if $view.error}<div class="flex items-center gap-3 px-4 py-2">
      <p role="alert" class="m-0 flex-1 break-words text-destructive-text">
        {homeIssue(lang, $view.error, "Não deu para buscar.")}
      </p>
      <Button variant="outline" size="sm" onclick={retry}
        >{text("retry")}</Button
      >
    </div>{/if}
</section>
