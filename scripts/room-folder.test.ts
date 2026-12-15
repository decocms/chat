// The folder where the runner opens a room's agent (cli/roomFolder.ts): a repo linked to the room by .deco-chat wins
// over the empty folder the runner saved before, a folder the person chose in the app wins over both, and a folder typed
// in the app is checked before the runner links it.
import { expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  bareFolder,
  checkFolder,
  claudeProjectDir,
  claudeProjectKey,
  folderSuggestions,
  linkedFolders,
  roomLead,
  parseRoomLink,
  resolveRoomFolder,
} from "../cli/roomFolder";

const ROOM = "roomaaaaaaaa";
const OTHER = "roombbbbbbbb";

function home() {
  const h = realpathSync(mkdtempSync(join(tmpdir(), "room-folder-")));
  const projects = join(h, "Projects");
  mkdirSync(projects);
  return { h, projects };
}
const folder = (
  path: string,
  o: { room?: string; repo?: boolean; file?: boolean } = {},
) => {
  mkdirSync(path, { recursive: true });
  if (o.room) writeFileSync(join(path, ".deco-chat"), `room_id=${o.room}\n`);
  if (o.repo) mkdirSync(join(path, ".git"));
  if (o.file) writeFileSync(join(path, "README.md"), "# x\n");
  return path;
};

test("parseRoomLink reads the room id of a .deco-chat file", () => {
  expect(parseRoomLink(`room_id=${ROOM}\n`)).toBe(ROOM);
  expect(parseRoomLink("# comment\nroom_id=abc123\n")).toBe("abc123");
  expect(parseRoomLink("nothing")).toBeUndefined();
});

test("nothing saved and nothing linked: ~/Projects/<slug>, new until it exists", () => {
  const { projects } = home();
  const slug = join(projects, "minha-sala");
  expect(resolveRoomFolder({ room: ROOM, projects, slugFolder: slug })).toEqual(
    { folder: slug, how: "new" },
  );
  folder(slug, { room: ROOM });
  expect(resolveRoomFolder({ room: ROOM, projects, slugFolder: slug })).toEqual(
    { folder: slug, how: "slug" },
  );
});

test("a repo linked later wins over the saved slug folder (the bug)", () => {
  const { projects } = home();
  const slug = folder(join(projects, "minha-sala"), { room: ROOM });
  const repo = folder(join(projects, "org", "meu-repo"), {
    room: ROOM,
    repo: true,
    file: true,
  });
  expect(
    resolveRoomFolder({ room: ROOM, projects, slugFolder: slug, saved: slug }),
  ).toEqual({ folder: repo, how: "linked" });
  // Once saved, the repo stays (a linked repo is never replaced by a search).
  expect(
    resolveRoomFolder({ room: ROOM, projects, slugFolder: slug, saved: repo }),
  ).toEqual({ folder: repo, how: "used" });
});

test("(d) a linked repo replaces a saved folder that no longer exists; a saved folder with work stays", () => {
  const { projects } = home();
  const slug = join(projects, "minha-sala");
  const repo = folder(join(projects, "meu-repo"), { room: ROOM, repo: true });
  expect(
    resolveRoomFolder({
      room: ROOM,
      projects,
      slugFolder: slug,
      saved: join(projects, "gone"),
    }),
  ).toEqual({
    folder: repo,
    how: "linked",
  });
  const notes = folder(join(projects, "notas"), { file: true });
  expect(
    resolveRoomFolder({ room: ROOM, projects, slugFolder: slug, saved: notes }),
  ).toEqual({ folder: notes, how: "used" });
});

test("a saved folder with no rival stays; the slug folder with no repo is reported as slug", () => {
  const { projects } = home();
  const slug = folder(join(projects, "minha-sala"), { room: ROOM, file: true });
  expect(
    resolveRoomFolder({ room: ROOM, projects, slugFolder: slug, saved: slug }),
  ).toEqual({ folder: slug, how: "slug" });
  const work = folder(join(projects, "trabalho"), { room: ROOM, file: true });
  expect(
    resolveRoomFolder({ room: ROOM, projects, slugFolder: slug, saved: work }),
  ).toEqual({ folder: work, how: "used" });
});

