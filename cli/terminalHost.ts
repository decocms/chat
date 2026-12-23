import { spawnSync } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, resolve } from "node:path";
import type { Terminals } from "./terminals";

export type HostKind = Terminals["kind"];

export function terminalPreference(
  flag: unknown,
  env: string | undefined,
): HostKind | null {
  const value = flag ?? env;
  return value === "hc" || value === "native" ? value : null;
}

/** An executable installed on PATH. The app bundle is a separate compatibility source. */
export function hcOnPath(path: string | undefined): string {
  for (const dir of path?.split(delimiter) ?? []) {
    const file = resolve(dir, "hc");
    try {
      if (!statSync(file).isFile()) continue;
      accessSync(file, constants.X_OK);
      return file;
    } catch {}
  }
  return "";
}

/** A different Bun can support PTYs even when watch runs in Node. */
export function bunSupportsPty(bin: string): boolean {
  const result = spawnSync(
    bin,
    ["-e", 'console.log(typeof Bun.Terminal === "function")'],
    {
      cwd: tmpdir(),
      encoding: "utf8",
      timeout: 10_000,
      windowsHide: true,
    },
  );
  return result.status === 0 && result.stdout.trim() === "true";
}

export function chooseTerminalHost(
  asked: HostKind | null,
  installedHc: string,
  otherHc: string,
  nativeRuntime: () => string,
): { kind: "hc"; bin: string } | { kind: "native"; bin: string } | null {
  const hc = installedHc || otherHc;
  if (asked === "hc" && hc) return { kind: "hc", bin: hc };
  if (asked !== "native" && installedHc)
    return { kind: "hc", bin: installedHc };
  const bun = nativeRuntime();
  if (bun) return { kind: "native", bin: bun };
  return hc ? { kind: "hc", bin: hc } : null;
}

export function isNativeAddress(address: string): boolean {
  return /^pty-[a-f0-9]+$/.test(address);
}

/** New terminals use native PTYs. Existing herdr terminals stay visible to reconciliation and keep their host. */
export function nativeWithHerdr(native: Terminals, hc: Terminals): Terminals {
  const host = (address: string) => (isNativeAddress(address) ? native : hc);
  return {
    kind: "native",
    run: (spec) => native.run(spec),
    ls: () => [...hc.ls(), ...native.ls()],
    get: (address) => host(address).get(address),
    read: (address, lines) => host(address).read(address, lines),
    keys: (address, ...keys) => host(address).keys(address, ...keys),
    send: (address, text) => host(address).send(address, text),
    label: (address, label) => host(address).label(address, label),
    kill: (address) => host(address).kill(address),
  };
}
