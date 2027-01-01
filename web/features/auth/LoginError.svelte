<script lang="ts" module>
  import { buttonVariants } from "../../lib/studio/button";

  const again = buttonVariants({
    variant: "outline",
    size: "sm",
    class: "shrink-0 rounded-full",
  });
</script>

<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import {
    authText,
    loginDetails,
    loginIssue,
    type AuthLanguage,
  } from "./copy";
  import type { LoginView } from "./session";

  /** The pill under the card: what happened in a person's words, "Tentar de novo", and "Ver detalhes". */
  let {
    view,
    start,
    lang,
    load,
    details = $bindable(),
  }: {
    view: LoginView;
    /** The sign-in's address at Studio. */
    start: string;
    lang: AuthLanguage;
    load: () => void;
    details: boolean;
  } = $props();
  const text = (key: Parameters<typeof authText>[1]) => authText(lang, key);
  const step = $derived(view.context?.step);
  const toggle = () => {
    details = !details;
  };
</script>

<div
  role="alert"
  data-login-error
  class="flex flex-col rounded-[20px] bg-[color-mix(in_oklab,var(--color-card),var(--color-destructive)_6%)] px-4 pt-4 pb-3 dark:bg-[color-mix(in_oklab,var(--color-card),var(--color-destructive)_14%)]"
>
  <div class="flex items-center gap-2">
    <Icon
      icon="alert-triangle"
      size={22}
      class="shrink-0 self-start text-destructive-text"
    />
    <p class="m-0 min-w-0 flex-1 text-destructive-text">
      {loginIssue(lang, view.error, step)}
    </p>
    {#if view.context}<a class={again} href={start}>{text("tryAgain")}</a
      >{:else}<Button
        variant="outline"
        size="sm"
        class="shrink-0 rounded-full"
        onclick={load}>{text("tryAgain")}</Button
      >{/if}
  </div>
  {#if loginDetails(view.error, step)}<button
      type="button"
      aria-expanded={details}
      class="mt-1 ml-8 cursor-pointer self-start border-0 bg-transparent p-0 text-xs font-medium text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
      onclick={toggle}>{details ? text("hideDetails") : text("details")}</button
    >
    {#if details}<pre
        title={text("detailsHelp")}
        class="m-0 mt-2 ml-8 font-mono text-xs whitespace-pre-wrap break-words text-muted-foreground">{loginDetails(
          view.error,
          step,
        )}</pre>{/if}{/if}
</div>
