import type { AppRelease } from "../../../shared/schemas";
import { downloadText, type DownloadCopyKey, type DownloadLang } from "./copy";
import type { Download, DownloadPlatform } from "./platform";

/** Where the app is released (decocms/chat-desktop since Dec 2026; up to 1.10.59 it was decocms/chat's tray-v). */
export const RELEASES = "https://github.com/decocms/chat-desktop/releases";

/** This release's page, in the repo its files come from. */
export const releasePage = (release: AppRelease) =>
  `${
    Object.values(release.assets)
      .map(
        (url) =>
          url.match(
            /^(https:\/\/github\.com\/[^/]+\/[^/]+\/releases)\/download\//,
          )?.[1],
      )
      .find(Boolean) ?? RELEASES
  }/tag/${release.tag}`;

/** "Baixar para Mac (Intel)". */
export const getText = (lang: DownloadLang, file: Download) =>
  downloadText(lang, "get", { system: downloadText(lang, file) });

export const versionText = (lang: DownloadLang, release: AppRelease) =>
  downloadText(lang, "version", { version: release.version });

/** "Na primeira vez": how to open the app on this system, which has a file to download (`found`). */
export function firstSteps(
  platform: DownloadPlatform,
  found: boolean,
): readonly DownloadCopyKey[] {
  if (platform.os === "mac") return ["mac1", "mac2", "mac3"];
  if (platform.os === "windows") return ["win1", "win2", "win3"];
  if (platform.os === "linux" && found) return ["linux1", "linux2"];
  return [];
}
