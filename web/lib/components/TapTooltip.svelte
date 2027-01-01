<script lang="ts">
  import type { Snippet } from "svelte";
  import Tooltip from "../studio/Tooltip.svelte";
  import TooltipContent from "../studio/TooltipContent.svelte";
  import TooltipTrigger from "../studio/TooltipTrigger.svelte";

  /**
   * A Studio tooltip that a tap also toggles on touch screens, where a tooltip alone never opens. The tap still does
   * what the trigger does (a choice is still picked), so use it where showing the label on that tap is welcome.
   * A tapped tooltip stays until the next tap elsewhere or Escape: the tap can move the focus (a choice fills the
   * reply box), and a blur closed it at once. `show` keeps it closed when it returns false (a label that is not cut).
   */
  let {
    label,
    side = "top",
    trigger,
    show,
  }: {
    label: string;
    side?: "top" | "right" | "bottom" | "left";
    trigger: Snippet<[Record<string, unknown>]>;
    show?: (trigger: HTMLElement) => boolean;
  } = $props();
  let open = $state(false),
    pinned = $state(false),
    ref = $state<HTMLElement | null>(null),
    touch = false;
  const allowed = () => (show ? ref !== null && show(ref) : true);
  function pin(next: boolean) {
    pinned = next;
    open = next;
  }
  function press(event: PointerEvent) {
    touch = event.pointerType === "touch";
  }
  function tap() {
    if (touch) pin(!open && allowed());
  }
  $effect(() => {
    if (!pinned) return;
    const close = (event: Event) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === "Escape"
          : !(event.target instanceof Node && ref?.contains(event.target))
      )
        pin(false);
    };
    document.addEventListener("pointerdown", close, true);
    document.addEventListener("keydown", close, true);
    return () => {
      document.removeEventListener("pointerdown", close, true);
      document.removeEventListener("keydown", close, true);
    };
  });
</script>

<Tooltip
  bind:open={
    () => open,
    (value) => {
      if (value || !pinned) open = value && allowed();
    }
  }
  disableCloseOnTriggerClick
>
  <TooltipTrigger bind:ref onpointerdown={press} onclick={tap}>
    {#snippet child({ props })}{@render trigger(props)}{/snippet}
  </TooltipTrigger>
  <TooltipContent {side} sideOffset={4} class="max-w-xs wrap-anywhere"
    >{label}</TooltipContent
  >
</Tooltip>
