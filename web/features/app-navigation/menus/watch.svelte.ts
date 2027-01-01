import { homeIssue, type HomeLanguage } from "../../home/copy";
import { snackbar } from "../../snackbar/store";

const sentence = (action: string, issue: string, lang: HomeLanguage) => {
  if (action.startsWith("read:"))
    return homeIssue(lang, issue, "Não deu para marcar como lida.");
  if (action.startsWith("thread-read:"))
    return homeIssue(lang, issue, "Não deu para marcar como não lida.");
  return homeIssue(lang, issue, "Não deu para mover a sala.");
};

/** What an item of the menu did, in the app's one snackbar (ds-aviso v4: one at a time), when it did not go: the menu
 *  has closed, so it has no place on screen. */
export function watchRoomAction(
  now: () => { issues: Readonly<Record<string, string>>; lang: HomeLanguage },
) {
  let action = $state.raw<string | null>(null);
  $effect(() => {
    const key = action;
    if (!key) return;
    const { issues, lang } = now();
    const issue = issues[key];
    if (!issue) return;
    action = null;
    snackbar.notice(sentence(key, issue, lang), 8_000);
  });
  return {
    /** `key`: the action's name in the rooms session (`issues`). */
    start(key: string) {
      action = key;
    },
  };
}
