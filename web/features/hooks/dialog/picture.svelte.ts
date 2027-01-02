import { forgetPicture } from "../../../lib/components/Avatar.svelte";
import { avatarProblem } from "../api";
import type { Translate } from "../../../lib/translate";
import { pictureProblemText } from "./text";

/** A webhook or a bot of the room. */
type Pictured = { id: string; avatar_url: string | null };

/** The pictures of a list's rows. One file field serves them all: `pick` remembers whose picture it is. */
export function createRowPicture<Row extends Pictured>(
  props: () => {
    api: {
      setAvatar(id: string, file: Blob): Promise<Row>;
      clearAvatar(id: string): Promise<Row>;
    };
    t: Translate;
  },
  list: () => { say(text: string): void; replace(next: Row): void },
  /** Why the server refused it, when it has a reason that a person can use. */
  refused: (reason: unknown, t: Translate) => string | null = () => null,
) {
  let input = $state.raw<HTMLInputElement>();
  let pickerFor = "";
  return {
    get input() {
      return input;
    },
    set input(next) {
      input = next;
    },
    pick(id: string) {
      pickerFor = id;
      input?.click();
    },
    /** A file the server would refuse says why, before the upload. */
    async send(file: File | undefined) {
      const { api, t } = props(),
        { say, replace } = list();
      if (!file || !pickerFor) return;
      const problem = avatarProblem(file);
      if (problem) return say(pictureProblemText(problem, t));
      say("");
      try {
        const next = await api.setAvatar(pickerFor, file);
        if (next.avatar_url) forgetPicture(next.avatar_url);
        replace(next);
      } catch (reason) {
        say(refused(reason, t) ?? t("Não deu para enviar a imagem."));
      }
    },
    async remove(row: Row) {
      const { api, t } = props(),
        { say, replace } = list();
      try {
        replace(await api.clearAvatar(row.id));
      } catch (reason) {
        say(refused(reason, t) ?? t("Não deu para remover a imagem."));
      }
    },
  };
}
