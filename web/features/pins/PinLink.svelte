<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import { kindClass, markerClass, rowClass } from "./look";
  import type { PinTarget } from "./model";
  import PinText from "./PinText.svelte";
  import type { Translate } from "../../lib/translate";

  /** The row of a pinned link: it leaves deco.chat in a new tab. */
  let {
    target,
    trigger,
    interactive,
    t,
  }: {
    target: Extract<PinTarget, { kind: "link" }>;
    /** The row's menu props (rowMenu.svelte.ts). */
    trigger: Record<string, unknown>;
    interactive: () => boolean;
    t: Translate;
  } = $props();
  const follow = (event: MouseEvent) => {
    if (!interactive()) event.preventDefault();
  };
</script>

<a
  {...trigger}
  href={target.href}
  target="_blank"
  rel="noopener noreferrer"
  onclick={follow}
  class={rowClass}
>
  <span class={kindClass} data-pin-icon={target.github ? "github" : "globe"}
    ><Icon
      icon={target.github ? "git-branch-01" : "globe-02"}
      size={18}
      class="text-muted-foreground"
    /></span
  ><PinText label={target.label} detail={target.detail} /><Icon
    icon="link-external-01"
    class={markerClass}
  /><span class="sr-only">{t("abre em nova aba")}</span>
</a>
