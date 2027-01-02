import { userCenterCount } from "../../user-center/count";
import type { HeaderRead } from "./place.svelte";
import type { RoomHeaderProps, Translate } from "./types";

/** The user center's rows wait on the Chats list, not over the chat; a phone's ← shows how many (Gimenes, step 4). */
export class HeaderNotices {
  #props: Pick<RoomHeaderProps, "presentation">;
  #read: HeaderRead;
  #t: Translate;
  count = $derived.by(() => {
    if (!this.#read.layout.mobile) return 0;
    const { me, updateAvailable } =
      this.#props.presentation.services.personal.state.current;
    return userCenterCount({
      update: updateAvailable,
      pwa: this.#read.pwa,
      me,
    });
  });
  constructor(
    props: Pick<RoomHeaderProps, "presentation">,
    read: HeaderRead,
    t: Translate,
  ) {
    this.#props = props;
    this.#read = read;
    this.#t = t;
  }
  get label() {
    const { count } = this;
    return count === 1
      ? this.#t("1 aviso pra você")
      : this.#t("{n} avisos pra você", { n: count });
  }
}
