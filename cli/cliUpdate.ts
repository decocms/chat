import { OLD_NPM_PACKAGE } from "../shared/legacy";

export const PKG = "@decocms/chat";

/**
 * How to update the deco-chat CLI that the room Claudes use (not the one inside the app), as commands to run in order.
 * `real` is the real path of `bin`. npm (or bun) when it installed it (its real path is in @decocms/chat or the old
 * package), else its own `update` (install.sh's ~/.deco-chat/cli.mjs). The old package is removed first: both own the
 * old command. `pm` finds bun or npm; without it there is no update.
 *
 * It installs `version`, the version that the menu read from the registry, not `@latest`, and without the package
 * manager's cache. Right after a release, bun resolved `@latest` from its manifest cache and installed the same
 * version again, so the menu said "did not update" for more than an hour (1.10.4).
 */
export function cliUpdate(
  bin: string,
  real: string,
  version: string,
  pm: (cmd: "bun" | "npm") => string | undefined,
): string[][] | undefined {
  const path = real.replace(/\\/g, "/");
  const old = path.includes(`/node_modules/${OLD_NPM_PACKAGE}/`);
  if (!old && !path.includes(`/node_modules/${PKG}/`)) return [[bin, "update"]];
  // The package manager that installed it: npm would install a second copy that PATH does not reach.
  const bun = path.includes("/.bun/install/global/");
  const cmd = pm(bun ? "bun" : "npm");
  if (!cmd) return undefined;
  const spec = `${PKG}@${version || "latest"}`;
  const add = bun
    ? [cmd, "add", "-g", "--no-cache", spec]
    : [cmd, "i", "-g", "--prefer-online", spec];
  return old
    ? [
        bun
          ? [cmd, "remove", "-g", OLD_NPM_PACKAGE]
          : [cmd, "rm", "-g", OLD_NPM_PACKAGE],
        add,
      ]
    : [add];
}

/**
 * Whether `path` is a deco-chat that ships inside the menu bar app: in the macOS bundle (…/deco.chat.app/Contents/), in
 * one of `appDirs` (the folder the app runs its core from, DECO_CHAT_HERDR_DIR; the Linux AppImage's APPDIR), or
 * compiled into a binary (bun's /$bunfs/ or B:\~BUN\). It changes only with the app (setup.sh, a tray release).
 */
export function inApp(path: string, appDirs: string[]): boolean {
  const p = path.replace(/\\/g, "/");
  if (/\.app\/Contents\//.test(p) || /^(\/\$bunfs\/|[A-Za-z]:\/~BUN\/)/.test(p))
    return true;
  return appDirs.some((d) => {
    const dir = d.replace(/\\/g, "/").replace(/\/+$/, "");
    return !!dir && p.startsWith(`${dir}/`);
  });
}

/**
 * The person's deco-chat CLI (the one their Claudes and the plugin's hooks run): the first of `names` in `dirs` (PATH,
 * then where CLIs install) that exists and is not the app's own copy. `real` is the real path, or undefined when the
 * file does not exist. The app puts its own folder first on PATH, so a plain PATH lookup found the app's copy, and the
 * menu "updated" it with `update`, which cannot update it (Gimenes, 1.10.5 -> 1.10.6). Undefined when the app's copy is
 * the only one: it updates with the app.
 */
export function userCli(
  names: string[],
  dirs: string[],
  real: (path: string) => string | undefined,
  appDirs: string[],
): string | undefined {
  for (const name of names)
    for (const dir of dirs) {
      const bin = `${dir.replace(/[\\/]+$/, "")}/${name}`;
      const r = real(bin);
      if (r && !inApp(bin, appDirs) && !inApp(r, appDirs)) return bin;
    }
  return undefined;
}

/**
 * What `deco-chat update` says when it cannot update the copy that runs (`url` is its import.meta.url): the command to
 * type for a bun or npm install, or that the app's copy updates with the app. It then exits 1, so a caller (the menu)
 * sees that nothing was updated.
 */
export function notUpdated(url: string): string {
  const path = url.replace(/\\/g, "/");
  if (inApp(path.replace(/^file:\/\//, ""), []))
    return "Este deco-chat vem com o app deco.chat e se atualiza com o app (Procurar atualizações no menu). Nada foi atualizado.";
  const old = path.includes(`/node_modules/${OLD_NPM_PACKAGE}/`);
  const bun = path.includes("/.bun/install/global/");
  const line = bun
    ? `${old ? `bun remove -g ${OLD_NPM_PACKAGE} && ` : ""}bun add -g ${PKG}@latest`
    : `${old ? `npm rm -g ${OLD_NPM_PACKAGE} && ` : ""}npm i -g ${PKG}@latest`;
  return `Instalado pelo ${bun ? "bun" : "npm"}: rode ${line}. Nada foi atualizado.`;
}
