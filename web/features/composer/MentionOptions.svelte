<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import Badge from "../../lib/studio/Badge.svelte";
  import BotTag from "../hooks/BotTag.svelte";
  import { CHANNEL_KIND, channelBotId } from "../../../shared/channelBot";
  import { channelBotAvatarUrl } from "../../../shared/avatar";
  import { phoneBarHere } from "../phone-bar/here";
  import type { ChatBridge } from "../../app/chatTypes";
  import type { mentionPicks } from "./model";
  /**
   * The rows of the @ list (mentionPicks): a person, an agent, @room. The room's composer and the editor of a sent
   * message show the same rows; each owns its listbox, its keys and what a pick inserts.
   */
  let {
    items,
    selected,
    idPrefix,
    vb,
    room,
    onchoose,
  }: {
    items: NonNullable<ReturnType<typeof mentionPicks>>["items"];
    selected: number;
    /** Each row's id is `${idPrefix}-${index}`, for the field's aria-activedescendant. */
    idPrefix: string;
    vb: Pick<ChatBridge, "t" | "avatarVersion">;
    /** The room's id: a channel bot's row shows its own picture, as its messages do (Gimenes, thread 0865958b). */
    room?: string;
    onchoose: (index: number) => void;
  } = $props();
  // A person can have several agents, and an agent of yours can come without an id: an agent is its tag, unique in
  // the list (mentionPicks), and a person their email (@room has none).
  const rowKey = (item: (typeof items)[number]) =>
    item.agent ? `agent/${item.handle}` : `person/${item.email}`;
  const onPhone = phoneBarHere();
  /** With the phone's bottom bar: a finger's height, and a space before @room, which calls everyone. */
  const look = (index: number) => [
    "flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left",
    selected === index ? "bg-accent" : "hover:bg-accent",
    onPhone() ? "min-h-touch" : "min-h-8",
    onPhone() && index > 0 && !items[index]?.email && "mt-2",
  ];
  const choose = (index: number) => () => onchoose(index);
  /** On the press: the field keeps the focus. */
  const press = (index: number) => (event: Event) => {
    event.preventDefault();
    onchoose(index);
  };
</script>

{#each items as item, index (rowKey(item))}<button
    id={`${idPrefix}-${index}`}
    type="button"
    role="option"
    data-mention-agent={item.agent_id}
    aria-selected={selected === index}
    class={look(index)}
    onpointerdown={press(index)}
    onclick={choose(index)}
    >{#if item.kind === CHANNEL_KIND}<Avatar
        subject={{
          kind: "bot",
          picture:
            room && channelBotId(item.email)
              ? channelBotAvatarUrl(room, channelBotId(item.email)!)
              : null,
        }}
        size="xs"
        data-avatar="bot"
      />{:else if item.agent}<Avatar
        subject={{ kind: "agent", via: item.kind }}
        size="xs"
      />{:else if item.email}<Avatar
        subject={{
          kind: "person",
          email: item.email,
          version: vb.avatarVersion(item.email),
        }}
        size="xs"
        data-avatar="person"
      />{:else}<Avatar
        subject={{ kind: "person", name: "@" }}
        size="xs"
      />{/if}{#if item.email && !item.agent}<b class="font-medium"
        >{item.label}</b
      ><small class="text-muted-foreground">@{item.handle}</small
      >{#if item.invite}<Badge
          data-mention-invite
          variant="muted"
          size="sm"
          class="ml-auto">{vb.t("Convidar")}</Badge
        >{/if}{:else}<b>@{item.handle}</b
      >{#if item.kind === CHANNEL_KIND}<BotTag
          label={vb.t("Bot instalado nesta sala")}
        />{:else}<small class="text-muted-foreground">{vb.t(item.label)}</small
        >{/if}{/if}</button
  >{/each}
