<script lang="ts" module>
  import type { IconName } from "../../../lib/studio/icons";
  import { HOW_KEYS } from "../conversation/speech";

  const ICONS: Record<(typeof HOW_KEYS)[number], IconName> = {
    howThreads: "message-circle-01",
    howDoc: "file-02",
    howMention: "at-sign",
  };
</script>

<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { ApplicationLanguage } from "../../application/copy";
  import { welcomeText } from "../copy";
  /** How the chat works. */
  let { lang }: { lang: ApplicationLanguage } = $props();
</script>

<ul class="m-0 flex max-w-xl list-none flex-col gap-3 p-0">
  {#each HOW_KEYS as key (key)}<li
      class="flex items-start gap-3 text-[0.875rem] leading-6 text-foreground"
    >
      <Icon
        icon={ICONS[key]}
        size={16}
        class="mt-1.5 shrink-0 text-muted-foreground"
      />{welcomeText(lang, key)}
    </li>{/each}
</ul>
