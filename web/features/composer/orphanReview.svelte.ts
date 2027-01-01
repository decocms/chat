import type { Room } from "../../../shared/room";
import type { ChatBridge } from "../../app/chatTypes";
import type { ComposerDrafts, OrphanDraft } from "./drafts";
import { orphanText } from "./orphanText";

type Given = {
  readonly room: Room;
  readonly drafts: ComposerDrafts;
  readonly vb: ChatBridge;
};
/** The review of a draft whose thread is gone: read it, copy it or discard it. */
export class OrphanReview {
  open = $state(false);
  /** What the copy said. */
  notice = $state("");
  #draft = $state.raw<OrphanDraft | null>(null);
  #orphans: () => readonly OrphanDraft[];
  #given: Given;
  #active = true;
  /** Of the newest copy: one that ends after you opened another draft says nothing. */
  #ticket = 0;
  text = $derived.by(() => orphanText(this.#draft, this.#given.vb.t));
  /** The draft is still there, and did not change since you opened it. */
  current = $derived.by(() => {
    const draft = this.#draft;
    return (
      !!draft &&
      this.#orphans().some(
        (one) => one.scope === draft.scope && one.state === draft.state,
      )
    );
  });
  constructor(orphans: () => readonly OrphanDraft[], given: Given) {
    this.#orphans = orphans;
    this.#given = given;
    $effect(() => {
      if (!this.#draft || this.current) return;
      this.open = false;
      this.notice = "";
      this.#leave();
    });
    $effect(() => () => {
      this.#active = false;
      this.#ticket++;
    });
  }
  get #ready() {
    return this.#active && this.open && this.current;
  }
  #leave() {
    this.#draft = null;
    this.#ticket++;
  }
  start(draft: OrphanDraft) {
    this.#draft = draft;
    this.notice = "";
    this.open = true;
    this.#ticket++;
  }
  copy = async () => {
    if (!this.#ready) return;
    const { t } = this.#given.vb,
      own = ++this.#ticket;
    const say = (text: string) => {
      if (own === this.#ticket && this.#ready) this.notice = text;
    };
    try {
      await navigator.clipboard.writeText(this.text);
      say(t("Copiado"));
    } catch {
      say(t("Não deu para copiar. Selecione o texto."));
    }
  };
  discard = () => {
    const { drafts, room } = this.#given;
    if (!this.#ready || !this.#draft) return;
    if (!drafts.discardOrphan(this.#draft, room)) return;
    this.open = false;
    this.#leave();
  };
}
