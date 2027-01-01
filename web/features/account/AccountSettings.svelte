<script lang="ts">
  import { untrack } from "svelte";
  import type { ComponentProps } from "svelte";
  import AccountPanel from "./AccountPanel.svelte";
  import AccountAgentSettings from "./AccountAgentSettings.svelte";
  import DeviceRows from "./page/DeviceRows.svelte";
  import { cloudRooms } from "./page/cloudRooms";
  import type { AccountBinding } from "./session";
  import CloudSettings from "../sandboxes/CloudSettings.svelte";
  import type { AgentsService } from "../agents/service";
  import type { AgentFormatting } from "../agents/types";
  let {
    pwa,
    agents,
    origin,
    vb,
    room,
    theme,
    onTheme,
    onLanguage,
    ...panel
  }: Omit<
    ComponentProps<typeof AccountPanel>,
    "agentSettings" | "cloud" | "thisDevice"
  > &
    Pick<
      ComponentProps<typeof DeviceRows>,
      "pwa" | "theme" | "onTheme" | "onLanguage"
    > & {
      agents: AgentsService;
      origin: string;
      vb: AgentFormatting;
      /** Cloud agents start on this room (`/settings?room=`), else the one you opened last. */
      room: string | null;
    } = $props();
  const view = untrack(() => panel.owner.state);
  const rooms = $derived(cloudRooms(view.current.me));
</script>

<AccountPanel {...panel}>
  {#snippet agentSettings(account: string)}<AccountAgentSettings
      {account}
      {agents}
      {origin}
      lang={panel.lang}
      {vb}
    />{/snippet}
  {#snippet cloud(account: string)}<CloudSettings
      {agents}
      {account}
      {rooms}
      {room}
      lang={panel.lang}
    />{/snippet}
  {#snippet thisDevice(binding: AccountBinding)}<DeviceRows
      {pwa}
      device={panel.device}
      account={binding.account}
      owns={() => panel.owner.owns(binding)}
      lang={panel.lang}
      {theme}
      {onTheme}
      {onLanguage}
    />{/snippet}
</AccountPanel>
