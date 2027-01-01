<script lang="ts" module>
  import { buttonVariants } from "../../lib/studio/button";

  const wide = buttonVariants({ class: "h-14 w-full rounded-full text-base" });
</script>

<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import { authText, type AuthLanguage } from "./copy";

  /** "Boas-vindas ao deco.chat" and "Entrar com a deco", which waits for the page's context. */
  let {
    loading,
    start,
    lang,
  }: {
    loading: boolean;
    /** The sign-in's address at Studio. */
    start: string;
    lang: AuthLanguage;
  } = $props();
  const text = (key: Parameters<typeof authText>[1]) => authText(lang, key);
</script>

<div class="flex flex-col gap-2">
  <h1 class="m-0 text-2xl leading-8 font-medium tracking-tight">
    {text("hello")}
  </h1>
  <p
    role={loading ? "status" : undefined}
    class="m-0 text-base text-muted-foreground"
  >
    {loading ? text("loading") : text("welcome")}
  </p>
</div>
{#if loading}<Button disabled class="h-14 w-full rounded-full text-base"
    >{text("deco")}</Button
  >{:else}<a class={wide} href={start}>{text("deco")}</a>{/if}
