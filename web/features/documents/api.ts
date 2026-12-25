import { client } from "../../lib/client/api";

/** The `doc_slash` event. It never blocks the menu: a failure is ignored. */
export function reportDocSlash(roomId: string) {
  void client("/")
    .api.books[":id"]["doc-slash"].$post({
      param: { id: encodeURIComponent(roomId) },
      json: {},
    })
    .catch(() => {});
}

/** The `doc_select` event. It never blocks the bar: a failure is ignored. */
export function reportDocSelect(roomId: string) {
  void client("/")
    .api.books[":id"]["doc-select"].$post({
      param: { id: encodeURIComponent(roomId) },
      json: {},
    })
    .catch(() => {});
}
