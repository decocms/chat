<script lang="ts">
  import { AlertDialog as AlertDialogPrimitive } from "bits-ui";
  import { buttonClass } from "./button";
  import { withoutDataState } from "./overlay";

  let {
    class: className,
    ref = $bindable(null),
    child: render,
    children,
    ...rest
  }: AlertDialogPrimitive.CancelProps = $props();
</script>

<AlertDialogPrimitive.Cancel
  bind:ref
  class={buttonClass("outline", undefined, className)}
  {...rest}
>
  {#snippet child({ props })}
    {#if render}
      {@render render({ props: withoutDataState(props) })}
    {:else}
      <button {...withoutDataState(props)}>{@render children?.()}</button>
    {/if}
  {/snippet}
</AlertDialogPrimitive.Cancel>