test("a folder the person chose wins over a linked repo, while it exists", () => {
  const { projects } = home();
  const slug = join(projects, "minha-sala");
  const repo = folder(join(projects, "meu-repo"), { room: ROOM, repo: true });
  const chosen = folder(join(projects, "outro"), { file: true });
  expect(
    resolveRoomFolder({
      room: ROOM,
      projects,
      slugFolder: slug,
      saved: chosen,
      chosen: true,
    }),
  ).toEqual({
    folder: chosen,
    how: "used",
  });
  expect(
    resolveRoomFolder({
      room: ROOM,
      projects,
      slugFolder: slug,
      saved: join(projects, "gone"),
      chosen: true,
    }),
  ).toEqual({
    folder: repo,
    how: "linked",
  });
});

test("linked folders: two levels down, other rooms and hidden folders skipped; bare folders hold only the link", () => {
  const { projects } = home();
  const a = folder(join(projects, "a"), { room: ROOM });
  const b = folder(join(projects, "org", "b"), { room: ROOM, repo: true });
  folder(join(projects, "org", "deep", "c"), { room: ROOM });
  folder(join(projects, ".hidden"), { room: ROOM });
  folder(join(projects, "other"), { room: OTHER });
  expect(linkedFolders(projects, ROOM).sort()).toEqual([a, b].sort());
  expect(bareFolder(a)).toBe(true);
  expect(bareFolder(b)).toBe(false);
});

test("checkFolder: absolute after ~, exists, a folder, inside home, not home, not another room's", () => {
  const { h, projects } = home();
  const repo = folder(join(projects, "meu-repo"), { repo: true });
  writeFileSync(join(projects, "file.txt"), "x");
  folder(join(projects, "taken"), { room: OTHER });
  folder(join(projects, "mine"), { room: ROOM });
  expect(checkFolder("~/Projects/meu-repo", h, ROOM)).toEqual({ folder: repo });
  expect(checkFolder(`  ${repo}/  `, h, ROOM)).toEqual({ folder: repo });
  expect(checkFolder("Projects/meu-repo", h, ROOM)).toEqual({
    error: "absolute",
  });
  expect(checkFolder("", h, ROOM)).toEqual({ error: "absolute" });
  expect(checkFolder("~/Projects/missing", h, ROOM)).toEqual({
    error: "missing",
  });
  expect(checkFolder("~/Projects/file.txt", h, ROOM)).toEqual({
    error: "notDir",
  });
  expect(checkFolder("~", h, ROOM)).toEqual({ error: "home" });
  expect(checkFolder(`${h}/Projects/..`, h, ROOM)).toEqual({ error: "home" });
  expect(checkFolder(tmpdir(), h, ROOM)).toEqual({ error: "outside" });
  expect(checkFolder("~/Projects/taken", h, ROOM)).toEqual({
    error: "otherRoom",
  });
  expect(checkFolder("~/Projects/mine", h, ROOM)).toEqual({
    folder: join(projects, "mine"),
  });
  // A link inside home that points outside it is judged by its real path.
  symlinkSync(tmpdir(), join(h, "out"));
  expect(checkFolder("~/out", h, ROOM)).toEqual({ error: "outside" });
});

test("suggestions: linked folders first, then conductor repos; never the current one or another room's", () => {
  const { h, projects } = home();
  const slug = folder(join(projects, "minha-sala"), { room: ROOM });
  const repo = folder(join(projects, "meu-repo"), { room: ROOM, repo: true });
  const conductor = join(h, "conductor", "workspaces");
  const ws = folder(join(conductor, "meu-repo", "lisboa"), { repo: true });
  folder(join(conductor, "meu-repo", "porto"), { repo: true, room: OTHER });
  folder(join(conductor, "meu-repo", "notes"));
  const top = folder(join(conductor, "solo"), { repo: true });
  const got = folderSuggestions({
    room: ROOM,
    projects,
    conductor,
    current: slug,
  });
  expect(got[0]).toBe(repo);
  expect(got.slice(1).sort()).toEqual([ws, top].sort());
  expect(
    folderSuggestions({
      room: ROOM,
      projects,
      conductor,
      current: repo,
      max: 1,
    }),
  ).toHaveLength(1);
  expect(
    folderSuggestions({
      room: ROOM,
      projects,
      conductor: join(h, "none"),
      current: repo,
    }),
  ).toEqual([]);
});

