<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import {
    CARD_FILE_MAX,
    cardFileName,
    getPtr,
    liveElement,
    setPtr,
    valueText,
    cardTruthy,
    type Card,
    type CardScope,
  } from "../../../shared/card";
  import type { Room, Message } from "../../../shared/room";
  import type { ChatActions, ChatBridge } from "../../app/chatTypes";
  import Button from "../../lib/studio/Button.svelte";
  import Badge from "../../lib/studio/Badge.svelte";
  import { buttonVariants } from "../../lib/studio/button";
  import { cn } from "../../lib/studio/utils";
  import { fieldDeltaTone } from "./chartProjection";
  import CardBox from "../../lib/studio/Card.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import CardChart from "./CardChart.svelte";
  import CardSeriesChart from "./CardSeriesChart.svelte";
  import CardSparkline from "./CardSparkline.svelte";
  import CardStat from "./CardStat.svelte";
  import { createFileReadApi } from "../file-viewer/api";
  import CardTable from "./CardTable.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import Label from "../../lib/studio/Label.svelte";
  import Select from "../../lib/studio/Select.svelte";
  import SelectContent from "../../lib/studio/SelectContent.svelte";
  import SelectItem from "../../lib/studio/SelectItem.svelte";
  import SelectTrigger from "../../lib/studio/SelectTrigger.svelte";
  import SelectValue from "../../lib/studio/SelectValue.svelte";
  import Switch from "../../lib/studio/Switch.svelte";
  import { answerOf, canAnswer, inlineCardNodes } from "./model";
  import { createInteractiveSession, idleState } from "./session";
  let {
    card,
    message,
    room,
    actions,
    vb,
    readOnly = false,
  }: {
    card: Card;
    room: Room;
    vb: Pick<ChatBridge, "t">;
  } & (
    | { readOnly?: false; message: Message; actions: ChatActions }
    | {
        readOnly: true;
        message?: never;
        actions: Pick<ChatActions, "navigate" | "navigateRich" | "openApp">;
      }
  ) = $props();
  let active = true,
    status = $state(idleState()),
    expanded = $state<string | null>(null),
    // The card's own state (inputs, setState buttons): per viewer, in memory, never posted.
    local = $state.raw<unknown>(untrack(() => inlineState(card)));
  const inline = $derived(inlineCardNodes(card));
  let previousCard = untrack(() => card);
  $effect(() => {
    const current = card;
    if (current !== previousCard)
      untrack(() => {
        previousCard = current;
        expanded = null;
        local = inlineState(current);
        loadedFile = undefined;
        fileStatus = null;
      });
  });
  // state.$file (docs/card-charts.md): the newest room file of that name, merged over the inline state.
  function inlineState(c: Card): unknown {
    const { $file: _, ...rest } = c.state ?? {};
    return rest;
  }
  const fileName = $derived(
    cardFileName(card.state?.$file) ? card.state.$file : undefined,
  );
  let loadedFile: string | undefined;
  let fileStatus = $state<
    | { phase: "loading" }
    | { phase: "error"; error: string }
    | { phase: "ready"; at?: string }
    | null
  >(null);
  const files = createFileReadApi();
  $effect(() => {
    const name = fileName,
      list = room.files ?? [];
    if (!name) return;
    // ponytail: until the server keeps "data/" in names, it stores data/x.json as data_x.json.
    const flat = name.replace("/", "_");
    const file = list
      .filter((f) => f.name === name || f.name === flat)
      .sort((a, b) => b.ts - a.ts)[0];
    untrack(() => {
      if (!file) {
        if (!loadedFile)
          fileStatus = { phase: "error", error: vb.t("não está na sala") };
        return;
      }
      if (file.id === loadedFile) return;
      loadedFile = file.id;
      void loadFile(file.id, file.size);
    });
  });
  async function loadFile(id: string, size: number) {
    const fail = (error: string) => {
      if (loadedFile === id) fileStatus = { phase: "error", error };
    };
    if (size > CARD_FILE_MAX) return fail(vb.t("maior que 256 KB"));
    fileStatus = { phase: "loading" };
    try {
      const { text, truncated } = await files.text(
        { roomId: room.id, id },
        new AbortController().signal,
      );
      if (truncated || text.length > CARD_FILE_MAX)
        return fail(vb.t("maior que 256 KB"));
      const data: unknown = JSON.parse(text);
      if (!data || typeof data !== "object" || Array.isArray(data))
        return fail(vb.t("não é um objeto JSON"));
      if (!active || loadedFile !== id) return;
      local = { ...(inlineState(card) as object), ...data };
      const at = (data as { updated_at?: unknown }).updated_at;
      fileStatus = {
        phase: "ready",
        at: typeof at === "string" ? at : undefined,
      };
    } catch (e) {
      fail(
        e instanceof SyntaxError ? vb.t("JSON inválido") : vb.t("erro ao ler"),
      );
    }
  }
  const fileLine = $derived.by(() => {
    if (!fileName || !fileStatus) return "";
    if (fileStatus.phase === "loading")
      return vb.t("Carregando {file}…", { file: fileName });
    if (fileStatus.phase === "error")
      return vb.t("Não consegui ler {file}: {error}", {
        file: fileName,
        error: fileStatus.error,
      });
    const t = fileStatus.at ? Date.parse(fileStatus.at) : NaN;
    if (Number.isNaN(t)) return fileName;
    const s = Math.max(0, (Date.now() - t) / 1000);
    const ago =
      s < 60
        ? vb.t("agora")
        : s < 3600
          ? vb.t("há {n} min", { n: Math.floor(s / 60) })
          : s < 86400
            ? vb.t("há {n} h", { n: Math.floor(s / 3600) })
            : vb.t("há {n} dias", { n: Math.floor(s / 86400) });
    return vb.t("Atualizado {ago} · {file}", { ago, file: fileName });
  });
  const session = untrack(() =>
    !readOnly && message
      ? createInteractiveSession(room.id, message.id, (next) => (status = next))
      : null,
  );
  $effect(() => {
    const snapshot = room;
    untrack(() => session?.sync(snapshot));
  });
  onDestroy(() => {
    active = false;
    session?.dispose();
  });
  const root = $derived(card.elements[card.root]);
  const title = $derived(
    root.type === "Card" ? root.props.title || vb.t("Tabela") : vb.t("Tabela"),
  );
  const answer = $derived(
    !readOnly && message ? answerOf(room, message) : undefined,
  );
  const actionable = $derived(
    !readOnly && !!message && canAnswer(room, message),
  );
  const busy = $derived(
    status.phase === "pending" || status.phase === "unconfirmed",
  );
  function reply(value: string, event: MouseEvent) {
    const request = "request" in actions ? actions.request : undefined;
    if (
      active &&
      !readOnly &&
      session &&
      request &&
      event.currentTarget instanceof HTMLElement &&
      event.currentTarget.isConnected &&
      actionable
    )
      void session.reply(value, request);
  }
  const scope = (item?: [string, unknown]): CardScope => ({
    state: local,
    item,
  });
  const write = (bind: string, value: unknown) =>
    (local = setPtr(local, bind, value));
  function run(action: Record<string, unknown>) {
    const changes = action.setState;
    if (changes && typeof changes === "object")
      for (const [bind, value] of Object.entries(changes)) write(bind, value);
  }
  function navigate(url: string, event: MouseEvent) {
    if (
      !active ||
      !(event.currentTarget instanceof HTMLElement) ||
      !event.currentTarget.isConnected
    )
      return;
    const m = /^#m(\d+)$/.exec(url);
    if (m) {
      const id = Number(m[1]);
      if (Number.isSafeInteger(id)) actions.navigate(id);
    } else if (url.startsWith("#app:")) {
      const [connection, tool] = url.slice(5).split("/");
      actions.openApp?.({ connection, tool });
    } else if (url.startsWith("#e"))
      actions.navigateRich?.({ kind: "thread", id: url.slice(2) });
    else if (url.startsWith("#doc"))
      actions.navigateRich?.({ kind: "document", id: url.split(":")[1] });
  }
