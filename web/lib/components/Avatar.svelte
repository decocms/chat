<script lang="ts" module>
  import { SvelteSet } from "svelte/reactivity";
  /** The bot picture URLs that answered an error (404: none set): their zap tile stays, one request per page. */
  const failed = new SvelteSet<string>();
  /** A bot's picture was set or changed: its URL (versioned or not) may be tried again, in the chat too (the chat's URL
   *  has no `?v=`, so a 404 from before the upload would hide it until a reload). */
  export const forgetPicture = (url: string) =>
    failed.delete(url.split("?")[0]);
</script>

<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import AvatarTile from "../studio/AvatarTile.svelte";
  import type { AvatarSize } from "../studio/avatar";
  import Icon from "../studio/Icon.svelte";
  import { cn } from "../studio/utils";
  import Self from "./Avatar.svelte";
  import { AGENT_TILES } from "./agent";
  import { avatarOf, type AvatarSubject } from "./avatar";
  import { beam, marble } from "./boring";

  /**
   * Every avatar in the app: a person, an agent, a bot, a room or a group. `avatarOf` (avatar.ts) picks what it shows
   * (the subject's own picture, else its kind's fallback); this component only draws it. Badges and presence dots sit
   * next to it in the caller's `relative` box, each one an `Avatar` or a `PresenceDot`.
   */
  let {
    subject,
    size,
    tint = true,
    spin = false,
    surface = "sidebar",
    class: className,
    ...rest
  }: Omit<HTMLAttributes<HTMLElement>, "style" | "class" | "children"> & {
    subject: AvatarSubject;
    /** The tile's size (studio/avatar.ts). A bot's tile keeps the webhook dialog's own scale: xs 20 px, base 40 px,
     *  chat 56 px. A group's faces are the next size down, on the diagonal of a tile of this size. */
    size: AvatarSize;
    /** An agent: color its tile by provider (Claude orange, Codex black…). Off only for a status light that borrows
     *  the shape (the ✻ in Agents). */
    tint?: boolean;
    /** An agent: its glyph turns slowly (it is working). */
    spin?: boolean;
    /** A group: the color behind it, for the ring between its two faces. */
    surface?: "sidebar" | "background";
    class?: string;
  } = $props();
  const look = $derived(avatarOf(subject));
  const uid = $props.id();
  // Typed loosely on the way through: the tile's prop union is too large for TypeScript to re-check after a spread.
  const passthrough = $derived<Record<string, unknown>>(rest);

  const BOT_BOX: Partial<Record<AvatarSize, [string, number]>> = {
    xs: ["size-5 rounded-md", 12],
    base: ["size-10 rounded-lg", 20],
    chat: ["size-14 rounded-xl", 28],
  };
  const GROUP_BOX: Partial<Record<AvatarSize, [string, AvatarSize]>> = {
    xs: ["size-6", "2xs"],
    sm: ["size-8", "xs"],
    base: ["size-10", "sm"],
    chat: ["size-14", "base"],
  };
</script>

