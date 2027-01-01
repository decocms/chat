<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import type { MeResult } from "../../../shared/schemas";
  import type { RoomRow } from "../../../shared/state/select";
  import { createApplicationCopy } from "../application/copy";
  import InboxRow from "../room-sidebar/InboxRow.svelte";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import {
    roomMenuTrigger,
    type MenuPoint,
  } from "../app-navigation/roomMenuTrigger";
  import { homeText, type HomeLanguage } from "./copy";
  import {
    callText,
    lastLine,
    roomIcon,
    rowTitle,
    targetHref,
    type ConversationEntry,
    type RoomTarget,
    type Wait,
  } from "./model";
  /**
   * A room, a DM or a group in the phone's list. It is the Inbox's row ("Pra você" chip, ThreadInbox): the same
   * InboxRow, avatar size, type and badge (Gimenes: "all should copy for you and use the same sizes"). The avatar is
   * the room's (or the DM's person, or a group's two faces), at the Inbox avatar's 40px.
   */
  const props: {
    row: RoomRow;
    /** Its DM's person, or its group's people. */
    entry: ConversationEntry | undefined;
    /** What waits on you there. */
    waits: readonly Wait[];
    /** An @ of you there that you have not seen yet (the Inbox's mentions). */
    mentioned: boolean;
    me: MeResult;
    now: number;
    lang: HomeLanguage;
    ago: (time: number) => string;
    onnavigate: (target: RoomTarget) => void;
    /** Opens its menu (a long press, a right-click, Shift+F10). */
    onmenu?: (id: string, trigger: HTMLElement, point?: MenuPoint) => void;
  } = $props();
  const room = $derived(props.row.room);
  const t = $derived(createApplicationCopy(props.lang === "en" ? "en" : "pt"));
  const dm = () =>
    props.entry && "dm" in props.entry ? props.entry.dm : undefined;
  const group = () =>
    props.entry && "group" in props.entry ? props.entry.group : undefined;
  const title = () => rowTitle(room, props.entry, props.lang);
  const busy = () => (room.busy_until ?? 0) > props.now;
  const target = (): RoomTarget => ({ roomId: room.id });
  const href = () => targetHref(target());
  const open = () => props.onnavigate(target());
  const openMenu = (trigger: HTMLElement, point?: MenuPoint) =>
    props.onmenu?.(room.id, trigger, point);
  /** The call, then the agent at work, then the newest message. */
  const line = () =>
    callText(room, props.lang) ||
    (busy()
      ? homeText(props.lang, "agentWorking")
      : lastLine(room, props.me, props.lang, dm()) ||
        homeText(props.lang, "noMessages"));
  /** An @ with no ask behind it shows as one. */
  const asks = () =>
    props.waits.length || !props.mentioned
      ? props.waits
      : [{ ref: "m", text: "", author: "" }];
  const groupLabel = (people: readonly { name: string }[]) =>
    homeText(props.lang, "groupWith", {
      names: people.map((person) => person.name).join(", "),
    });
</script>

<li use:roomMenuTrigger={props.onmenu ? openMenu : undefined}>
  <InboxRow
    data-home-chat={room.id}
    href={href()}
    title={title()}
    time={props.row.at ? props.ago(props.row.at) : null}
    strong={props.row.unread}
    preview={{ text: line(), who: null }}
    badge={{
      waits: asks(),
      count: props.row.red,
      unread: props.row.newCount,
    }}
    {t}
    labels={{ you: t("Você") }}
    onopen={open}
  >
    {#snippet avatar()}{@const people = group()?.others}{#if people}<Avatar
          subject={{ kind: "group", people, label: groupLabel(people) }}
          size="base"
          surface="background"
        />{:else}<RoomAvatar
          size="base"
          title={title()}
          icon={roomIcon(room)}
          person={dm()}
          lang={props.lang}
          surface="background"
          busy={busy()}
          call={callText(room, props.lang) || null}
        />{/if}{/snippet}
  </InboxRow>
</li>
