import { builtinModules } from "node:module";
import { realpathSync } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin, ResolverFunction } from "vite";
import { canonicalFilesystemPath } from "./filesystemPaths";
import { OLD_HOME_DIR } from "../../shared/legacy";

type ClientBoundaryOptions = {
  projectRoot: string;
  /** Other checkouts whose node_modules the build may read (the boundary fixtures alias this repository's packages). */
  dependencyRoots?: string[];
};

/** Shared by browser builders; keep backend and private configuration out of emitted assets. */
export function createClientBoundaryPolicy(options: ClientBoundaryOptions) {
  const logicalRoot = resolve(options.projectRoot);
  const root = realpathSync(logicalRoot);
  const roots = [...new Set([logicalRoot, root])];
  const dependencyRoots = [
    ...new Set(
      (options.dependencyRoots ?? []).flatMap((base) => {
        const logical = resolve(base);
        return [logical, realpathSync(logical)];
      }),
    ),
  ];
  const serverRoots = roots.flatMap((base) =>
    ["src", "packages/server-only"].flatMap((path) => {
      const file = resolve(base, path);
      return [file, canonicalFilesystemPath(file)];
    }),
  );
  const toolingRoots = roots.flatMap((base) =>
    ["scripts", "cli", "web/build"].flatMap((path) => {
      const file = resolve(base, path);
      return [file, canonicalFilesystemPath(file)];
    }),
  );
  const builtins = new Set(
    builtinModules.flatMap((name) => [name, `node:${name}`]),
  );
  const clean = (id: string) =>
    id.replace(/[?#].*$/, "").replace(/^\/\@fs\//, "/");
  const below = (base: string, id: string) => {
    const path = relative(base, id);
    return path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path)
      ? path
      : undefined;
  };
  // Only the part inside the project counts: a worktree under .claude/worktrees is fine.
  // A declared dependency root counts the same way, but only for its node_modules.
  const insideRoot = (id: string) => {
    if (!isAbsolute(id)) return id;
    for (const base of roots) {
      const path = below(base, id);
      if (path !== undefined) return path;
    }
    for (const base of dependencyRoots) {
      const path = below(base, id);
      if (path !== undefined && /^node_modules[/\\]/.test(path)) return path;
    }
    return id;
  };
  const privatePath = (id: string) =>
    insideRoot(id)
      .split(/[/\\]/)
      .some(
        (part) =>
          part.toLowerCase() === OLD_HOME_DIR ||
          /^(?:\.env(?:\..*)?|\.dev\.vars(?:\..*)?|\.git|\.ssh|\.deco-chat|\.wrangler|\.api-types|\.claude|\.codex|\.cursor|\.cache|\.vercel|\.netlify)$/i.test(
            part,
          ),
      );
  const serverFile = (id: string) => /\.server\.[cm]?[jt]sx?$/.test(id);
  const within = (file: string, directory: string) => {
    const path = relative(directory, file);
    return (
      path === "" ||
      (path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path))
    );
  };
  // The server/ directory convention belongs to this project. Dependencies can
  // legitimately publish browser-safe helpers under their own server/ directory.
  const serverDirectory = (id: string) => {
    const base = roots.find((directory) => within(id, directory));
    if (!base) return false;
    const path = relative(base, id);
    return (
      !/(?:^|[/\\])node_modules[/\\]/.test(path) &&
      /(?:^|[/\\])server[/\\]/.test(path)
    );
  };
  const toolingFile = (id: string) => {
    if (toolingRoots.some((directory) => within(id, directory))) return true;
    const base = roots.find((directory) => within(id, directory));
    if (!base) return false;
    const path = relative(base, id).replaceAll("\\", "/");
    if (/(?:^|\/)node_modules\//.test(path)) return false;
    return (
      toolingRoots.some((directory) => within(id, directory)) ||
      /(?:^|\/)(?:vite|svelte|tailwind|postcss)\.config\.[^/]+$/.test(path) ||
      /(?:^|\/)tsconfig[^/]*\.json$/.test(path) ||
      /^(?:wrangler[^/]*\.(?:jsonc?|toml)|package\.json|bun\.lockb?|components\.json|AGENTS\.md)$/.test(
        path,
      )
    );
  };
  const reason = (source: string): string | undefined => {
    const id = clean(source);
    if (id === "server-only" || id.startsWith("server-only/"))
      return "a server-only marker";
    if (builtins.has(id) || /^(?:node|cloudflare|workerd):/.test(id))
      return "a server runtime module";
    // Check unresolved IDs too, including modules another plugin declares external.
    if (privatePath(id)) return "private configuration or credential metadata";
    if (/\.(?:pem|key)$/i.test(id)) return "private key material";
    if (serverFile(id)) return "a server-only file";
    if (!isAbsolute(id)) return;
    // Check real paths too: an alias or symlink must not hide a backend module.
    const file = canonicalFilesystemPath(id);
    if (privatePath(file))
      return "private configuration or credential metadata";
    if (/\.(?:pem|key)$/i.test(file)) return "private key material";
    if (
      serverRoots.some(
        (directory) => within(file, directory) || within(id, directory),
      )
    )
      return "backend code";
    if (toolingFile(id) || toolingFile(file))
      return "build tooling or project configuration";
    if (serverFile(file) || serverDirectory(file) || serverDirectory(id))
      return "a server-only file";
  };
  function assertClient(id: string, importer?: string) {
    const why =
      reason(id) ??
      (id.startsWith(".") && importer && isAbsolute(clean(importer))
        ? reason(resolve(dirname(clean(importer)), clean(id)))
        : undefined);
    if (why)
      throw new Error(
        `[client-boundary] Browser code cannot import ${why}: ${id}${importer ? ` (from ${importer})` : ""}. Move browser-safe values and contracts to shared/; use import type for backend types.`,
      );
  }
  return { reason, assertClient };
}

/** Backend code is not a browser dependency. Check every module in Vite's graph, including dependencies. */
export function clientBoundary(options: ClientBoundaryOptions): Plugin {
  const { assertClient } = createClientBoundaryPolicy(options);
  let publicDir = "";
  return {
    name: "deco-chat-client-boundary",
    enforce: "pre",
    applyToEnvironment(environment) {
      return environment.config.consumer === "client";
    },
    configResolved(config) {
      publicDir = config.publicDir;
      // Vite's CSS @import/url() resolvers read outside the module graph and
      // capture this alias array before configResolved. Protect existing aliases
      // and the fallback IN PLACE; replacing the array leaves those reads open.
      const protect = (original?: ResolverFunction): ResolverFunction => {
        const guarded = async function (
          this: ThisParameterType<ResolverFunction>,
          ...[source, importer, resolveOptions]: Parameters<ResolverFunction>
        ) {
          // Alias arrays are shared with Vite's SSR dependency optimizer. Node
          // modules there are server dependencies, not browser dependencies.
          // Unknown contexts keep the browser policy (fail closed).
          const environment: unknown = Reflect.get(this, "environment");
          const server =
            environment !== null &&
            typeof environment === "object" &&
            "config" in environment &&
            environment.config !== null &&
            typeof environment.config === "object" &&
            "consumer" in environment.config &&
            environment.config.consumer === "server";
          if (!server) assertClient(source, importer);
          const result = original
            ? await original.call(this, source, importer, resolveOptions)
            : await this.resolve(source, importer, {
                ...resolveOptions,
                skipSelf: true,
              });
          if (!server && result)
            assertClient(
              typeof result === "string" ? result : result.id,
              importer,
            );
          return result;
        };
        // Vite 8.3.8 accepts/awaits async alias resolvers, but its exported alias
        // type omits Rolldown's async wrapper. Real CSS/Tailwind builds cover
        // this SDK-only mismatch; an upstream type fix makes this directive fail.
        // @ts-expect-error Async resolver return is supported by Vite's runtime.
        return guarded;
      };
      for (const alias of config.resolve.alias)
        alias.customResolver = protect(
          typeof alias.customResolver === "function"
            ? alias.customResolver
            : alias.customResolver?.resolveId,
        );
      config.resolve.alias.push({
        find: /^/,
        replacement: "",
        customResolver: protect(),
      });
    },
    async buildStart() {
      // Public URLs short-circuit CSS resolution. A public symlink must not
      // expose a protected target through that path or through static copying.
      const visited = new Set<string>();
      const inspect = async (directory: string): Promise<void> => {
        assertClient(directory);
        const real = realpathSync(directory);
        if (visited.has(real)) return;
        visited.add(real);
        for (const entry of await readdir(directory, { withFileTypes: true })) {
          const path = resolve(directory, entry.name);
          assertClient(path);
          if (
            entry.isDirectory() ||
            (entry.isSymbolicLink() && (await stat(path)).isDirectory())
          )
            await inspect(path);
        }
      };
      if (publicDir) {
        try {
          await stat(publicDir);
        } catch (error) {
          if (
            error instanceof Error &&
            "code" in error &&
            error.code === "ENOENT"
          )
            return;
          throw error;
        }
        await inspect(publicDir);
      }
    },
    async resolveId(source, importer, resolveOptions) {
      assertClient(source, importer);
      if (source.startsWith("\0")) return;
      const result = await this.resolve(source, importer, {
        ...resolveOptions,
        skipSelf: true,
      });
      if (result) assertClient(result.id, importer);
      return result;
    },
    load(id) {
      assertClient(id);
      return null;
    },
    // Includes dependencies declared external by another plugin, which can bypass resolveId.
    generateBundle() {
      for (const id of this.getModuleIds()) {
        assertClient(id);
        const info = this.getModuleInfo(id);
        for (const imported of [
          ...(info?.importedIds ?? []),
          ...(info?.dynamicallyImportedIds ?? []),
        ])
          assertClient(imported, id);
      }
    },
  };
}

export const projectRoot = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../..",
);
