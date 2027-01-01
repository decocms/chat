<script lang="ts">
  import Snapshot from "../../../lib/components/Snapshot.svelte";
  import { copyThreadLink } from "../../room-sidebar/threadActions";
  import ThreadMenu from "../../room-sidebar/ThreadMenu.svelte";
  import type { ApplicationInbox } from "../inbox";
  import type { RowMenu } from "./rowMenu.svelte";
  import type { ThreadLook } from "./ThreadLine.svelte";
  import type { MarkRowDone } from "./types";
  /** The room's thread menu on a row of the Inbox's list, and what each of its actions does here. */
  const props: {
    menu: RowMenu;
    owner: ApplicationInbox;
    t: ThreadLook["t"];
    onstatus?: MarkRowDone;
  } = $props();
  type Open = NonNullable<RowMenu["current"]>;
  const open = $derived(props.menu.current);
  const epic = ({ row }: Open) => ({
    id: row.item.thread,
    title: row.item.title,
    done: row.done,
  });
  /** What a click does, once: the closed menu can still take a second click while it fades out. */
  const actions = (value: Open) => {
    const { binding, row, seenId } = value;
    const { owner, menu, t, onstatus } = props;
    const once =
      <A extends unknown[]>(run: (...args: A) => void) =>
      (...args: A) => {
        if (menu.current === value) run(...args);
      };
    return {
      oncopy: once(() => {
        if (owner.owns(binding))
          void copyThreadLink(row.item.book_id, row.item.thread, menu.say, t);
      }),
      onread: once((read: boolean) => owner.markRead(binding, row.item, read)),
      ondismiss: once(
        () => void owner.dismiss(binding, row.item, seenId, menu.say, t),
      ),
      onstatus: onstatus && once(() => onstatus(binding, row, menu.say)),
    };
  };
</script>

<!-- The menu keeps what it was opened with until it is gone (Snapshot): a click closes it first. -->
{#key open}{#if open}<Snapshot value={open}
      >{#snippet children(value)}<ThreadMenu
          epic={epic(value)}
          point={value.point}
          t={props.t}
          onclose={props.menu.close}
          unread={value.row.strong}
          {...actions(value)}
        />{/snippet}</Snapshot
    >{/if}{/key}
<p role="status" aria-live="polite" class="sr-only">{props.menu.said}</p>
