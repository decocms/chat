<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import type { ApplicationLanguage } from "../../application/copy";
  import type { NewRoom } from "../conversation/newRoom.svelte";
  import { welcomeText, type WelcomeCopyKey } from "../copy";
  import { suggestTitle } from "../model";
  /** A new room: what it is about, and the name it will have. */
  let { lang, draft }: { lang: ApplicationLanguage; draft: NewRoom } = $props();
  const say = (key: WelcomeCopyKey, vars?: Record<string, string>) =>
    welcomeText(lang, key, vars);
  const suggested = $derived(suggestTitle(draft.idea));
  const nameLine = () => say("createName", { title: suggested });
  const make = (event: SubmitEvent) => {
    event.preventDefault();
    void draft.make();
  };
</script>

<form
  class="flex max-w-xl items-center gap-3 rounded-2xl bg-card py-2 pr-2 pl-3 shadow-edge focus-within:shadow-md"
  onsubmit={make}
>
  <Avatar
    subject={{ kind: "room", title: suggested || "·" }}
    size="sm"
    class={suggested ? "" : "opacity-40"}
  />
  <div class="flex min-w-0 flex-1 flex-col">
    <input
      bind:value={draft.idea}
      aria-label={say("createAsk")}
      placeholder={say("createPlaceholder")}
      class="h-7 w-full border-0 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
    />{#if suggested}<span
        data-welcome-suggested
        class="truncate text-xs text-muted-foreground">{nameLine()}</span
      >{/if}
  </div>
  <Button type="submit" disabled={!draft.idea.trim() || draft.making === "busy"}
    >{#if draft.making === "busy"}<Spinner class="size-4" />{/if}{say(
      "create",
    )}</Button
  >
</form>
{#if draft.making === "failed"}<p
    class="m-0 pt-2 text-xs text-destructive-text"
  >
    {say("failed")}
  </p>{/if}
