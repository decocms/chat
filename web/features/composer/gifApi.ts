// The calls of the GIF tab (GifGrid.svelte) through the typed client: a page of GIFs (GET /api/gifs/trending or
// /api/gifs/search, src/gifs.ts) and the copy of a picked GIF into the room's files (POST /api/books/:id/gifs).
import { client } from "../../lib/client/api";
import {
  ErrorBody,
  GifsResult,
  UploadFileResult,
  type Gif,
} from "../../../shared/schemas";

/** "off": the server has no GIF provider key (503). "error": any other failure, with the server's text if any. */
export type GifsAnswer =
  | { kind: "ok"; page: GifsResult }
  | { kind: "off" }
  | { kind: "error"; error: string };
/** One page: the popular GIFs when `q` is empty, else a search. `pos` is the `next` of the page before. */
export type GifsLoad = (
  q: string,
  pos: string | undefined,
  signal: AbortSignal,
) => Promise<GifsAnswer>;
/** The picked GIF as a file of the room, or the error to show. */
export type GifSend = (
  roomId: string,
  gif: Gif,
) => Promise<
  { ok: true; meta: UploadFileResult } | { ok: false; error: string }
>;

async function json(response: { json(): Promise<unknown> }) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}
const message = (value: unknown, status: number) => {
  const e = ErrorBody.safeParse(value);
  return e.success ? e.data.error : `HTTP ${status}`;
};

export const loadGifs: GifsLoad = async (q, pos, signal) => {
  const gifs = client("/").api.gifs,
    options = { init: { signal } };
  try {
    const response = q
      ? await gifs.search.$get({ query: { q, pos } }, options)
      : await gifs.trending.$get({ query: { q: undefined, pos } }, options);
    const value = await json(response);
    if (response.status === 503) return { kind: "off" };
    if (!response.ok)
      return { kind: "error", error: message(value, response.status) };
    const page = GifsResult.safeParse(value);
    return page.success
      ? { kind: "ok", page: page.data }
      : { kind: "error", error: "Invalid GIF response" };
  } catch (error) {
    return {
      kind: "error",
      error: error instanceof Error ? error.message : "network",
    };
  }
};

export const sendGif: GifSend = async (roomId, gif) => {
  try {
    const response = await client("/").api.books[":id"].gifs.$post({
      param: { id: encodeURIComponent(roomId) },
      json: { url: gif.full.url, title: gif.title },
    });
    const value = await json(response);
    if (!response.ok)
      return { ok: false, error: message(value, response.status) };
    const meta = UploadFileResult.safeParse(value);
    return meta.success
      ? { ok: true, meta: meta.data }
      : { ok: false, error: "Invalid upload response" };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "network",
    };
  }
};
