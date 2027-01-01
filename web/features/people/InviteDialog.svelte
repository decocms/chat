<script lang="ts" module>
  import type { ChatBridge } from "../../app/chatTypes";
  import type { PeopleRequest } from "./api";
  import type { PeopleRoom } from "./model";

  export type InviteDialogProps = {
    open?: boolean;
    room: PeopleRoom;
    /** People you already share rooms with (`/api/me` people): the suggestions. */
    friends?: readonly string[];
    vb: {
      t: ChatBridge["t"];
      name: (email: string) => string;
      avatarVersion: (email: string) => number | null | undefined;
      /** The room's notice at the foot of the screen, for "Convite enviado". */
      notice?: (text: string) => void;
    };
    request?: PeopleRequest;
    returnFocus?: () => HTMLElement | null;
  };
</script>

<script lang="ts">
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogDescription from "../../lib/studio/DialogDescription.svelte";
  import DialogHeader from "../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import Separator from "../../lib/studio/Separator.svelte";
  import { cn } from "../../lib/studio/cn";
  import { studioType } from "../../lib/components/type";
  import { createInvite } from "./invite/invite.svelte";
  import InviteFailures from "./invite/InviteFailures.svelte";
  import InviteField from "./invite/InviteField.svelte";
  import InviteFooter from "./invite/InviteFooter.svelte";
  import InviteLink from "./invite/InviteLink.svelte";
  import InviteOwnerOnly from "./invite/InviteOwnerOnly.svelte";
  import InvitePending from "./invite/InvitePending.svelte";
  import InviteReview from "./invite/InviteReview.svelte";
  import { inviteTitle } from "./invite/words";
  /**
   * "Convidar pessoas" as a modal, like Discord's (Pamela, deco.chat thread 9fea5a73): many emails as chips,
   * suggestions from the people you share rooms with, the room's link and "Aberta pra @domínio", and the invites
   * that wait, with copiar / reenviar / cancelar. Each email is one POST /api/books/:id/members, as before.
   */
  let { open = $bindable(false), ...props }: InviteDialogProps = $props();
  const invite = createInvite(() => props, {
    get open() {
      return open;
    },
    set open(value) {
      open = value;
    },
  });
  const t = invite.t;
  const focusField = (event: Event) => {
    event.preventDefault();
    invite.focus();
  };
  const focusBack = (event: Event) => {
    const target = props.returnFocus?.();
    if (!target?.isConnected) return;
    event.preventDefault();
    target.focus();
  };
  const closeListFirst = (event: KeyboardEvent) => {
    if (!invite.listOpen) return;
    event.preventDefault();
    invite.closeList();
  };
</script>

<Dialog bind:open>
  <DialogContent
    closeLabel={t("Fechar")}
    preventScroll={false}
    preventOverflowTextSelection={false}
    data-invite-dialog
    onOpenAutoFocus={focusField}
    onCloseAutoFocus={focusBack}
    onEscapeKeydown={closeListFirst}
    class={cn(
      studioType,
      "flex max-h-[calc(100dvh-3rem)] flex-col gap-0 p-0 text-sm text-foreground md:max-w-[32.5rem]",
    )}
  >
    <DialogHeader class="px-5 pt-5 pr-12 pb-1 text-left">
      <DialogTitle class="text-base font-semibold"
        >{inviteTitle(props.room, t)}</DialogTitle
      >
      <DialogDescription class="text-sm text-muted-foreground"
        >{t(
          "Quem você convidar recebe um email e entra na sala com um clique.",
        )}</DialogDescription
      >
    </DialogHeader>
    <div class="flex min-h-0 flex-col gap-4 overflow-y-auto px-5 pt-3 pb-1">
      {#if invite.reviewing}<InviteReview {invite} />{:else}
        {#if invite.ownerOnly}<InviteOwnerOnly {t} />{/if}
        <InviteFailures failures={invite.failures} {t} />
        {#if !invite.ownerOnly}<InviteField {invite} /><Separator />{/if}
        <InviteLink {invite} />
        <Separator />
        <InvitePending {invite} />
      {/if}
    </div>
    <InviteFooter {invite} />
  </DialogContent>
</Dialog>
