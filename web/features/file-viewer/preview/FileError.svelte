<script lang="ts" module>
  type Reason = "missing" | "changed" | "denied" | "timeout" | "unavailable";
  /** What each failure says; any other is "unavailable". */
  const SAYS: Record<string, Reason> = {
    missing: "missing",
    "metadata-changed": "changed",
    "signed-out": "denied",
    forbidden: "denied",
    "read-timeout": "timeout",
  };
  const saysOf = (error: string) =>
    Object.hasOwn(SAYS, error) ? SAYS[error]! : "unavailable";
</script>

<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import { buttonVariants } from "../../../lib/studio/button";
  import { viewerText } from "../copy";
  import { fileURL, type ViewerInput } from "../model";
  import type { FileViewer } from "../session";
  import { whenConnected } from "../whenConnected";
  /** Why the file does not show, and the way on: review the access, try again, or nothing when it is gone. */
  let {
    controller,
    error,
    target,
    lang,
  }: {
    controller: FileViewer;
    error: string;
    target: ViewerInput;
    lang: "pt" | "en";
  } = $props();
  const says = $derived(saysOf(error));
  const canRetry = (reason: Reason) =>
    reason === "timeout" || reason === "unavailable";
  const retry = whenConnected(() => controller.retry());
</script>

<p role="alert" class="m-0 text-destructive-text">{viewerText(lang, says)}</p>
{#if says === "denied"}<a href={fileURL(target)} class={buttonVariants()}
    >{viewerText(lang, "access")}</a
  >{:else if canRetry(says)}<Button variant="outline" onclick={retry}
    >{viewerText(lang, "retry")}</Button
  >{/if}
