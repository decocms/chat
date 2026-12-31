/** The call's screens (web/features/call) without a browser: what the stage, the bar, the sidebar's panel and the hold
 *  music show in each state of a call. */
import type { BunPlugin } from "bun";
import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compile, compileModule } from "svelte/compiler";
import { readable } from "svelte/store";
import { recorderEmail } from "../shared/call";
import type { CallPeer, Room } from "../shared/room";
import type { HoldMusic, HoldMusicView } from "../web/features/call/holdMusic";
import type {
  CallDevices,
  CallSession,
  CallView,
} from "../web/features/call/session";

// The components as the server draws them. A bundle of its own: `bun test` compiles our `.svelte.ts` modules for the
// browser (scripts/svelte-modules.ts), and a component drawn to HTML needs them all from one build.
const web = `${import.meta.dir}/../web/features/call`;
const COMPONENTS = [
  "CallStage",
  "CallControls",
  "CallPanel",
  "CallSidebarRow",
  "HoldMusicCard",
] as const;
const server: BunPlugin = {
  name: "svelte on the server",
  setup(build) {
    build.onResolve({ filter: /^call-components$/ }, () => ({
      path: "call-components",
      namespace: "entry",
    }));
    build.onLoad({ filter: /.*/, namespace: "entry" }, () => ({
      contents: [
        ...COMPONENTS.map(
          (one) => `export { default as ${one} } from "${web}/${one}.svelte";`,
        ),
        `export { render } from "svelte/server";`,
      ].join("\n"),
      resolveDir: import.meta.dir,
      loader: "js",
    }));
    build.onLoad({ filter: /\.svelte$/ }, async ({ path }) => ({
      contents: compile(await Bun.file(path).text(), {
        filename: path,
        generate: "server",
      }).js.code,
      loader: "ts",
    }));
    build.onLoad({ filter: /\.svelte\.[jt]s$/ }, async ({ path }) => ({
      contents: compileModule(
        new Bun.Transpiler({ loader: "ts" }).transformSync(
          await Bun.file(path).text(),
        ),
        { filename: path, generate: "server" },
      ).js.code,
      loader: "js",
    }));
    // Vite's addresses of a file (the icons, the call's wasm).
    build.onResolve({ filter: /\?(url|no-inline)$/ }, ({ path }) => ({
      path,
      namespace: "address",
    }));
    build.onLoad({ filter: /.*/, namespace: "address" }, () => ({
      contents: `export default "file"`,
      loader: "js",
    }));
  },
};
const out = await mkdtemp(join(tmpdir(), "call-stage-"));
afterAll(() => rm(out, { recursive: true, force: true }));
await Bun.build({
  entrypoints: ["call-components"],
  outdir: out,
  target: "bun",
  conditions: ["svelte"],
  plugins: [server],
  naming: "[name].mjs",
  throw: true,
});
type Drawn = { body: string };
type Kit = Record<(typeof COMPONENTS)[number], unknown> & {
  render(component: unknown, options: { props: object }): Drawn;
};
const {
  CallStage,
  CallControls,
  CallPanel,
  CallSidebarRow,
  HoldMusicCard,
  render,
} = (await import(join(out, "call-components.mjs"))) as Kit;

const ME = "ana@example.com",
  BRUNO = "bruno@example.com",
  CARLA = "carla@example.com";
const peer = (email: string, more: Partial<CallPeer> = {}): CallPeer => ({
  email,
  session: email,
  tracks: ["mic"],
  ...more,
});
const recorder = peer(recorderEmail("test"), { tracks: [] });
const t = (text: string, vars?: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, key) => String(vars?.[key] ?? ""));
const name = (email: string) => email.split("@")[0] ?? "";
const view = (more: Partial<CallView> = {}): CallView => ({
  phase: "in",
  muted: false,
  sharing: false,
  screens: {},
  cams: {},
  camera: false,
  ownCam: null,
  watching: "",
  speaking: [],
  own: null,
  error: "",
  limit: false,
  notice: "",
  silenced: [],
  others: 1,
  ...more,
});
const session = (state: CallView) =>
  ({
    state: readable(state),
    devices: readable<CallDevices>({
      inputs: [],
      outputs: [],
      mic: "",
      speaker: "",
      output: false,
    }),
    micLevel: readable(0),
    hearingMe: readable(false),
  }) as unknown as CallSession;
