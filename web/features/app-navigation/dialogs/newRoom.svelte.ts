import { createApplicationCopy } from "../../application/copy";
import type { HomeLanguage } from "../../home/copy";
import type { NewRoomBinding } from "../../home/session";
import { hideIconHint } from "../../rooms/iconIdeas";
import { snackbar } from "../../snackbar/store";
import type { AppNavigationSession } from "../controller";

/** What you pick for a new room in "Nova sala", for one opening of the dialog, and what makes the room with it. The
 *  words that you write stay with your account (`personal.draft`): they are there the next time too. */
export function createNewRoom(
  dialog: () => {
    controller: AppNavigationSession;
    lang: HomeLanguage;
    binding: NewRoomBinding;
    live: () => boolean;
    /** The welcome's own field writes the room now, not this dialog. */
    inline: boolean;
  },
) {
  // "Organização": null = a room of no organization, as before.
  let org = $state.raw<string | null>(null);
  // "Sala privada" (shared/privateRoom.ts): only when the room is made.
  let isPrivate = $state.raw(false);
  // The icon picked ("Escolher ícone · opcional"): it uploads once the room is made.
  let icon = $state.raw<{ image: Blob; url: string } | null>(null);
  let url = "";
  const dropUrl = () => {
    if (url) URL.revokeObjectURL(url);
    url = "";
  };
  $effect(() => dropUrl);

  const ours = () => {
    const { controller, binding, live } = dialog();
    return live() && controller.creator.owns(binding);
  };
  const owned = () => ours() && !dialog().inline;

  /** Right after "Nova sala" made the room: its picked icon goes up (the same upload as "Ícone da sala"), and the
   *  banner of the new room does not show. A failure leaves the room without icon and says so. */
  function sendIcon(image: Blob, id: string) {
    const { controller, lang } = dialog();
    const email = controller.personal.peek()?.email;
    if (email) {
      try {
        hideIconHint(globalThis.localStorage, email, id);
      } catch {
        /* Blocked site data: the banner may show once. */
      }
    }
    const t = createApplicationCopy(lang);
    void controller.personal.api.icon(id, image).then(
      () => controller.personal.invalidate(),
      () =>
        snackbar.notice(
          t("A sala foi criada sem ícone. Escolha um em Editar sala."),
          8_000,
          undefined,
          { tone: "failed" },
        ),
    );
  }

  return {
    /** This opening is the one on screen, and it still owns the new room. */
    owned,
    get org() {
      return org;
    },
    set org(next) {
      org = next;
    },
    get isPrivate() {
      return isPrivate;
    },
    set isPrivate(next) {
      isPrivate = next;
    },
    get iconUrl() {
      return icon?.url ?? null;
    },
    /** "Salvar" in "Ícone da sala": the image waits for the room. */
    keepIcon(image: Blob) {
      const { controller, binding } = dialog();
      if (!controller.creator.owns(binding)) return false;
      dropUrl();
      url = URL.createObjectURL(image);
      icon = { image, url };
      return true;
    },
    write(text: string) {
      const { controller, binding } = dialog();
      if (owned()) controller.creator.edit(text, binding);
    },
    create() {
      const { controller, binding } = dialog();
      const image = icon?.image;
      void controller.creator.submit(
        binding,
        org ?? undefined,
        isPrivate,
        image && ((id) => sendIcon(image, id)),
      );
    },
    /** Esc, the × or a click outside. */
    close() {
      const { controller, binding } = dialog();
      if (owned()) controller.creator.close(binding);
    },
    cancel() {
      const { controller, binding } = dialog();
      if (ours()) controller.creator.close(binding);
    },
  };
}
