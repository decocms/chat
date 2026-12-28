import { record } from "../shared/validation";

/** OAuth grant metadata is vendor-owned unknown data, including historical grants. */
export function grantMetadata(value: unknown): {
  gid?: string;
  client?: string;
} {
  if (!record(value)) return {};
  return {
    gid: typeof value.gid === "string" && value.gid ? value.gid : undefined,
    client: typeof value.client === "string" ? value.client : undefined,
  };
}

/** The OAuth client name the desktop app (decocms/chat-desktop, src/person.rs) registers for its person grant. */
export const DESKTOP_CLIENT = "deco.chat desktop";

type GrantPage = {
  items: { scope: string[]; metadata: unknown; expiresAt?: number }[];
  cursor?: string;
};

/** Whether the desktop app is signed in to this account and was used lately: a live person grant (scope "person",
 *  src/connect.ts) of DESKTOP_CLIENT. The app refreshes its token while it runs, and each refresh moves the grant's
 *  expiresAt to 30 days later (refreshTokenIdleTTL), so a live grant means a use in the last 30 days. Reads at most
 *  `pages` pages of the person's grants. */
export async function usesDesktopApp(
  list: (cursor?: string) => Promise<GrantPage>,
  now = Date.now(),
  pages = 5,
): Promise<boolean> {
  let cursor: string | undefined;
  for (let page = 0; page < pages; page++) {
    const { items, cursor: next } = await list(cursor);
    if (
      items.some(
        (grant) =>
          grant.scope.includes("person") &&
          grantMetadata(grant.metadata).client === DESKTOP_CLIENT &&
          (grant.expiresAt === undefined || grant.expiresAt * 1000 > now),
      )
    )
      return true;
    if (!next) return false;
    cursor = next;
  }
  return false;
}
