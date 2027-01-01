import { untrack } from "svelte";
import { createApplicationCopy } from "../../application/copy";
import type { HomeLanguage } from "../../home/copy";
import { snackbar } from "../../snackbar/store";

type Gone = Readonly<{ name: string | null; rooms: number }>;

const sentence = (gone: Gone, lang: HomeLanguage) => {
  const t = createApplicationCopy(lang);
  const back =
    gone.rooms === 1
      ? t("excluída · 1 sala voltou pro rail")
      : t("excluída · {n} salas voltaram pro rail", { n: gone.rooms });
  return `${gone.name ?? t("Pasta")} ${back}`;
};

/** "Pasta excluída · Desfazer" is the app's one snackbar (ds-aviso v4: one at a time), for as long as the undo lasts. */
export function offerUndo(
  now: () => { gone: Gone | null; lang: HomeLanguage; undo: () => void },
) {
  const gone = $derived(now().gone);
  const show = () => {
    if (!gone) return;
    const { lang } = now();
    const id = snackbar.notice(sentence(gone, lang), null, {
      label: createApplicationCopy(lang)("Desfazer"),
      run: () => now().undo(),
    });
    return () => snackbar.dismiss({ id });
  };
  $effect(() => {
    void gone;
    return untrack(show);
  });
}
