<script lang="ts">
  import { AlertDialog as AlertDialogPrimitive } from "bits-ui";
  import { getContext } from "svelte";
  import { buttonClass, type ButtonVariants } from "./button";
  import { ALERT_DIALOG_CLOSE, withoutDataState } from "./overlay";

  let {
    class: className,
    variant,
    onclick,
    ref = $bindable(null),
    child: render,
    children,
    ...rest
  }: AlertDialogPrimitive.ActionProps &
    Pick<ButtonVariants, "variant"> = $props();

  const close = getContext<(() => void) | undefined>(ALERT_DIALOG_CLOSE);
  const act: AlertDialogPrimitive.ActionProps["onclick"] = (event) => {
    onclick?.(event);
    if (!event.defaultPrevented) close?.();
  };
</script>

<AlertDialogPrimitive.Action
  bind:ref
  onclick={act}
  class={buttonClass(variant, undefined, className)}
  {...rest}
>
  {#snippet child({ props })}
    {#if render}
      {@render render({ props: withoutDataState(props) })}
    {:else}
      <button {...withoutDataState(props)}>{@render children?.()}</button>
    {/if}
  {/snippet}
</AlertDialogPrimitive.Action>
