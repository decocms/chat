<script lang="ts" module>
  const nameOf = (email: string) => email.split("@")[0] ?? email;
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import ErrorState from "../../../lib/components/ErrorState.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import { personVersion, roomIcon, type RoomSummary } from "../../home/model";
  import type { BrowserApplicationServices } from "../browser";
  import type { PinnedThreads } from "../pinnedThreads";
  import ThreadInbox from "../ThreadInbox.svelte";
  import { inboxThreadRows, type ThreadInboxRow } from "../threadInbox";
  /** Your threads of one pinned room: a click goes straight to the thread. */
  const props: {
    room: RoomSummary;
    services: BrowserApplicationServices;
    pinned: PinnedThreads;
    /** The thread open now (its row's key). */
    selected: string | null;
    ago: (ts: number) => string;
    onleave: (target: { roomId: string; thread?: string }) => void;
  } = $props();
  const { list, personal, facts, t } = untrack(() => ({
    list: props.pinned.state,
    personal: props.services.personal.state,
    facts: props.services.personal.facts,
    t: props.services.t,
  }));
  const me = () => personal.current.me ?? null;
  const phase = $derived(list.current.phase);
  // The room's threads that the last read listed, as every list of threads draws them (one thread map).
  const scope = () => ({ room: props.room.id });
  const rows = $derived(
    inboxThreadRows(
      facts.current,
      scope(),
      list.current.keys,
      me()?.notification_level,
    ),
  );
  const retry = () => void props.pinned.read(true);
  const versionOf = (email: string) => personVersion(me(), email);
  const iconOf = () => roomIcon(props.room) || null;
  const open = (row: ThreadInboxRow) =>
    props.onleave({ roomId: row.item.book_id, thread: row.item.thread });
  const openRoom = () => props.onleave({ roomId: props.room.id });
</script>

<h2
  class="m-0 truncate px-3 pt-2.5 pb-1 text-xs font-medium text-muted-foreground"
>
  {props.room.title ?? "deco.chat"}
</h2>
<div class="max-h-128 min-h-0 overflow-y-auto overscroll-contain">
  {#if phase === "error" && !rows.length}<div class="p-2">
      <ErrorState
        title={t("Não deu para carregar suas threads.")}
        compact
        onretry={retry}
        retryLabel={t("Tentar de novo")}
      />
    </div>{:else}<ThreadInbox
      {rows}
      me={me()?.email ?? ""}
      loading={!rows.length && (phase === "loading" || phase === "idle")}
      selected={props.selected}
      {t}
      ago={props.ago}
      lang={props.services.language === "en" ? "en" : "pt"}
      name={nameOf}
      avatarVersion={versionOf}
      roomIcon={iconOf}
      onopen={open}
      empty={t("Nenhuma thread sua nesta sala.")}
    />{/if}
</div>
<div class="border-t border-border p-1">
  <Button
    variant="ghost"
    size="sm"
    class="w-full justify-start"
    onclick={openRoom}>{t("Abrir sala")}</Button
  >
</div>
