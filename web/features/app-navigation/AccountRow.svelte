<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import type { MeResult } from "../../../shared/schemas";
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  import { settingsHref } from "../account/settings";
  import Count from "../../lib/components/Count.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  /**
   * You: a row in the user center (a room's sidebar, the home's), or just your face
   * (`row={false}`, a phone's top bar, with your name as a tooltip). It opens
   * your settings page; the shell follows `data-nav` links in place. `badge`:
   * the phone's Chats bar puts the count of its user center rows on your face. `rail`: the foot of the computer's
   * rail, with the online dot and "Nome · Online" beside it. `rail` with a row: the foot of the rail with names
   * (railNames.ts), the row with a › at its end, as it opens Settings.
   */
  let {
    me,
    row = true,
    current = false,
    badge,
    rail = false,
  }: {
    me: MeResult;
    row?: boolean;
    current?: boolean;
    /** Only with `row={false}`: the number, and the words that say it. */
    badge?: { count: number; label: string };
    /** The rail's foot (a computer): with `row={false}` the face with the online dot; with a row, a › at its end. */
    rail?: boolean;
  } = $props();
  const label = $derived(me.name || me.email);
  const name = $derived(
    badge?.count && !row ? `${label} · ${badge.label}` : label,
  );
  const tip = $derived(rail ? `${label} · Online` : label);
</script>

{#snippet link(props: Record<string, unknown>)}
  <a
    {...props}
    href={settingsHref()}
    data-nav
    data-account-row
    aria-label={name}
    aria-current={current ? "page" : undefined}
    class={row
      ? "flex h-11 w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 text-left font-sans text-sm text-sidebar-foreground no-underline transition-colors hover:bg-sidebar-accent aria-[current=page]:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring"
      : "relative flex size-10 shrink-0 items-center justify-center rounded-full transition-colors duration-150 hover:bg-sidebar-accent aria-[current=page]:bg-sidebar-accent motion-reduce:transition-none outline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring"}
  >
    {#if row}<span class="relative flex shrink-0"
        ><Avatar
          subject={{ kind: "person", email: me.email, version: me.avatar }}
          size="xs"
          class="size-7"
        /><span
          data-status-dot="online"
          class="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full bg-brand ring-2 ring-sidebar"
        ></span></span
      ><span class="flex min-w-0 flex-col"
        ><span class="truncate font-medium">{label}</span><span
          class="truncate text-xs text-muted-foreground">Online</span
        ></span
      >{#if rail}<Icon
          icon="chevron-right"
          class="ml-auto size-4 shrink-0 text-muted-foreground"
        />{/if}{:else}
      <!-- 32px in a 40px target: 16px read as a dot beside the bar's 20px glyphs (Gimenes #3716). -->
      <Avatar
        subject={{ kind: "person", email: me.email, version: me.avatar }}
        size="sm"
      />{#if rail}<span
          data-status-dot="online"
          class="absolute right-0.5 bottom-0.5 size-2.5 rounded-full bg-brand ring-2 ring-sidebar max-md:hidden"
        ></span>{/if}{#if badge?.count}<Count
          value={badge.count}
          label={badge.label}
          class="pointer-events-none absolute -top-0.5 -right-1 ring-2 ring-background"
        />{/if}{/if}
  </a>
{/snippet}

{#if row}{@render link({})}{:else}<Tooltip>
    <TooltipTrigger>
      {#snippet child({ props })}{@render link(props)}{/snippet}
    </TooltipTrigger>
    <TooltipContent side={rail ? "right" : "bottom"} sideOffset={8}
      >{tip}</TooltipContent
    >
  </Tooltip>{/if}
