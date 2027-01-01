<script lang="ts">
  import Heading from "../../lib/ui/Heading.svelte";
  import Badge from "../../lib/studio/Badge.svelte";
  import Card from "../../lib/studio/Card.svelte";
  import CardHeader from "../../lib/studio/CardHeader.svelte";
  import CardTitle from "../../lib/studio/CardTitle.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import GalleryActions from "./GalleryActions.svelte";
  import GalleryFields from "./GalleryFields.svelte";
  import GalleryIdentity from "./GalleryIdentity.svelte";
  import GalleryOverlays from "./GalleryOverlays.svelte";
  import GallerySelection from "./GallerySelection.svelte";
  import GalleryStates from "./GalleryStates.svelte";

  let theme = $state<"light" | "dark">("light");
  let name = $state.raw("");
  let status = $state("");
  const say = (next: string) => {
    status = next;
  };
  const flip = () => {
    theme = theme === "light" ? "dark" : "light";
  };
  $effect(() => {
    document.documentElement.dataset.theme = theme;
  });
</script>

<main
  class="m-0 box-border min-h-dvh bg-background px-4 py-8 font-sans text-sm font-normal leading-5 text-foreground md:px-8"
  data-gallery
>
  <div class="mx-auto max-w-6xl space-y-6">
    <header class="flex flex-wrap items-start justify-between gap-4">
      <div class="space-y-2">
        <a
          href="/"
          class="text-sm text-foreground underline decoration-current/35 underline-offset-4 hover:decoration-current"
          >deco.chat</a
        >
        <h1
          class="m-0 font-sans text-2xl font-semibold leading-8 tracking-tight"
        >
          Component gallery
        </h1>
        <p class="m-0 text-muted-foreground">
          Shared primitives, Studio tokens, and one Tailwind entry.
        </p>
      </div>
      <div class="flex items-center gap-2">
        <IconButton
          label={theme === "light" ? "Use dark theme" : "Use light theme"}
          variant="outline"
          onclick={flip}
          ><Icon icon={theme === "light" ? "moon-01" : "sun"} /></IconButton
        ><Badge>{theme}</Badge>
      </div>
    </header>
    <div class="grid grid-cols-1 gap-5 md:grid-cols-2">
      <GalleryActions onstatus={say} />
      <GalleryFields bind:name />
      <GallerySelection />
      <GalleryOverlays bind:name onstatus={say} />
      <GalleryIdentity />
      <GalleryStates onstatus={say} />
      <Card class="md:col-span-2">
        <CardHeader><CardTitle>Typography</CardTitle></CardHeader>
        <Heading level={3} class="text-xl leading-7 tracking-tight">
          Inter variable — headings and UI
        </Heading>
        <p class="m-0 text-sm leading-5">
          Body 400 · medium 500 · semibold 500 · bold 600. English and
          Portuguese: Olá, colaboração, ações.
        </p>
        <p class="m-0 text-muted-foreground">
          Muted text uses the Studio semantic role.
        </p>
        <pre
          class="m-0 overflow-auto rounded-control border border-border bg-muted p-3 font-mono text-sm leading-6"><code
            >const room = "fully typed";</code
          ></pre>
      </Card>
    </div>
    <p role="status" class="min-h-5 text-sm text-muted-foreground">
      {status}
    </p>
  </div>
</main>
