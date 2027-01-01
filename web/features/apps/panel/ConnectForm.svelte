<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Input from "../../../lib/studio/Input.svelte";
  import Label from "../../../lib/studio/Label.svelte";
  import RadioGroup from "../../../lib/studio/RadioGroup.svelte";
  import RadioGroupItem from "../../../lib/studio/RadioGroupItem.svelte";
  import type { AppsProps } from "../types";
  import type { AppsPanelView } from "./appsPanel.svelte";
  /** Connects an MCP server to the room. The session keeps what is typed. */
  let { panel, t }: { panel: AppsPanelView; t: AppsProps["t"] } = $props();
  const id = $props.id();
  const scopes = () => [
    { value: "me", label: t("Só minha: só eu e meus agents") },
    {
      value: "room",
      label: t("Da sala: todo mundo vê; cada um entra com a própria conta"),
    },
  ];
  const connect = (event: Event) => {
    event.preventDefault();
    panel.press(() => {
      if (!panel.busy) panel.owner.connect();
    })(event);
  };
  const type = (event: Event & { currentTarget: HTMLInputElement }) => {
    const { value } = event.currentTarget;
    panel.press(() => panel.owner.draft(value, panel.scope))(event);
  };
  const choose = (value: string) => {
    if (panel.current() && (value === "me" || value === "room"))
      panel.owner.draft(panel.url, value);
  };
  const cancel = (event: Event) =>
    panel.press(() => panel.owner.form(false))(event);
</script>

<form
  class="space-y-3 rounded-control border border-border p-3"
  onsubmit={connect}
>
  <Label for={id + "-url"}>{t("URL do servidor MCP")}</Label><Input
    id={id + "-url"}
    value={panel.url}
    required
    placeholder="https://…/mcp"
    autocomplete="off"
    spellcheck={false}
    disabled={panel.busy}
    oninput={type}
  />
  <p class="text-xs text-muted-foreground">
    {t(
      "Sem token aqui: se o servidor pedir login, cada pessoa entra com a própria conta dela, e o deco.chat só diz quem é e de qual sala.",
    )}
  </p>
  <RadioGroup
    value={panel.scope}
    aria-label={t("Quem pode usar")}
    disabled={panel.busy}
    onValueChange={choose}
  >
    {#each scopes() as scope (scope.value)}<Label
        class="flex items-center gap-2 font-normal"
        ><RadioGroupItem value={scope.value} />{scope.label}</Label
      >{/each}
  </RadioGroup>
  <div class="flex gap-2">
    <Button variant="outline" disabled={panel.pending} onclick={cancel}
      >{t("Cancelar")}</Button
    ><Button type="submit" disabled={panel.busy}
      >{panel.pending ? t("Conectando…") : t("Conectar")}</Button
    >
  </div>
</form>
