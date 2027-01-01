import { untrack } from "svelte";
import {
  CARD_FILE_MAX,
  cardFileName,
  type Card,
} from "../../../../shared/card";
import { logger } from "../../../lib/logger";
import { createFileReadApi } from "../../file-viewer/api";
import type { CardViewProps } from "../CardView.svelte";

type FileStatus =
  { phase: "loading" } | { phase: "error" } | { phase: "ready"; at?: string };

/** state.$file (docs/card-charts.md): the newest room file of that name, merged over the inline state. */
const fileOf = (card: Card) =>
  cardFileName(card.state?.$file) ? card.state.$file : undefined;

/** Reads the room file that a card takes its data from, and reads it again when a newer one comes. */
export function createCardFile(
  props: () => CardViewProps,
  loaded: (data: object) => void,
) {
  const files = createFileReadApi();
  const t: CardViewProps["vb"]["t"] = (text, vars) => props().vb.t(text, vars);
  let active = true;
  let current: string | undefined;
  let status = $state.raw<FileStatus | null>(null);

  // Never the reader's own text on the screen (snackbar/errors.ts): it goes to the console.
  const failed = (error: string) => {
    status = { phase: "error" };
    logger.info("card file failed", fileOf(props().card), error);
  };
  async function load(id: string, size: number) {
    const fail = (error: string) => {
      if (current === id) failed(error);
    };
    if (size > CARD_FILE_MAX) return fail(t("maior que 256 KB"));
    status = { phase: "loading" };
    try {
      const { text, truncated } = await files.text(
        { roomId: props().room.id, id },
        new AbortController().signal,
      );
      if (truncated || text.length > CARD_FILE_MAX)
        return fail(t("maior que 256 KB"));
      const data: unknown = JSON.parse(text);
      if (!data || typeof data !== "object" || Array.isArray(data))
        return fail(t("não é um objeto JSON"));
      if (!active || current !== id) return;
      loaded(data);
      const at = (data as { updated_at?: unknown }).updated_at;
      status = { phase: "ready", at: typeof at === "string" ? at : undefined };
    } catch (e) {
      fail(e instanceof SyntaxError ? t("JSON inválido") : t("erro ao ler"));
    }
  }
  /** The file in the room now: a new one is read, and one that is not there is said only before the first. */
  const follow = (file: { id: string; size: number } | undefined) => {
    if (!file) {
      if (!current) failed(t("não está na sala"));
      return;
    }
    if (file.id === current) return;
    current = file.id;
    void load(file.id, file.size);
  };

  const name = $derived(fileOf(props().card));
  $effect(() => {
    const wanted = name,
      list = props().room.files ?? [];
    if (!wanted) return;
    // ponytail: until the server keeps "data/" in names, it stores data/x.json as data_x.json.
    const flat = wanted.replace("/", "_");
    const file = list
      .filter((f) => f.name === wanted || f.name === flat)
      .sort((a, b) => b.ts - a.ts)[0];
    untrack(() => follow(file));
  });

  return {
    get name() {
      return name;
    },
    get status() {
      return status;
    },
    /** Another card: its file is not read yet. */
    forget() {
      current = undefined;
      status = null;
    },
    dispose() {
      active = false;
    },
  };
}

/** The line at the card's foot: the file it reads, and how old its data is. */
export function cardFileLine(
  name: string | undefined,
  status: FileStatus | null,
  t: CardViewProps["vb"]["t"],
): string {
  if (!name || !status) return "";
  if (status.phase === "loading")
    return t("Carregando {file}…", { file: name });
  if (status.phase === "error")
    return t("Não deu para carregar {file}.", { file: name });
  const at = status.at ? Date.parse(status.at) : NaN;
  if (Number.isNaN(at)) return name;
  const seconds = Math.max(0, (Date.now() - at) / 1000);
  return t("Atualizado {ago} · {file}", {
    ago: agoText(seconds, t),
    file: name,
  });
}
function agoText(seconds: number, t: CardViewProps["vb"]["t"]) {
  if (seconds < 60) return t("agora");
  if (seconds < 3600) return t("há {n} min", { n: Math.floor(seconds / 60) });
  if (seconds < 86400) return t("há {n} h", { n: Math.floor(seconds / 3600) });
  return t("há {n} dias", { n: Math.floor(seconds / 86400) });
}
