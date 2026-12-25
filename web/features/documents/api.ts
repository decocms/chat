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
