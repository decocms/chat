// The menu bar app's CLI update (cli/cliUpdate.ts): the commands it runs for each kind of install.
import { expect, test } from "bun:test";
import { cliUpdate, PKG } from "../cli/cliUpdate";
import { OLD_NPM_PACKAGE } from "../shared/legacy";

const pm = (cmd: "bun" | "npm") => `/usr/local/bin/${cmd}`;
const bunGlobal = (pkg: string) =>
  `/Users/ana/.bun/install/global/node_modules/${pkg}/cli/cli.mjs`;
const npmGlobal = (pkg: string) =>
  `/usr/local/lib/node_modules/${pkg}/cli/cli.mjs`;

test("bun install: the exact version, without bun's manifest cache", () => {
  expect(
    cliUpdate("/Users/ana/.bun/bin/deco-chat", bunGlobal(PKG), "1.10.5", pm),
  ).toEqual([
    ["/usr/local/bin/bun", "add", "-g", "--no-cache", `${PKG}@1.10.5`],
  ]);
});

test("npm install: the exact version, with npm's cache checked online", () => {
  expect(
    cliUpdate("/usr/local/bin/deco-chat", npmGlobal(PKG), "1.10.5", pm),
  ).toEqual([
    ["/usr/local/bin/npm", "i", "-g", "--prefer-online", `${PKG}@1.10.5`],
  ]);
});

test("the old package is removed first, by the package manager that installed it", () => {
  expect(
    cliUpdate(
      "/Users/ana/.bun/bin/x",
      bunGlobal(OLD_NPM_PACKAGE),
      "1.10.5",
      pm,
    ),
  ).toEqual([
    ["/usr/local/bin/bun", "remove", "-g", OLD_NPM_PACKAGE],
    ["/usr/local/bin/bun", "add", "-g", "--no-cache", `${PKG}@1.10.5`],
  ]);
  expect(
    cliUpdate("/usr/local/bin/x", npmGlobal(OLD_NPM_PACKAGE), "1.10.5", pm),
  ).toEqual([
    ["/usr/local/bin/npm", "rm", "-g", OLD_NPM_PACKAGE],
    ["/usr/local/bin/npm", "i", "-g", "--prefer-online", `${PKG}@1.10.5`],
  ]);
});

test("install.sh's own copy updates itself; no version, no package manager", () => {
  expect(
    cliUpdate(
      "/Users/ana/.deco-chat/bin/deco-chat",
      "/Users/ana/.deco-chat/cli.mjs",
      "1.10.5",
      pm,
    ),
  ).toEqual([["/Users/ana/.deco-chat/bin/deco-chat", "update"]]);
});

test("no package manager found: no update; no version read: latest", () => {
  expect(
    cliUpdate(
      "/usr/local/bin/deco-chat",
      npmGlobal(PKG),
      "1.10.5",
      () => undefined,
    ),
  ).toBeUndefined();
  expect(
    cliUpdate("/usr/local/bin/deco-chat", npmGlobal(PKG), "", pm)?.[0]?.at(-1),
  ).toBe(`${PKG}@latest`);
});

test("Windows paths", () => {
  expect(
    cliUpdate(
      "C:\\npm\\deco-chat.cmd",
      `C:\\Users\\ana\\AppData\\Roaming\\npm\\node_modules\\${PKG.replace("/", "\\")}\\cli\\cli.mjs`,
      "1.10.5",
      pm,
    )?.[0]?.slice(1),
  ).toEqual(["i", "-g", "--prefer-online", `${PKG}@1.10.5`]);
});
