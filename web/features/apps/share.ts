// "Compartilhar" on a room app's card: a public link to the app (src/share.ts), copied, with what it means and a way to
// turn it off again. Only room apps (apps/<name>.html); an MCP connection's app has no such link.
import { errorText } from "../snackbar/errors";
import { client, coded } from "../../lib/client/api";
import type { FetchLike } from "../../app/transport";
import {
  ErrorBody,
  OkResult,
  ShareResult,
  ShareState,
} from "../../../shared/schemas";
import { createCell } from "../../lib/cell.svelte";
import { appRouteHash } from "./model";
import { copyChatText } from "../chat/clipboard";
import type { NoticeAction } from "../room-sidebar/threadActions";

/** How long the notice stays: long enough to read it and reach "Desativar link". */
export const SHARE_NOTICE_MS = 8000;

async function answer<T>(
  response: { ok: boolean; status: number; json(): Promise<unknown> },
  schema: { parse(input: unknown): T },
): Promise<T> {
  const value: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const failure = ErrorBody.safeParse(value);
    throw coded(
      Error(failure.success ? failure.data.error : `HTTP ${response.status}`),
      value,
      response.status,
    );
  }
  return schema.parse(value);
}

const createShareApi = (fetcher?: FetchLike) => {
  const share = client("/", fetcher).api.share;
  return {
    /** Your live link to the app, or null: what the top bar's "Privado / Público" shows. */
    state: async (roomId: string, fileId: string) =>
      (
        await answer(
          await share.$get({ query: { book: roomId, fid: fileId } }),
          ShareState,
        )
      ).link,
    share: async (roomId: string, fileId: string) =>
      answer(
        await share.$post({ json: { book: roomId, fid: fileId } }),
        ShareResult,
      ),
    revoke: async (token: string) =>
      answer(
        await share[":token"].$delete({
          param: { token: encodeURIComponent(token) },
        }),
        OkResult,
      ),
  };
};

/** Makes (or gets again) the link, copies it and says so. A browser that refuses the copy after the request (Safari
 *  wants a fresh click) gets "Copiar link" on the notice instead. The link, or null when none was made. */
async function shareRoomApp(
  roomId: string,
  fileId: string,
  ports: {
    fetcher?: FetchLike;
    t: (text: string, vars?: Record<string, string | number>) => string;
    say: (text: string, action?: NoticeAction) => void;
    copy?: (text: string) => Promise<void>;
  },
): Promise<ShareResult | null> {
  const { t, say, copy = copyChatText } = ports;
  const api = createShareApi(ports.fetcher);
  let link: ShareResult;
  try {
    link = await api.share(roomId, fileId);
  } catch (error) {
    say(t(errorText(error, "Não deu para criar o link.")));
    return null;
  }
  const off: NoticeAction = {
    label: t("Desativar link"),
    run: () =>
      void api.revoke(link.token).then(
        () => (setShareLink(fileId, null), say(t("Link desativado"))),
        () => say(t("Não deu para desativar o link.")),
      ),
  };
  try {
    await copy(link.url);
    say(t("Link copiado. Qualquer pessoa com o link vê este app."), off);
    return link;
  } catch {
    say(t("Link criado. Qualquer pessoa com o link vê este app."), {
      label: t("Copiar link"),
      run: () =>
        void copy(link.url).then(
          () =>
            say(
              t("Link copiado. Qualquer pessoa com o link vê este app."),
              off,
            ),
          () => say(t("Não deu para copiar o link.")),
        ),
    });
    return link;
  }
}

/** The two links of "Compartilhar" on a room app: the room with the app open beside the chat (members only, the room's
 *  own access page for anyone else), and the app alone, full page. A public app's direct link is its public link
 *  (/s/<token>, anyone); a private one's is /b/<room>/apps/<name> (src/index.ts: members only). */
export function appShareLinks(
  origin: string,
  roomId: string,
  tool: string,
  publicLink: ShareResult | null | undefined,
) {
  const room = `${origin}/b/${encodeURIComponent(roomId)}`;
  return {
    room: `${room}${appRouteHash({ connection: "room", tool }) ?? ""}`,
    app: publicLink?.url ?? `${room}/apps/${encodeURIComponent(tool)}`,
  };
}

