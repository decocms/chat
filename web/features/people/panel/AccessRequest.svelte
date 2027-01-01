<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { cn } from "../../../lib/studio/cn";
  import type { PeopleRoom, PersonToRemove } from "../model";
  import PersonFace from "../PersonFace.svelte";
  import { memberRow } from "./look";
  import { askedText, refusePersonText } from "./words";

  /** One person who asks to enter: "liberar", or refuse them. */
  let {
    access,
    busy,
    vb,
    onapprove,
    onrefuse,
  }: {
    access: NonNullable<PeopleRoom["requests"]>[number];
    busy: boolean;
    vb: Pick<ChatBridge, "t" | "ago" | "avatarVersion">;
    onapprove: (email: string) => void;
    onrefuse: (person: PersonToRemove, button: HTMLElement) => void;
  } = $props();
  const asked = $derived(askedText(vb.ago(access.ts), vb.t));
  const approve = () => onapprove(access.email);
  const refuse = (event: MouseEvent & { currentTarget: HTMLElement }) =>
    onrefuse({ email: access.email, action: "deny" }, event.currentTarget);
</script>

<div
  class={cn(memberRow, "h-auto min-h-9 py-1")}
  data-access-request={access.email}
  title={`${access.email} · ${asked}`}
>
  <PersonFace email={access.email} version={vb.avatarVersion} class="size-5" />
  <span class="min-w-0 flex-1">
    <span class="block truncate">{access.name || access.email}</span>
    <span class="block truncate text-xs text-muted-foreground"
      >{access.email} · {asked}</span
    >
  </span>
  <Button
    size="xs"
    variant="secondary"
    data-ask={access.email}
    data-ok="1"
    disabled={busy}
    onclick={approve}>{vb.t("liberar")}</Button
  >
  <IconButton
    size="icon-xs"
    data-ask={access.email}
    data-ok=""
    label={refusePersonText(access.email, vb.t)}
    disabled={busy}
    onclick={refuse}><Icon icon="x" /></IconButton
  >
</div>
