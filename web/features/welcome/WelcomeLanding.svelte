<script lang="ts">
  import { untrack } from "svelte";
  import type { Message } from "../../../shared/room";
  import Avatar from "../../lib/components/Avatar.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogDescription from "../../lib/studio/DialogDescription.svelte";
  import DialogFooter from "../../lib/studio/DialogFooter.svelte";
  import DialogHeader from "../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { ApplicationLanguage } from "../application/copy";
  import type { PeopleRoom } from "../people/model";
  import ArrivedAgent from "./arrived/ArrivedAgent.svelte";
  import ArrivedInvite from "./arrived/ArrivedInvite.svelte";
  import ArrivedSkipped from "./arrived/ArrivedSkipped.svelte";
  import { startDoc } from "./arrived/starterDoc";
  import { welcomeText } from "./copy";
  import { closeLanding, type Landing } from "./landing";
  /**
   * The welcome's end, in the room it turned into: one dialog over the room, "Sua sala está pronta" (mock v3, Pamela,
   * deco.chat thread 88c30e5a). It shows how your agent's call goes (it answers in the room itself, live; nothing here
   * speaks for it), or @chat's welcome when you skipped it, then who to bring in: the room's link, and an inline row of
   * emails that sends the room's invites (POST /api/books/:id/members, as the Equipe's "Convidar"). Only for the visit
   * that landed. Closing it ends the landing: the room's "Começando a sala" banner does not come back (RoomScene).
   */
  const props: {
    landing: Landing;
    lang: ApplicationLanguage;
    /** The room's messages: an agent's message after your request is its answer. */
    messages: readonly Message[];
    /** Your first name, for the starter doc. */
    name: string;
    /** The room's link. */
    link: string;
    /** The room as its People list knows it: who is in, who is invited. */
    room: PeopleRoom;
    /** The room's agents (Equipe): turn yours on here, or connect one. */
    onconnect: () => void;
    /** The room's doc: write it (the room socket's `doc` command). */
    writeDoc: (text: string) => Promise<boolean>;
  } = $props();
  const start = () =>
    void startDoc(props.landing, props.lang, props.name, props.writeDoc);
  $effect(() => untrack(start));
  const close = () => closeLanding(props.landing.room);
  const change = (next: boolean) => {
    if (!next) close();
  };
  function connect() {
    close();
    props.onconnect();
  }
  // The way on is the room: focus starts on "Ir para a sala", not on the first invite button.
  const focusGo = (event: Event) => {
    event.preventDefault();
    document.querySelector<HTMLElement>("[data-welcome-go]")?.focus();
  };
</script>

<Dialog open={!props.landing.closed} onOpenChange={change}>
  <DialogContent
    data-welcome-landing
    class="max-h-[90dvh] overflow-auto font-sans text-sm text-foreground"
    closeLabel={welcomeText(props.lang, "close")}
    onOpenAutoFocus={focusGo}
  >
    <DialogHeader class="pr-8 text-left">
      <div class="relative mb-3 size-10">
        <Avatar
          subject={{ kind: "room", title: props.landing.title }}
          size="base"
        />
        <span
          class="absolute -right-1 -bottom-1 flex size-4.5 items-center justify-center rounded-full bg-success text-success-foreground ring-2 ring-card"
          ><Icon icon="check" size={12} /></span
        >
      </div>
      <DialogTitle class="font-sans"
        >{welcomeText(props.lang, "landReady")}</DialogTitle
      >
      <DialogDescription
        ><span class="font-medium text-foreground">{props.landing.title}</span
        >{#if props.landing.idea}{` · ${props.landing.idea}`}{/if}</DialogDescription
      >
    </DialogHeader>

    {#if props.landing.agent}<ArrivedAgent
        lang={props.lang}
        agent={props.landing.agent}
        messages={props.messages}
        onconnect={connect}
      />{:else}<ArrivedSkipped
        lang={props.lang}
        landing={props.landing}
        onconnect={connect}
      />{/if}

    <ArrivedInvite lang={props.lang} link={props.link} room={props.room} />

    <DialogFooter>
      <Button onclick={close} data-welcome-go
        >{welcomeText(props.lang, "goToRoom")}<Icon
          icon="arrow-right"
        /></Button
      >
    </DialogFooter>
  </DialogContent>
</Dialog>
