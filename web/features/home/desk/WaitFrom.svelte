<script lang="ts" module>
  const AGENT = { kind: "agent" } as const,
    CHAT = { kind: "chat" } as const;
</script>

<script lang="ts">
  import type { MeResult } from "../../../../shared/schemas";
  import type { AvatarSubject } from "../../../lib/components/avatar";
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import { homeText, type HomeLanguage } from "../copy";
  import { claudeWait, personVersion, type Wait } from "../model";
  import { waitFrom } from "./words";
  /** Who waits on you, on a card: a task in review, your Claude, chat or a person, and since when. */
  let {
    wait,
    me,
    lang,
    ago,
  }: {
    wait: Wait;
    me: MeResult;
    lang: HomeLanguage;
    ago: (time: number) => string;
  } = $props();
  const author = (): AvatarSubject => ({
    kind: "person",
    email: wait.author,
    version: personVersion(me, wait.author),
  });
</script>

<span
  class="flex min-w-0 items-center gap-2 text-xs leading-5 text-muted-foreground"
  >{#if wait.ref.startsWith("t")}<Icon icon="check" size={14} /><span
      class="min-w-0 flex-1 truncate">{homeText(lang, "deskTask")}</span
    >{:else if claudeWait(wait)}<Avatar
      subject={AGENT}
      size="2xs"
      class="text-[10px]"
    /><span class="min-w-0 flex-1 truncate font-medium text-destructive-text"
      >{waitFrom(wait, lang)} · {homeText(lang, "needsYou")}</span
    >{:else if wait.author === "ai"}<Avatar
      subject={CHAT}
      size="2xs"
      class="text-[10px]"
    /><span class="min-w-0 flex-1 truncate">{waitFrom(wait, lang)}</span
    >{:else}<Avatar subject={author()} size="2xs" /><span
      class="min-w-0 flex-1 truncate">{waitFrom(wait, lang)}</span
    >{/if}<span class="shrink-0 tabular-nums">{ago(wait.ts)}</span></span
>
