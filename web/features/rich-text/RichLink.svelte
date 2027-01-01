<script lang="ts" module>
  const PILL =
    "inline-flex max-w-full items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 align-middle text-xs font-medium text-foreground underline decoration-current/35 underline-offset-4 hover:decoration-current underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring";
  /** A mention no one here knows: the @mention chip, its page on a click. */
  const ENTITY =
    "rounded-sm bg-brand-purple/12 px-1 font-medium text-brand-purple-text no-underline hover:underline focus-visible:outline-2 focus-visible:outline-ring";
  /** Blue, no underline; a dashed one on hover (Valls). */
  const PLAIN =
    "rounded-sm text-link no-underline decoration-dashed decoration-1 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring";
  const LOOKS: Partial<Record<LinkTarget["kind"], string>> = {
    file: PILL,
    github: PILL,
    entity: ENTITY,
  };
  const isExternal = (target: LinkTarget) =>
    target.kind === "github" || (target.kind === "url" && target.external);
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Room } from "../../../shared/room";
  import Icon from "../../lib/studio/Icon.svelte";
  import { HTML_NS } from "./allowlist";
  import AppLinkChip from "./AppLinkChip.svelte";
  import GithubMark from "./GithubMark.svelte";
  import { openLink } from "./linkPress";
  import { messageHint } from "./links";
  import type { LinkTarget, RichActions, RichNode } from "./types";

  /** A link of the text, by where it goes: a place of this app, a file, GitHub, or a page. */
  const props: {
    node: Extract<RichNode, { kind: "link" }>;
    actions: RichActions;
    /** The open room: a chip for a link to one of its messages or threads needs no request. */
    room: Room | null;
    t: (text: string, vars?: Record<string, string | number>) => string;
    /** The link's text. */
    children: Snippet;
  } = $props();
  const target = $derived(props.node.target);
  const external = $derived(isExternal(target));
  const open = (event: MouseEvent | KeyboardEvent) =>
    openLink(event, target, props.actions, props.room);
  const openByEnter = (event: KeyboardEvent) => {
    if (event.key === "Enter") open(event);
  };
  function hint() {
    if (target.kind === "file") return target.file.name;
    if (target.kind === "github") return target.label || undefined;
    return (
      props.node.title ??
      (target.kind === "message"
        ? messageHint(props.room, target.id, props.t)
        : undefined)
    );
  }
</script>

{#if props.node.namespace !== HTML_NS}<svelte:element
    this={"a"}
    role="link"
    tabindex="0"
    onkeydown={openByEnter}
    xmlns={props.node.namespace}
    href={target.href}
    title={props.node.title}
    target={external ? "_blank" : undefined}
    rel={external ? "noopener noreferrer nofollow ugc" : undefined}
    onclick={open}>{@render props.children()}</svelte:element
  >{:else if target.kind === "app" && target.chip}{#snippet plain()}<a
      href={target.href}
      data-rich-link="app"
      onclick={open}
      class={PLAIN}>{@render props.children()}</a
    >{/snippet}<AppLinkChip
    link={target.link}
    href={target.href}
    room={props.room}
    t={props.t}
    onopen={open}
    {plain}
  />{:else}<a
    href={target.href}
    title={hint()}
    target={external ? "_blank" : undefined}
    rel={external ? "noopener noreferrer nofollow ugc" : undefined}
    onclick={open}
    data-rich-link={target.kind}
    class={LOOKS[target.kind] ?? PLAIN}
    >{#if target.kind === "github"}<GithubMark
      />{#if target.label}{target.label}{:else}{@render props.children()}{/if}{:else if target.kind === "file"}<Icon
        icon="file-02"
        size={16}
      /><span class="min-w-0 break-words">{target.file.name}</span
      >{#if target.version}<small class="text-muted-foreground"
          >v{target.version}</small
        >{/if}{:else}{@render props.children()}{/if}</a
  >{/if}
