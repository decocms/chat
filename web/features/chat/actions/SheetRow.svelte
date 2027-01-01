<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Action } from "./messageActions";
  let { action, onact }: { action: Action; onact: (act: () => void) => void } =
    $props();
  const act = () => onact(action.run);
  const red = () => action.key === "delete";
</script>

<Button
  variant="ghost"
  class={cn(
    "h-12 w-full justify-start gap-3 rounded-lg px-3 text-base font-normal",
    red() && "text-destructive-text hover:text-destructive-text",
  )}
  {...action.data}
  onclick={act}
  ><Icon
    icon={action.icon}
    size={20}
    class={red() ? undefined : "text-muted-foreground"}
  />{action.label}</Button
>
