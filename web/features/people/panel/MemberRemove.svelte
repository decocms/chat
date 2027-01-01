<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { cn } from "../../../lib/studio/cn";
  import { removePersonText } from "../words";
  import { quietAction } from "./look";

  /** At the end of a person's row: the button that takes them out of the room, or cancels their invite. */
  let {
    email,
    kind,
    removable,
    busy,
    t,
    onremove,
  }: {
    email: string;
    /** "member": a row of the members pane. "person": of the sidebar. "invite": someone invited, in both. */
    kind: "member" | "person" | "invite";
    removable: boolean;
    busy: boolean;
    t: ChatBridge["t"];
    onremove: (button: HTMLElement) => void;
  } = $props();
  const remove = (event: MouseEvent & { currentTarget: HTMLElement }) =>
    onremove(event.currentTarget);
</script>

{#if kind === "member"}<!-- The remove button keeps its place on every row, so the row does not move on hover; never on
  your own row (Pamela, mock "B" v3). -->
  <span
    data-remove-slot
    class={cn("flex size-6 shrink-0", !removable && "pointer-events-none")}
    >{#if removable}<IconButton
        variant="ghost-destructive"
        size="icon-xs"
        class="invisible group-hover/member:visible group-focus-within/member:visible focus-visible:visible [@media(hover:none)]:visible"
        data-remove={email}
        label={t("Remover da sala")}
        tooltipSide="bottom"
        disabled={busy}
        onclick={remove}><Icon icon="user-minus-01" /></IconButton
      >{/if}</span
  >{:else if removable}<IconButton
    variant="ghost-destructive"
    size="icon-xs"
    class={quietAction}
    data-remove={email}
    label={kind === "invite"
      ? t("Cancelar convite")
      : removePersonText(email, t)}
    disabled={busy}
    onclick={remove}><Icon icon="x" /></IconButton
  >{/if}
