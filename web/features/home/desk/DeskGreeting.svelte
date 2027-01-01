<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import Heading from "../../../lib/ui/Heading.svelte";
  import { homeIssueKnown, homeText } from "../copy";
  import { mountCube } from "../cube";
  import HomeSkeleton from "../HomeSkeleton.svelte";
  import type { HomeBridge } from "../types";
  import { headline } from "./words";
  /** The agent's cube and one sentence on what waits on you; or that your account loads, or did not load. */
  let { home, waits }: { home: HomeBridge; waits: number } = $props();
  const account = $derived(home.personal.state.current);
  const first = $derived(account.me?.name?.split(" ")[0]);
  const hello = () =>
    first
      ? homeText(home.lang, "deskHello", { name: first })
      : homeText(home.lang, "deskHelloAnon");
  const issue = () =>
    account.error ? homeIssueKnown(home.lang, account.error) : "";
  let cube = $state.raw<HTMLCanvasElement | null>(null);
  $effect(() => {
    if (cube) return mountCube(cube);
  });
  const retry = (event: Event & { currentTarget: EventTarget & Element }) => {
    if (event.currentTarget.isConnected) void home.personal.refresh();
  };
</script>

<section class="mt-[10vh] flex flex-col items-center max-md:mt-4">
  <canvas
    bind:this={cube}
    width="512"
    height="512"
    aria-hidden="true"
    class="size-[200px] max-md:size-[112px]"
  ></canvas>
  {#if account.me}<Heading
      level={1}
      class="m-0 mt-1 text-center text-4xl font-medium tracking-tight text-balance tabular-nums max-md:text-[28px] max-md:leading-9"
      >{#if waits}{headline(
          waits,
          home.lang,
        )}{:else}<!-- Nothing waits: a greeting, and that nothing waits. -->
        <span class="block">{hello()}</span><span
          class="block text-muted-foreground">{headline(0, home.lang)}</span
        >{/if}</Heading
    >{:else if account.error}<Heading
      level={1}
      class="m-0 mt-1 text-center text-3xl font-medium tracking-tight text-balance"
      >{homeText(home.lang, "deskLoadFailed")}</Heading
    >
    <!-- A known issue gets its sentence; a raw server code stays out of the way. -->
    {#if issue()}<p class="m-0 mt-2 text-muted-foreground" role="alert">
        {issue()}
      </p>{/if}
    <Button
      class="mt-5"
      variant="outline"
      disabled={account.loading}
      aria-busy={account.loading || undefined}
      onclick={retry}
      >{#if account.loading}<Spinner size="xs" />{/if}{homeText(
        home.lang,
        "retry",
      )}</Button
    >{:else}<HomeSkeleton
      label={homeText(home.lang, "loading")}
      lang={home.lang}
    />{/if}
</section>