</script>

{#snippet draw(id: string, item?: [string, unknown])}
  {@const element = liveElement(card, id, scope(item), room.id)}
  {#if !element}{:else if element.type === "Card"}{@const body =
      element.children.filter(
        (child) => card.elements[child]?.type !== "Actions",
      )}{@const footer = element.children.filter(
      (child) => card.elements[child]?.type === "Actions",
    )}<CardBox
      size="flush"
      class="max-w-[36rem] gap-0 overflow-hidden font-sans text-sm break-words [&_h2]:whitespace-pre-wrap [&_p]:whitespace-pre-wrap"
    >
      {#snippet child({ props })}<section {...props}>
          <!-- Title, the content, then the actions as real buttons in a footer of their own. -->
          {#if element.props.title || element.props.subtitle}<header
              class="flex flex-col gap-0.5 px-4 pt-3.5 pb-1"
            >
              {#if element.props.title}<h2
                  class="m-0 font-sans text-[0.9375rem] leading-6 font-semibold tracking-normal"
                >
                  {element.props.title}
                </h2>{/if}
              {#if element.props.subtitle}<p
                  class="m-0 text-xs leading-4 text-muted-foreground"
                >
                  {element.props.subtitle}
                </p>{/if}
            </header>{/if}
          {#if body.length}<div
              class={[
                "flex flex-col gap-3 px-4 pb-4",
                element.props.title || element.props.subtitle ? "pt-2" : "pt-4",
              ]}
            >
              {#each body as id}{@render draw(id, item)}{/each}
            </div>{/if}
          {#each footer as id}<div
              data-card-actions
              class="border-t border-border bg-muted/40 px-4 py-2.5"
            >
              {@render draw(id, item)}
            </div>{/each}
        </section>{/snippet}
    </CardBox>
  {:else if element.type === "Section"}<section class="space-y-2">
      {#if element.props.title}<h5
          class="m-0 whitespace-pre-wrap font-sans text-sm font-semibold tracking-normal [font-variation-settings:normal]"
        >
          {element.props.title}
        </h5>{/if}{#each element.children as id}{@render draw(id, item)}{/each}
    </section>
  {:else if element.type === "Text"}<p
      class={[
        "m-0 whitespace-pre-wrap break-words font-sans leading-6",
        element.props.style === "bold"
          ? "font-semibold"
          : element.props.style === "muted"
            ? "text-muted-foreground"
            : element.props.style === "code"
              ? "rounded-control bg-muted p-2 font-mono text-xs"
              : "",
      ]}
    >
      {element.props.content}
    </p>
  {:else if element.type === "Fields"}<dl
      class={element.children.some((c) => card.elements[c]?.type === "Stat")
        ? "m-0 grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-2"
        : [
            "m-0 grid grid-cols-1 gap-x-6 gap-y-3",
            element.children.length > 1 && "md:grid-cols-2",
          ]}
    >
      {#each element.children as id}{@render draw(id, item)}{/each}
    </dl>
  {:else if element.type === "Field"}<div class="flex min-w-0 flex-col gap-0.5">
      <dt
        class="whitespace-pre-wrap text-xs leading-4 font-medium text-muted-foreground"
      >
        {element.props.label}
      </dt>
      <dd class="m-0 whitespace-pre-wrap break-words leading-5">
        {element.props.value}
        {#if element.props.delta}<Badge
            variant={fieldDeltaTone(element.props.delta, element.props.good)}
            >{element.props.delta}</Badge
          >{/if}
      </dd>
      {#if element.props.trend}<small
          class="block whitespace-pre-wrap text-xs text-muted-foreground"
          >{element.props.trend}</small
        >{/if}
    </div>
  {:else if element.type === "Table"}<CardTable
      headers={element.props.headers}
      rows={element.props.rows}
      {title}
      {vb}
      inline={inline.has(id)}
      open={expanded === id}
      onOpenChange={(open) => (expanded = open ? id : null)}
    />
  {:else if element.type === "Chart"}<CardChart
      chart={element.props}
      {vb}
      inline={inline.has(id)}
      open={expanded === id}
      onOpenChange={(open) => (expanded = open ? id : null)}
    />
  {:else if element.type === "LineChart" || element.type === "AreaChart" || element.type === "BarChart"}<CardSeriesChart
      chart={element.props}
      kind={element.type === "LineChart"
        ? "line"
        : element.type === "AreaChart"
          ? "area"
          : "bar"}
      {vb}
    />
  {:else if element.type === "Stat"}<CardStat stat={element.props} />
  {:else if element.type === "Sparkline"}<CardSparkline
      values={element.props.values}
      height={element.props.height}
    />
  {:else if element.type === "Divider"}<hr class="my-3 border-border" />
  {:else if element.type === "Image"}<img
      src={element.props.url}
      alt={element.props.alt || ""}
      loading="lazy"
      class="block max-w-full rounded-control object-contain"
    />
  {:else if element.type === "Actions"}<div class="flex flex-wrap gap-2">
      {#each element.children as id}{@render draw(id, item)}{/each}
    </div>
  {:else if element.type === "Button" && element.props.action && !("reply" in element.props.action)}{@const action =
      element.props.action}<Button
      data-card-action={id}
      class="h-auto min-h-8 max-w-full py-1.5 whitespace-pre-wrap text-left wrap-anywhere"
      size="sm"
      variant={element.props.style === "danger"
        ? "destructive"
        : element.props.style === "primary"
          ? "default"
          : "outline"}
      disabled={"callTool" in action}
      title={"callTool" in action
        ? vb.t("Ferramentas ainda não rodam no app web")
        : undefined}
      onclick={() => run(action)}>{element.props.label}</Button
    >
  {:else if element.type === "Button"}{@const value =
      (element.props.action && valueText(element.props.action.reply)) ||
      element.props.value ||
      element.props.label}{#if actionable}<Button
        data-card-answer={value}
        class="h-auto min-h-8 max-w-full py-1.5 whitespace-pre-wrap text-left wrap-anywhere"
        size="sm"
        variant={element.props.style === "danger"
          ? "destructive"
          : element.props.style === "primary"
            ? "default"
            : "outline"}
        disabled={busy}
        onclick={(event) => reply(value, event)}>{element.props.label}</Button
      >{:else}<span
        data-card-picked={answer?.text === value ? value : undefined}
        class={answer?.text === value
          ? "inline-flex max-w-full items-center gap-1 whitespace-pre-wrap rounded-button wrap-anywhere border border-primary bg-primary/10 px-3 py-1.5 text-sm"
          : "inline-flex max-w-full items-center whitespace-pre-wrap rounded-button wrap-anywhere border border-border px-3 py-1.5 text-sm text-muted-foreground"}
        >{#if answer?.text === value}<Icon
            icon="check"
            size={16}
          />{/if}{element.props.label}</span
      >{/if}
  {:else if element.type === "LinkButton"}{#if element.props.url.startsWith("#")}<Button
        class="h-auto min-h-8 max-w-full gap-1.5 py-1.5 whitespace-normal text-left wrap-anywhere"
        size="sm"
        variant={element.props.style === "primary" ? "default" : "outline"}
        onclick={(event) => navigate(element.props.url, event)}
        >{element.props.label}<Icon icon="arrow-right" size={14} /></Button
      >{:else}<a
        href={element.props.url}
        target="_blank"
        rel="noopener noreferrer"
        class={cn(
          buttonVariants({
            variant: element.props.style === "primary" ? "default" : "outline",
            size: "sm",
          }),
          "h-auto min-h-8 max-w-full gap-1.5 py-1.5 whitespace-normal text-left wrap-anywhere no-underline",
        )}>{element.props.label}<Icon icon="link-external-01" size={14} /></a
      >{/if}
  {:else if element.type === "Select"}{@const props =
      element.props}{@const current = getPtr(local, props.bind)}
    <div class="flex flex-col gap-1.5">
      {#if props.label}<Label for="{id}-select">{props.label}</Label>{/if}
      <Select
        items={props.options.map((o, i) => ({
          value: String(i),
          label: o.label,
        }))}
        bind:value={
          () => String(props.options.findIndex((o) => o.value === current)),
          (index) => write(props.bind, props.options[Number(index)]?.value)
        }
      >
        <SelectTrigger id="{id}-select" size="sm" class="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent class="font-sans">
          {#each props.options as o, i}<SelectItem
              value={String(i)}
              label={o.label}>{o.label}</SelectItem
            >{/each}
        </SelectContent>
      </Select>
    </div>
  {:else if element.type === "TextInput"}{@const props = element.props}
    <div class="flex flex-col gap-1.5">
      {#if props.label}<Label for="{id}-input">{props.label}</Label>{/if}
      <Input
        id="{id}-input"
        type="text"
        size="sm"
        placeholder={props.placeholder}
        bind:value={
          () => valueText(getPtr(local, props.bind)),
          (value) => write(props.bind, value)
        }
      />
    </div>
  {:else if element.type === "Toggle"}{@const props = element.props}
    <div class="flex items-center gap-2">
      <Switch
        id="{id}-toggle"
        bind:checked={
          () => cardTruthy(getPtr(local, props.bind)),
          (on) => write(props.bind, on)
        }
      />
      {#if props.label}<Label for="{id}-toggle">{props.label}</Label>{/if}
    </div>
  {:else if element.type === "List"}{@const as =
      element.props
        .as}{#each element.props.items as entry}{#each element.children as child}{@render draw(
          child,
          [as, entry],
        )}{/each}{/each}
  {/if}
{/snippet}
<div
  data-card
  data-card-readonly={readOnly || undefined}
  class={[
    "space-y-2 font-sans text-sm text-foreground",
    // In the chat a card gets a little room from the line above it (in a doc it sits as it is).
    !readOnly && "pt-1.5",
  ]}
>
  {@render draw(card.root)}
  {#if fileLine}<p
      data-card-file={fileStatus?.phase}
      class="m-0 truncate text-[11px] text-muted-foreground"
    >
      {fileLine}
    </p>{/if}
  {#if status.phase !== "idle"}<p
      role={status.phase === "error" ? "alert" : "status"}
      class="m-0 text-xs text-muted-foreground"
    >
      {status.phase === "pending"
        ? vb.t("Enviando…")
        : status.phase === "unconfirmed"
          ? vb.t(
              "Ainda sem confirmação. Confira a sala antes de enviar novamente.",
            )
          : status.error}
    </p>{/if}
</div>
