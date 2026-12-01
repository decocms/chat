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
