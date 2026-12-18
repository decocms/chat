<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import Badge from "../../lib/studio/Badge.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import type { OrgsText } from "./copy";
  import { roleKey, studioOrgUrl, type Org } from "./model";
  /**
   * "Suas organizações" (the account's menu and Settings > Conta): each org you are in, your role, its members and
   * two ways out: its main room, and Studio, where members, roles and the domain are managed (the chat does not
   * rebuild that; Viktor, 1:29:26: "o mesmo org que funciona entre os produtos").
   */
  let {
    orgs,
    studioOrigin,
    text,
    onmain,
  }: {
    orgs: readonly Org[];
    studioOrigin: string;
    text: OrgsText;
    onmain?: (org: Org) => void;
  } = $props();
</script>

<ul
  class="m-0 list-none divide-y divide-border overflow-hidden rounded-xl border border-border bg-card p-0"
  data-your-orgs
>
  {#each orgs as org (org.id)}<li
      class="flex min-h-14 items-center gap-3 px-3 py-2"
      data-your-org={org.id}
    >
      <Avatar
        subject={{ kind: "room", title: org.name, picture: org.logo }}
        size="base"
        aria-hidden="true"
        class="size-8"
      />
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="flex min-w-0 items-center gap-1.5"
          ><span class="truncate text-sm font-medium"
            >{org.personal ? text("personal") : org.name}</span
          ><Badge variant="muted" size="sm">{text(roleKey(org.role))}</Badge
          ></span
        >
        <span class="truncate text-xs text-muted-foreground"
          >{org.personal
            ? text("personalHint")
            : text("membersCount", { n: org.members })}</span
        >
      </span>
      {#if org.mainRoomId && onmain}<IconButton
          label={text("openMain")}
          class="shrink-0 text-muted-foreground"
          onclick={() => onmain(org)}><Icon icon="home-02" /></IconButton
        >{/if}
      {#if !org.personal}<IconButton
          label={text("manageInStudio")}
          href={studioOrgUrl(studioOrigin, org)}
          target="_blank"
          rel="noopener"
          class="shrink-0 text-muted-foreground"
          ><Icon icon="link-external-01" /></IconButton
        >{/if}
    </li>{/each}
</ul>
