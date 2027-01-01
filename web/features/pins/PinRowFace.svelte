<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/cn";
  import { kindClass, markerClass, rowClass } from "./look";
  import type { PinTarget } from "./model";
  import PinText from "./PinText.svelte";
  import type { Translate } from "../../lib/translate";
  import { insideDetail, liveDetail } from "./words";

  /**
   * Row: [kind icon] label / detail [marker]. The marker says what a click does:
   * the chevron opens inside deco.chat, "external" (PinLink) leaves it in a new tab.
   */
  let {
    target,
    trigger,
    live,
    selected,
    pressed,
    filesPending,
    onactivate,
    t,
  }: {
    target: Exclude<PinTarget, { kind: "link" }>;
    /** The row's menu props (rowMenu.svelte.ts). */
    trigger: Record<string, unknown>;
    live: boolean;
    selected: boolean;
    /** The live window shows this pin. */
    pressed: boolean;
    filesPending: boolean;
    onactivate: () => void;
    t: Translate;
  } = $props();
  const buttonClass = cn(
    rowClass,
    "justify-start font-normal hover:bg-transparent",
  );
  // A click that the menu took (the end of a long press) has its default prevented.
  const activate = (event: MouseEvent) => {
    if (!event.defaultPrevented) onactivate();
  };
</script>

{#if target.kind === "live"}
  <Button
    {...trigger}
    variant="ghost"
    class={buttonClass}
    disabled={!live}
    aria-pressed={pressed}
    onclick={activate}
  >
    <span class={cn(kindClass, "bg-warning/15")} data-pin-icon="live"
      ><Icon icon="globe-02" size={16} class="text-warning" /></span
    ><PinText label={target.label} detail={liveDetail(t, target.host)} /><Icon
      icon="chevron-right"
      class={markerClass}
    />
  </Button>
{:else if target.kind === "file" || target.kind === "app" || target.kind === "file-unloaded"}
  <Button
    {...trigger}
    variant="ghost"
    class={buttonClass}
    disabled={!live}
    aria-current={selected ? "true" : undefined}
    onclick={activate}
  >
    {#if target.kind === "app"}<span
        class={kindClass}
        data-pin-icon="tile"
        aria-hidden="true"
        ><Avatar
          subject={{ kind: "room", title: target.label }}
          size="2xs"
          class="size-full rounded-lg"
        /></span
      >{:else}<span class={kindClass} data-pin-icon="file"
        ><Icon icon="file-02" size={16} class="text-muted-foreground" /></span
      >{/if}<PinText
      label={target.label}
      detail={insideDetail(t, target, filesPending)}
    /><Icon icon="chevron-right" class={markerClass} />
  </Button>
{:else}
  <!-- Focusable so the keyboard can reach its menu (the only way to unpin it). -->
  <div {...trigger} class={cn(rowClass, "text-muted-foreground")}>
    <span class={kindClass}><Icon icon="alert-triangle" size={16} /></span
    ><PinText label={target.label} detail={t(target.reason)} />
  </div>
{/if}