test("claudeProjectDir: every character that is not a letter or a digit becomes -", () => {
  expect(claudeProjectDir("/Users/me/.t3/repo_x")).toBe("-Users-me--t3-repo-x");
});

test("claudeProjectKey: Windows keys use forward slashes, as Claude Code writes them; elsewhere the path as is", () => {
  expect(claudeProjectKey("C:\\Users\\me\\Projects\\billing", "win32")).toBe(
    "C:/Users/me/Projects/billing",
  );
  expect(claudeProjectKey("/Users/me/Projects/billing", "darwin")).toBe(
    "/Users/me/Projects/billing",
  );
});

test("(a) a saved folder with work stays, even with three linked clones of a repo that tracks .deco-chat", () => {
  const { projects } = home();
  const slug = join(projects, "minha-sala");
  const parent = folder(join(projects, "produto"), { room: ROOM, file: true });
  for (const name of ["clone-a", "clone-b", "clone-c"])
    folder(join(parent, name), { room: ROOM, repo: true, file: true });
  expect(
    resolveRoomFolder({
      room: ROOM,
      projects,
      slugFolder: slug,
      saved: parent,
    }),
  ).toEqual({ folder: parent, how: "used" });
});

test("(b) a saved slug or bare folder moves to the one linked repo", () => {
  const { projects } = home();
  const slug = folder(join(projects, "minha-sala"), { room: ROOM });
  const repo = folder(join(projects, "org", "meu-repo"), {
    room: ROOM,
    repo: true,
  });
  expect(
    resolveRoomFolder({ room: ROOM, projects, slugFolder: slug, saved: slug }),
  ).toEqual({ folder: repo, how: "linked" });
  const bare = folder(join(projects, "antiga"), { room: ROOM });
  expect(
    resolveRoomFolder({ room: ROOM, projects, slugFolder: slug, saved: bare }),
  ).toEqual({ folder: repo, how: "linked" });
});

test("(c) a saved slug folder with two linked repos stays slug, and both repos are suggested", () => {
  const { h, projects } = home();
  const slug = folder(join(projects, "minha-sala"), { room: ROOM });
  const one = folder(join(projects, "repo-um"), { room: ROOM, repo: true });
  const two = folder(join(projects, "repo-dois"), { room: ROOM, repo: true });
  for (let i = 0; i < 3; i++)
    expect(
      resolveRoomFolder({
        room: ROOM,
        projects,
        slugFolder: slug,
        saved: slug,
      }),
    ).toEqual({ folder: slug, how: "slug" });
  expect(
    folderSuggestions({
      room: ROOM,
      projects,
      conductor: join(h, "none"),
      current: slug,
    }),
  ).toEqual([two, one].sort());
  // Nothing saved yet: no guess either.
  expect(resolveRoomFolder({ room: ROOM, projects, slugFolder: slug })).toEqual(
    {
      folder: slug,
      how: "slug",
    },
  );
});

test("(d) a saved folder that no longer exists moves to the one linked folder, repo or not", () => {
  const { projects } = home();
  const slug = join(projects, "minha-sala");
  const notes = folder(join(projects, "notas"), { room: ROOM, file: true });
  expect(
    resolveRoomFolder({
      room: ROOM,
      projects,
      slugFolder: slug,
      saved: join(projects, "gone"),
    }),
  ).toEqual({ folder: notes, how: "linked" });
});

test("the listen prompt starts with the room's name, one clean line, or nothing without a name", () => {
  expect(roomLead("Produto", "f94aedb83899")).toBe("Sala Produto (f94aedb83899): ");
  expect(roomLead('a `b`\n"c"\tdrop', "r1")).toBe("Sala a b c drop (r1): ");
  expect(roomLead("x".repeat(60), "r1")).toBe(`Sala ${"x".repeat(40)} (r1): `);
  expect(roomLead("  \n ", "r1")).toBe("");
  expect(roomLead(undefined, "r1")).toBe("");
});
