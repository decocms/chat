<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import CardInset from "../../../lib/studio/CardInset.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { ApplicationLanguage } from "../../application/copy";
  import { welcomeText } from "../copy";
  import type { Landing } from "../landing";
  /** You skipped your agent: @chat's welcome. */
  let {
    lang,
    landing,
    onconnect,
  }: {
    lang: ApplicationLanguage;
    landing: Landing;
    onconnect: () => void;
  } = $props();
  const welcome = () =>
    welcomeText(lang, "landSkipped", { room: landing.title });
</script>

<CardInset
  class="flex flex-col gap-2.5 rounded-control"
  data-welcome-landing-agent="skipped"
  aria-live="polite"
>
  <div class="flex items-start gap-2.5" data-welcome-landing-chat>
    <Avatar subject={{ kind: "chat" }} size="sm" />
    <div class="flex min-w-0 flex-1 flex-col gap-0.5">
      <p class="m-0 font-medium">{welcome()}</p>
      <p class="m-0 text-xs text-muted-foreground">
        {welcomeText(
          lang,
          landing.doc ? "landSkippedDocNote" : "landSkippedNote",
        )}
      </p>
    </div>
  </div>
  <div class="pl-10.5">
    <Button size="sm" variant="outline" onclick={onconnect}
      ><Icon icon="plus" size={14} />{welcomeText(lang, "landConnect")}</Button
    >
  </div>
</CardInset>
