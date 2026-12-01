// The newest release of the menu bar app (GET /api/tray/latest), for setup.sh and the app's "Procurar atualizações".
// Before, both read GitHub's API with no token: 60 requests an hour for each address. A Mac that ran out read no
// release, and setup.sh said "no release of the app yet" and did not update the app (Gimenes, Dec 2026).
//
// The Worker reads two pages of github.com that are not the API, at the same time, and takes the newer version:
// - this deploy's version (shared/release.ts), when its release is complete: release-tray.yml uploads all the files
//   with SHA256SUMS.txt in one `gh release create`, so that file means the release is there;
// - the release that GitHub marks "Latest": /releases/latest redirects to its tag. While the tray of this version still
//   builds (about 10 minutes after the merge), this is the one before it.
// The answer is cached at the edge for 5 minutes.
import { RELEASE } from "../shared/release";

export const TRAY_REPO = "decocms/chat";

/** The files of a release that setup.sh downloads, by the name after `deco.chat-` (tray/README.md, "Release"). */
export const TRAY_ASSETS = [
  "macos-aarch64.app.tar.gz",
  "macos-x86_64.app.tar.gz",
  "macos-aarch64.dmg",
  "macos-x86_64.dmg",
  "windows-x86_64.msi",
  "linux-x86_64.AppImage",
  "linux-x86_64.deb",
] as const;

export type TrayLatest = {
  version: string;
  tag: string;
  /** The download link of each file, by the name after `deco.chat-`. */
  assets: Record<string, string>;
};

const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

const newer = (a: string, b: string) => {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};

export function trayRelease(version: string, repo = TRAY_REPO): TrayLatest {
  const tag = `tray-v${version}`;
  return {
    version,
    tag,
    assets: Object.fromEntries(TRAY_ASSETS.map((a) => [a, `https://github.com/${repo}/releases/download/${tag}/deco.chat-${a}`])),
  };
}

/** The newest complete tray release, or null when neither page answers (GitHub down, or no release). */
export async function trayLatest(fetcher: typeof fetch, release: string = RELEASE, repo = TRAY_REPO): Promise<TrayLatest | null> {
  const base = `https://github.com/${repo}`;
  const timeout = () => AbortSignal.timeout(8000);
  const [own, marked] = await Promise.all([
    VERSION.test(release)
      ? fetcher(`${base}/releases/download/tray-v${release}/SHA256SUMS.txt`, { method: "HEAD", redirect: "manual", signal: timeout() })
          .then((r) => (r.status === 200 || (r.status >= 301 && r.status <= 308) ? release : ""))
          .catch(() => "")
      : Promise.resolve(""),
    fetcher(`${base}/releases/latest`, { method: "HEAD", redirect: "manual", signal: timeout() })
      .then((r) => r.headers.get("location")?.match(/\/releases\/tag\/tray-v(\d{1,4}\.\d{1,4}\.\d{1,4})$/)?.[1] ?? "")
      .catch(() => ""),
  ]);
  const version = own && marked ? (newer(marked, own) ? marked : own) : own || marked;
  return version ? trayRelease(version, repo) : null;
}