/** The two rows that copy a link. */
export const appShareCopies = (
  links: ReturnType<typeof appShareLinks>,
  isPublic: boolean,
  t: (text: string) => string,
) => [
  {
    value: "room" as const,
    icon: "layout-right" as const,
    label: t("Link do app na sala"),
    hint: t("Abre a sala com o app ao lado"),
    url: links.room,
  },
  {
    value: "app" as const,
    icon: "link-external-01" as const,
    label: t("Link direto do app"),
    hint: isPublic
      ? t("Só o app, para qualquer pessoa com o link")
      : t("Só o app, para quem está na sala"),
    url: links.app,
  },
];

/** The "Privado / Público" select in a room app's top bar: reads the state, Público makes and copies the link,
 *  Privado turns it off (the public page then shows "Ops, nada aqui ainda"). */
export type AppShare = {
  roomId: string;
  /** A Sala privada (shared/privateRoom.ts): its apps never get a public link (src/share.ts), so no "Quem vê". */
  private: boolean;
  /** Copies a link and says "Link copiado" (or why not). */
  copy(url: string): Promise<boolean>;
  state(fileId: string): Promise<ShareResult | null>;
  publish(fileId: string): Promise<ShareResult | null>;
  unpublish(token: string): Promise<boolean>;
};

export function createAppShare(
  roomId: string,
  ports: {
    fetcher?: FetchLike;
    t: (text: string, vars?: Record<string, string | number>) => string;
    say: (text: string, action?: NoticeAction) => void;
    private?: boolean;
  },
): AppShare {
  const api = createShareApi(ports.fetcher);
  const priv = !!ports.private;
  return {
    roomId,
    private: priv,
    copy: (url) =>
      copyChatText(url).then(
        () => (ports.say(ports.t("Link copiado")), true),
        () => (ports.say(ports.t("Não deu para copiar o link.")), false),
      ),
    // A Sala privada's app has no public link: nothing to ask.
    state: (fileId) =>
      priv
        ? Promise.resolve(null)
        : api.state(roomId, fileId).catch(() => null),
    publish: (fileId) => shareRoomApp(roomId, fileId, ports),
    unpublish: (token) =>
      api.revoke(token).then(
        () => (ports.say(ports.t("Link desativado")), true),
        () => (ports.say(ports.t("Não deu para desativar o link.")), false),
      ),
  };
}

/** The "Quem vê este app" choice of the popover: none in a Sala privada (one muted line instead, ShareButton). */
export const appShareVisibility = (
  share: Pick<AppShare, "private">,
  t: (text: string) => string,
) =>
  share.private
    ? []
    : [
        {
          value: "private" as const,
          icon: "lock-01" as const,
          label: t("Privado"),
          hint: t("Só quem está na sala"),
        },
        {
          value: "public" as const,
          icon: "globe-02" as const,
          label: t("Público"),
          hint: t("Qualquer pessoa com o link"),
        },
      ];

/** Each app's public link as last seen in this tab, by file id: the card's and the top bar's link buttons read and
 *  write it, so switching one updates the other. `undefined`: not known yet. */
export const shareLinks = createCell<Record<string, ShareResult | null>>({});
export const setShareLink = (fileId: string, link: ShareResult | null) =>
  shareLinks.update((all) => ({ ...all, [fileId]: link }));

/** The files whose link this tab asked for, also while the answer is on its way. */
const asked = new Set<string>();
/** The one way a link button reads its app's state: one GET /api/share per file in a tab, however many cards show the
 *  file and however often they draw. After that only a share action (setShareLink) changes it. Before, each button
 *  asked again on each change of `shareLinks` while its own answer was out: 10 cards sent 85 requests, 20 sent 290. */
export function askShareLink(share: AppShare, fileId: string) {
  if (asked.has(fileId)) return;
  asked.add(fileId);
  void share.state(fileId).then((found) => setShareLink(fileId, found));
}