const song = {
  slug: "vai-com-deus-admin",
  title: "Vai com Deus, Admin",
  artist: "lnjaine",
  duration: 268,
  hue: 24,
};
const music = (more: Partial<HoldMusicView> = {}) =>
  ({
    state: readable<HoldMusicView>({
      song: null,
      playing: false,
      waiting: false,
      off: false,
      ...more,
    }),
  }) as unknown as HoldMusic;

/** The markup alone: no comments of the renderer, no generated ids. */
const clean = (html: string) =>
  html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\b(bits-)?s?\d+(-\w+)?(?=")/g, "ID");
type StageCase = {
  call?: Partial<CallView>;
  peers?: CallPeer[];
  room?: Partial<Room>;
  props?: Record<string, unknown>;
};
const stage = ({ call, peers, room, props }: StageCase = {}) =>
  clean(
    render(CallStage, {
      props: {
        room: {
          me: ME,
          names: { [ME]: "Ana Lima", [BRUNO]: "Bruno Reis" },
          handles: {},
          book: { title: "Produto" },
          callRecorded: true,
          call: peers ?? [peer(ME), peer(BRUNO)],
          ...room,
        } as unknown as Room,
        call: session(view(call)),
        send: () => true,
        open: () => {},
        avatar: () => null,
        fill: true,
        music: music({ waiting: true }),
        t,
        ...props,
      },
    }).body,
  );
const has = (html: string, ...marks: string[]) =>
  marks.filter((mark) => html.includes(mark));
const RECORDING = [
  "data-call-recording",
  "data-call-consent-declined",
  "data-call-consent-waiting",
  "data-call-norecord",
  "data-call-unrecorded",
];
const dm = (yes: string[], no: string[] = []) =>
  ({
    book: { title: "Produto", dm: true },
    consent: { yes, no },
  }) as unknown as Partial<Room>;

test("the stage shows only in the call, and the bar only out of it", () => {
  const MARKS = ["data-call-stage", "data-call-bar"];
  expect(has(stage(), ...MARKS)).toEqual(["data-call-stage"]);
  expect(has(stage({ call: { phase: "joining" } }), ...MARKS)).toEqual([
    "data-call-stage",
  ]);
  expect(has(stage({ props: { staged: false } }), ...MARKS)).toEqual([]);
  const bar = stage({ call: { phase: "idle" } });
  expect(has(bar, ...MARKS)).toEqual(["data-call-bar"]);
  expect(bar).toContain("Na call · 2");
  expect(
    has(stage({ call: { phase: "idle" }, peers: [recorder] }), ...MARKS),
  ).toEqual([]);
});

test("the recorder is a mark and not a person", () => {
  const html = stage({ peers: [peer(ME), peer(BRUNO), recorder] });
  expect(html.match(/data-call-tile\b/g)?.length).toBe(2);
  expect(has(html, ...RECORDING)).toEqual(["data-call-recording"]);
});

test("a DM's call says what its recording waits for", () => {
  const ask = stage({ room: dm([BRUNO]) });
  expect(has(ask, ...RECORDING)).toEqual([]);
  expect(ask).toContain('data-call-consent=""');
  const marks = (room: Partial<Room>, peers?: CallPeer[]) =>
    has(stage({ room, peers }), ...RECORDING);
  expect(marks(dm([ME]))).toEqual(["data-call-consent-waiting"]);
  expect(marks(dm([ME], [BRUNO]))).toEqual(["data-call-consent-declined"]);
  // Both said yes, and the recorder has some seconds to come.
  expect(marks(dm([ME, BRUNO]))).toEqual([]);
  expect(marks(dm([]), [peer(ME), peer(BRUNO), recorder])).toEqual([
    "data-call-recording",
  ]);
  expect(marks({ noRecord: true } as Partial<Room>)).toEqual([
    "data-call-norecord",
  ]);
  expect(marks({ noRecord: true } as Partial<Room>, [peer(ME)])).toEqual([]);
});

test("a tile says who speaks, whose microphone is off and who I silenced", () => {
  const html = stage({
    call: { speaking: [BRUNO], silenced: [CARLA], muted: true, others: 2 },
    peers: [peer(ME), peer(BRUNO), peer(CARLA, { tracks: ["mic", "screen"] })],
  });
  const [me = "", bruno = "", carla = ""] = html
    .split(/(?=<button[^>]*data-call-tile)/)
    .slice(1);
  expect(me).toContain('aria-label="Destacar Ana"');
  expect(has(me, "data-speaking", "data-call-muted")).toEqual([
    "data-call-muted",
  ]);
  expect(has(bruno, "data-speaking", "data-call-muted")).toEqual([
    "data-speaking",
  ]);
  expect(carla).toContain("data-call-silenced");
});

test("a shared screen takes the stage", () => {
  const screen = {} as MediaStream;
  const html = stage({
    call: { screens: { [BRUNO]: screen } },
    peers: [peer(ME), peer(BRUNO, { tracks: ["mic", "screen"] })],
  });
  expect(html).toContain('aria-label="Tela de Bruno"');
  expect(html).toContain('aria-label="Ver a tela de Bruno"');
  expect(html.match(/aria-pressed="true"/g)?.length).toBeGreaterThan(0);
  expect(stage({ call: { own: screen, sharing: true } })).toContain(
    'aria-label="Sua tela, como os outros veem"',
  );
});

test("alone, the hold music; with the month's limit spent, the Google Meet", () => {
  const MARKS = ["data-hold-music=", "data-call-limit"];
  expect(has(stage(), ...MARKS)).toEqual([]);
  expect(
    has(stage({ call: { others: 0 }, peers: [peer(ME)] }), ...MARKS),
  ).toEqual(["data-hold-music="]);
  expect(has(stage({ call: { limit: true } }), ...MARKS)).toEqual([
    "data-call-limit",
  ]);
});

test("the controls wait for the call, and the chat's button is the desktop's", () => {
  const controls = (html: string) =>
    html.slice(html.indexOf("data-call-controls"));
  const joining = controls(stage({ call: { phase: "joining" } }));
  expect(joining.match(/ disabled/g)?.length).toBeGreaterThanOrEqual(4);
  expect(joining).not.toContain("data-call-chat");
  const live = controls(stage({ props: { chatHidden: true } }));
  expect(live).not.toMatch(/ disabled(=""|>| )/);
  expect(live).toContain('aria-label="Mostrar o chat"');
  expect(controls(stage({ call: { camera: true, muted: true } }))).toContain(
    'aria-label="Desligar a câmera"',
  );
});

test("the hold music's states", () => {
  const card = (more: Partial<HoldMusicView>, compact = false) =>
    clean(
      render(HoldMusicCard, { props: { music: music(more), compact, t } }).body,
    );
  expect(card({})).toBe("");
  expect(card({ off: true })).toContain('data-hold-music="off"');
  expect(card({ waiting: true })).toContain("Só você na call");
  const playing = card({ song, playing: true });
  expect(playing).toContain('data-hold-music="playing"');
  expect(playing).toContain("deco.records · lnjaine");
  expect(playing).toContain("data-hold-music-skip");
  expect(card({ song, playing: true }, true)).not.toContain("deco.records ·");
  const blocked = card({ song });
  expect(blocked).toContain('data-hold-music="blocked"');
  expect(blocked).toContain("data-hold-music-play");
});

test("the sidebar's panel and row, and the top bar's button", () => {
  const panel = (call: Partial<CallView>, hold = music()) =>
    clean(
      render(CallPanel, {
        props: {
          call: session(view(call)),
          title: "Call",
          onopen: () => {},
          oncamera: () => {},
          music: hold,
          t,
        },
      }).body,
    );
  expect(panel({ phase: "idle" })).toBe("");
  expect(panel({ phase: "joining" })).toContain("Conectando…");
  expect(panel({}, music({ song, playing: true }))).toContain(song.title);
  expect(panel({}, music({ song }))).not.toContain(song.title);
  const peers = [peer(ME), peer(BRUNO), recorder];
  const row = (phase: CallView["phase"]) =>
    clean(
      render(CallSidebarRow, {
        props: {
          call: session(view({ phase })),
          peers,
          avatar: () => null,
          name,
          t,
        },
      }).body,
    );
  expect(row("in")).toBe("");
  expect(row("idle")).toContain("Na call · 2");
  expect(row("idle")).toContain('title="ana, bruno"');
  const top = clean(
    render(CallControls, {
      props: {
        call: session(view({ phase: "idle" })),
        peers,
        name,
        onopen: () => {},
        t,
      },
    }).body,
  );
  expect(top).toContain("Entrar na call: ana, bruno");
});