{#snippet face(seed: string)}
  {@const f = beam(seed)}
  <svg viewBox="0 0 36 36" fill="none" aria-hidden="true" class="size-full">
    <rect width="36" height="36" fill={f.background} />
    <rect
      width="36"
      height="36"
      transform={f.wrapperTransform}
      fill={f.wrapper}
      rx={f.wrapperRadius}
    />
    <g transform={f.faceTransform}>
      {#if f.smile}
        <path d={f.mouth} stroke={f.face} stroke-linecap="round" />
      {:else}
        <path d={f.mouth} fill={f.face} />
      {/if}
      <rect x={f.leftEye} y="14" width="1.5" height="2" rx="1" fill={f.face} />
      <rect x={f.rightEye} y="14" width="1.5" height="2" rx="1" fill={f.face} />
    </g>
  </svg>
{/snippet}

{#snippet marbled(seed: string)}
  {@const m = marble(seed)}
  <svg
    viewBox="0 0 80 80"
    preserveAspectRatio="xMidYMid slice"
    fill="none"
    aria-hidden="true"
    class="size-full"
  >
    <defs>
      <filter
        id={uid}
        filterUnits="userSpaceOnUse"
        color-interpolation-filters="sRGB"
      >
        <feFlood flood-opacity="0" result="BackgroundImageFix" />
        <feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape" />
        <feGaussianBlur stdDeviation="7" result="effect1_foregroundBlur" />
      </filter>
    </defs>
    <rect width="80" height="80" fill={m.background} />
    <path
      filter={`url(#${uid})`}
      d="M32.414 59.35L50.376 70.5H72.5v-71H33.728L26.5 13.381l19.057 27.08L32.414 59.35z"
      fill={m.first}
      transform={m.firstTransform}
    />
    <path
      filter={`url(#${uid})`}
      class="mix-blend-overlay"
      d="M22.216 24L0 46.75l14.108 38.129L78 86l-3.081-59.276-22.378 4.005 12.972 20.186-23.35 27.395L22.215 24z"
      fill={m.second}
      transform={m.secondTransform}
    />
  </svg>
{/snippet}

{#if look.fallback.kind === "face"}
  {@const seed = look.fallback.seed}
  {#snippet drawn()}{@render face(seed)}{/snippet}
  <AvatarTile
    {...passthrough}
    shape="circle"
    {size}
    url={look.picture}
    fallback={drawn}
    aria-hidden="true"
    class={className}
  />
{:else if look.fallback.kind === "nobody"}
  <AvatarTile
    {...passthrough}
    shape="circle"
    {size}
    url="icon://user"
    muted
    fallback=""
    aria-hidden="true"
    class={className}
  />
{:else if look.fallback.kind === "initials"}
  <AvatarTile
    {...passthrough}
    shape={look.shape}
    data-avatar={subject.kind === "chat" ? "chat" : undefined}
    {size}
    url={look.picture}
    fallback={look.fallback.name}
    aria-hidden="true"
    class={className}
  />
{:else if look.fallback.kind === "agent"}
  {@const { provider, glyph } = look.fallback}
  {#snippet tile()}{#if tint}<span
        data-agent-tile={provider}
        class={cn(
          // leading-none: the inherited line height pushed the glyph below the tile's center (most visible in the tiny badges).
          "grid size-full place-items-center leading-none",
          AGENT_TILES[provider],
        )}
        ><span
          class={spin
            ? "inline-block animate-[spin_3s_linear_infinite] motion-reduce:animate-none"
            : undefined}>{glyph}</span
        ></span
      >{:else}{glyph}{/if}{/snippet}
  <AvatarTile
    {...passthrough}
    aria-hidden="true"
    data-avatar="agent"
    data-agent-kind={tint ? provider : undefined}
    shape="square"
    {size}
    url={look.picture}
    muted
    fallback={tile}
    class={cn("shrink-0 font-normal", className)}
  />
{:else if look.fallback.kind === "marble"}
  {@const seed = look.fallback.seed}
  {#snippet drawn()}{@render marbled(seed)}{/snippet}
  <AvatarTile
    data-room-mark={look.picture ? "icon" : "marble"}
    {...passthrough}
    shape="square"
    {size}
    url={look.picture}
    fallback={drawn}
    aria-hidden="true"
    class={className}
  />
{:else if look.fallback.kind === "zap"}
  {@const [box, icon] = BOT_BOX[size] ?? BOT_BOX.base!}
  {@const picture = look.picture}
  <span
    data-hook-face
    aria-hidden="true"
    class={cn(
      "flex shrink-0 items-center justify-center overflow-hidden bg-primary text-primary-foreground",
      box,
      className,
    )}
    {...rest}
    >{#if picture && !failed.has(picture.split("?")[0])}<img
        src={picture}
        alt=""
        data-webhook-picture
        class="size-full object-cover"
        onerror={() => failed.add(picture.split("?")[0])}
      />{:else}<Icon icon="zap" size={icon} />{/if}</span
  >
{:else if look.fallback.kind === "group"}
  {@const [box, faceSize] = GROUP_BOX[size] ?? GROUP_BOX.sm!}
  {@const [first, second] = look.fallback.people}
  <span
    {...rest}
    role="img"
    aria-label={look.fallback.label}
    data-group-avatar
    class={cn("relative flex shrink-0", box, className)}
    >{#if first}<span class="absolute top-0 left-0 flex"
        ><Self
          size={faceSize}
          subject={{
            kind: "person",
            email: first.email,
            version: first.version,
          }}
        /></span
      >{/if}{#if second}<span
        class={[
          "absolute right-0 bottom-0 flex rounded-full ring-2",
          surface === "sidebar" ? "ring-sidebar" : "ring-background",
        ]}
        ><Self
          size={faceSize}
          subject={{
            kind: "person",
            email: second.email,
            version: second.version,
          }}
        /></span
      >{/if}</span
  >
{/if}
