<script lang="ts">
  import { untrack, type Snippet } from "svelte";
  import { get } from "svelte/store";
  import { paneFocus } from "../room-layout/focus";
  import type { BrowserApplicationServices } from "./browser";
  import type { ApplicationInbox, InboxBinding } from "./inbox";
  import type { ApplicationRoomList } from "./shellTypes";
  import { editable, moveKey, stepKey } from "./listKeys";
  import { deskActions, openThread } from "./deskThread";
  /**
   * The desktop Home's page (Gimenes, Inbox v3), right of the app's sidebar (SmartSidebar: Conversas, or the
   * DMs). Nothing open: `idle` (AppShell: the smart Inbox opening, or why it could not open; Pamela's notice,
   * HomeNotice, is gone: `/` lands in the smart Inbox, Pamela 2026-12-17). A thread the Inbox's list opened: the room itself
   * (RoomScene, as a DM beside the DM list), opened as a look that reads that thread (`/b/:id?t=…&inbox=1`,
   * services: peek + reads), so its red number goes here and in the room. The open thread is the route: Back steps
   * through what you opened. Nothing opens by itself (that would read a thread you did not pick).
   * Keys: j/k (or ↓/↑) move in the sidebar's list, Enter / o open, Esc closes the thread, then leaves the Inbox for
   * the DMs. Alt+↓ / Alt+↑ open the next / previous row from anywhere on the page, the composer too: read a thread,
   * go to the next one without the mouse (Viktor: a keyboard user works the list with you).
   */
  const props: {
    owner: ApplicationInbox;
    binding: InboxBinding;
    services: BrowserApplicationServices;
    /** The room the list opened (AppShell's room view), with the list's header and Done. */
    room?: Snippet<[ApplicationRoomList]>;
    /** Beside the list with no thread open (AppShell: the smart Inbox opening, or its error and retry). */
    idle?: Snippet;
  } = $props();
  const { opening, owner, services, inbox, personal, facts, application, t } =
    untrack(() => ({
      opening: props.binding,
      owner: props.owner,
      services: props.services,
      inbox: props.owner.state,
      personal: props.services.personal.state,
      facts: props.services.personal.facts,
      application: props.services.state,
      t: props.services.t,
    }));
  const open = $derived(openThread(application.current.route));
  const thread = deskActions(owner, opening, services, () => ({
    open,
    facts: facts.current,
    inbox: inbox.current,
    me: personal.current.me,
  }));
  function keys(event: KeyboardEvent) {
    if (thread.current() && !event.defaultPrevented && stepKey(event)) return;
    if (
      !thread.current() ||
      event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      editable(event.target)
    )
      return;
    // Esc: out of the full-screen thing first, then the open thread closes.
    if (event.key === "Escape") {
      if (get(paneFocus)) {
        event.preventDefault();
        paneFocus.set(false);
      } else if (open) {
        event.preventDefault();
        thread.close();
      }
      return;
    }
    moveKey(event);
  }
</script>

<svelte:window onkeydown={keys} />

<section
  data-home-desk
  aria-label={t("Caixa de entrada")}
  class="relative flex h-full min-h-0 min-w-0 flex-1 flex-row font-sans text-foreground"
>
  <div
    data-home-workspace
    data-item={open?.key}
    class={[
      "min-h-0 min-w-0 flex-1",
      // Nothing open: right of the Inbox's box, which the page runs under (AppShell `data-list-open`).
      !(open && props.room) && "my-2 mr-2 in-data-list-open:ml-[281px]",
    ]}
  >
    {#if open && props.room}<div
        data-room-root
        class="h-full min-h-0 min-w-0 overflow-hidden"
      >
        {@render props.room(thread.list(open))}
      </div>
    {:else}{@render props.idle?.()}{/if}
  </div>
</section>
