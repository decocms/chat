<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Card from "../../lib/studio/Card.svelte";
  import CardDescription from "../../lib/studio/CardDescription.svelte";
  import CardHeader from "../../lib/studio/CardHeader.svelte";
  import CardTitle from "../../lib/studio/CardTitle.svelte";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogDescription from "../../lib/studio/DialogDescription.svelte";
  import DialogFooter from "../../lib/studio/DialogFooter.svelte";
  import DialogHeader from "../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import DialogTrigger from "../../lib/studio/DialogTrigger.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import Sheet from "../../lib/studio/Sheet.svelte";
  import SheetContent from "../../lib/studio/SheetContent.svelte";
  import SheetDescription from "../../lib/studio/SheetDescription.svelte";
  import SheetHeader from "../../lib/studio/SheetHeader.svelte";
  import SheetTitle from "../../lib/studio/SheetTitle.svelte";
  import SheetTrigger from "../../lib/studio/SheetTrigger.svelte";
  import Tabs from "../../lib/studio/Tabs.svelte";
  import TabsContent from "../../lib/studio/TabsContent.svelte";
  import TabsList from "../../lib/studio/TabsList.svelte";
  import TabsTrigger from "../../lib/studio/TabsTrigger.svelte";
  import Field from "../../lib/components/Field.svelte";

  /** A dialog, a sheet and tabs. */
  let {
    name = $bindable(),
    onstatus,
  }: { name: string; onstatus: (status: string) => void } = $props();
  let selected = $state.raw("general");
  const settings = [
    { value: "general", label: "General" },
    { value: "members", label: "Members" },
    { value: "disabled", label: "Unavailable", disabled: true },
  ];
  const overlay = "font-sans text-sm text-foreground";
  const save = () => onstatus("Dialog action completed");
</script>

<Card>
  <CardHeader>
    <CardTitle>Overlays</CardTitle>
    <CardDescription
      >Focus trap, Escape dismissal and focus restoration are provided by Bits
      UI.</CardDescription
    >
  </CardHeader>
  <div class="flex flex-wrap gap-2">
    <Dialog>
      <DialogTrigger>
        {#snippet child({ props })}<Button {...props} variant="outline"
            >Open dialog</Button
          >{/snippet}
      </DialogTrigger>
      <DialogContent
        class={overlay}
        closeLabel="Close dialog"
        preventScroll={false}
        preventBodyPointerEvents={false}
        preventOverflowTextSelection={false}
      >
        <DialogHeader>
          <DialogTitle class="font-sans">Edit room</DialogTitle>
          <DialogDescription
            >Changes apply to the current room.</DialogDescription
          >
        </DialogHeader>
        <Field id="dialog-name" label="Name"
          >{#snippet children(props)}<Input
              {...props}
              bind:value={name}
            />{/snippet}</Field
        >
        <DialogFooter>
          <Button onclick={save}>Save name</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <Sheet>
      <SheetTrigger>
        {#snippet child({ props })}<Button {...props} variant="outline"
            >Open sheet</Button
          >{/snippet}
      </SheetTrigger>
      <SheetContent
        class={overlay}
        preventScroll={false}
        preventBodyPointerEvents={false}
        preventOverflowTextSelection={false}
      >
        <SheetHeader>
          <SheetTitle class="font-sans">Room details</SheetTitle>
          <SheetDescription
            >A responsive sheet shares the dialog behavior.</SheetDescription
          >
        </SheetHeader>
        <div class="grid gap-4 px-4">
          <p class="m-0 text-muted-foreground">
            The same dialog primitives support mobile and desktop layouts.
          </p>
          <Input aria-label="Sheet note" placeholder="Add a note" />
        </div>
      </SheetContent>
    </Sheet>
  </div>
  <Tabs bind:value={selected}>
    <TabsList aria-label="Room settings">
      {#each settings as item (item.value)}<TabsTrigger
          value={item.value}
          disabled={item.disabled}>{item.label}</TabsTrigger
        >{/each}
    </TabsList>
    {#each settings as item (item.value)}<TabsContent value={item.value}
        ><p class="m-0 rounded-control border border-border p-3">
          {item.value === "general" ? "General settings" : "Room members"}
        </p></TabsContent
      >{/each}
  </Tabs>
</Card>
