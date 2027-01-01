import { untrack } from "svelte";
import { foldHandle } from "../../../../shared/mention";
import { linkResolver } from "../../rich-text/linkResolver";
import type { FieldLink } from "../fieldTokens";
import {
  appLinksIn,
  knownMention,
  mentionFieldLinks,
  roomLinks,
} from "../model";
import type { ComposerState } from "../drafts";
import type { ComposerProps } from "../types";
import type { DraftInvites } from "./invites.svelte";

type Given = {
  readonly props: ComposerProps;
  readonly draft: ComposerState;
  readonly invites: DraftInvites;
};
/** What the field draws as chips: the people and agents it names, and the links to this app. */
export class FieldChips {
  #given: Given;
  #before = "";
  /** Any link to this app in the draft asks the chat's resolver where it goes, so the field draws its chip (the plain
   *  link shows until the answer comes). A link still being typed at the end of the text waits for what comes after it;
   *  a paste or a drop asks at once. */
  constructor(given: Given) {
    this.#given = given;
    $effect(() => {
      const { text } = given.draft;
      untrack(() => this.#ask(text));
    });
  }
  #ask(text: string) {
    const grew = text.length - this.#before.length > 1;
    this.#before = text;
    for (const { end, link } of appLinksIn(text, window.location.href))
      if (end < text.length || grew)
        linkResolver.request(link, this.#given.props.room);
  }
  mention = (handle: string) => {
    const { invites, props } = this.#given;
    return (
      knownMention(handle, props.room, props.vb.knownNames) ||
      invites.has(handle) ||
      // An agent only by its full form, yours too (Gimenes: no short aliases), as the chat's chips read it
      // (chat/model.ts mentionAuthor); your sandboxes are in it too (room-scope/controller.ts).
      Object.hasOwn(props.agentsByFull ?? {}, foldHandle(handle))
    );
  };
  links = (text: string): FieldLink[] => {
    const { agents = [], room, rooms = [], vb } = this.#given.props,
      page = window.location.href;
    return [
      ...roomLinks(text, rooms, room, page, {
        read: (link) => {
          const state = linkResolver.read(link, room);
          return state.status === "ready" ? state.value : null;
        },
        t: vb.t,
      }),
      ...mentionFieldLinks(text, room, agents, page),
    ].sort((a, b) => a.start - b.start);
  };
}
