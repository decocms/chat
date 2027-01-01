<script lang="ts" module>
  import type { WelcomeCopyKey } from "../copy";

  const HELP: readonly WelcomeCopyKey[] = [
    "helpFolder",
    "helpLogin",
    "help",
    "helpDesktop",
  ];
  const COPY: readonly WelcomeCopyKey[] = ["helpCopy"];
</script>

<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { ApplicationLanguage } from "../../application/copy";
  import { welcomeText } from "../copy";
  /** What to check when your agent does not show. */
  let {
    lang,
    client,
    copying = false,
  }: {
    lang: ApplicationLanguage;
    client: string;
    /** You did not copy the prompt yet: only how to copy it. */
    copying?: boolean;
  } = $props();
  const say = (key: WelcomeCopyKey) => welcomeText(lang, key, { client });
</script>

<ul
  data-welcome-help
  class="m-0 flex list-none flex-col gap-1.5 rounded-xl bg-muted/60 p-3 text-sm text-foreground/90 animate-in duration-200 ease-out [--tw-enter-opacity:0] [--tw-enter-translate-y:-0.25rem] motion-reduce:animate-none"
>
  {#each copying ? COPY : HELP as key (key)}<li class="flex items-start gap-2">
      <Icon
        icon="arrow-right"
        size={14}
        class="mt-1 shrink-0 text-muted-foreground"
      />{say(key)}
    </li>{/each}
  {#if !copying}<li class="pt-1 pl-5">
      <Button size="xs" variant="outline" href="/download" target="_blank"
        ><Icon icon="download-01" size={12} />{say("getApp")}</Button
      >
    </li>{/if}
</ul>
