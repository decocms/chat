<script lang="ts">
  import { ContextMenu } from "bits-ui";
  import { cn } from "../../lib/studio/cn";
  import { pinKind, pinOpens } from "./model";
  import PinLink from "./PinLink.svelte";
  import PinMenu from "./PinMenu.svelte";
  import PinRowFace from "./PinRowFace.svelte";
  import type { PinRowProps } from "./types";

  /** One pin of the room: its row and the row's menu. */
  const props: PinRowProps = $props();
  const id = $derived(props.pin.id);
  const isOpen = () => props.menu.isOpen(id);
  const setOpen = (open: boolean) => props.menu.setOpen(id, open);
  const activate = () => props.actions.activate(id);
  const rowTrigger = (trigger: Record<string, unknown>) =>
    props.menu.trigger(trigger, {
      id,
      hintId: props.hintId,
      menuOnly: props.target.kind === "unavailable",
    });
  // InboxRow's highlight: a rounded inset behind the row, never a full-width band.
  const itemClass = () =>
    cn(
      "relative flex min-w-0 items-center pointer-coarse:select-none [-webkit-touch-callout:none] before:pointer-events-none before:absolute before:inset-x-1 before:inset-y-0.5 before:rounded-lg before:transition-colors before:duration-150 before:content-[''] hover:before:bg-sidebar-accent/70 focus-within:before:bg-sidebar-accent",
      props.selected &&
        "text-sidebar-accent-foreground before:bg-sidebar-accent",
      isOpen() && "before:bg-sidebar-accent",
    );
</script>

<li
  class={itemClass()}
  data-pin-id={id}
  data-pin-kind={pinKind(props.target)}
  data-pin-opens={pinOpens(props.target)}
  data-selected={props.selected || undefined}
  onclickcapture={props.menu.swallowPressClick}
>
  <ContextMenu.Root bind:open={isOpen, setOpen}>
    <ContextMenu.Trigger disabled={!props.live}>
      {#snippet child({ props: trigger })}
        {#if props.target.kind === "link"}<PinLink
            target={props.target}
            trigger={rowTrigger(trigger)}
            interactive={props.actions.interactive}
            t={props.t}
          />{:else}<PinRowFace
            target={props.target}
            trigger={rowTrigger(trigger)}
            live={props.live}
            selected={props.selected}
            pressed={props.pressed}
            filesPending={props.view.filesPending}
            onactivate={activate}
            t={props.t}
          />{/if}
      {/snippet}
    </ContextMenu.Trigger>
    <PinMenu
      {id}
      roomId={props.roomId}
      target={props.target}
      pending={!!props.view.pending}
      menu={props.menu}
      actions={props.actions}
      t={props.t}
    />
  </ContextMenu.Root>
</li>
