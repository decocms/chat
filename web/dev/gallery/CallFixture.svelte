<script lang="ts">
  import { onDestroy } from "svelte";
  import { get, writable } from "svelte/store";
  import CallStage from "../../features/call/CallStage.svelte";
  import CallControls from "../../features/call/CallControls.svelte";
  import CallSidebarRow from "../../features/call/CallSidebarRow.svelte";
  import CallPanel from "../../features/call/CallPanel.svelte";
  import type { HoldMusic, HoldMusicView } from "../../features/call/holdMusic";
  import {
    denoiseOn,
    micCleanup,
    saveCleanup,
    callVolumes,
    type CallDevices,
    type CallSession,
    type CallView,
  } from "../../features/call/session";
  import {
    audioDevices,
    canChooseOutput,
    chosenDevice,
    storedDevice,
    storeDevice,
  } from "../../features/call/devices";
  import type { CallPeer, Room } from "../../../shared/room";
  import { recorderEmail } from "../../../shared/call";
  // The call's stage with no SFU: a fake session whose state comes from the URL, for screenshots and design
  // review (`dev/gallery.html?probe=call&n=4&speaking=1&muted=2&share=1&cam=1&recording=1&chat=1`). `stage=0`:
  // in the call with the stage closed (the sidebar's call panel opens it).
  const params = new URL(location.href).searchParams;
  const number = (key: string, fallback = 0) =>
    Number(params.get(key) ?? fallback) || fallback;
  const NAMES = [
    "Valls",
    "Ana Lima",
    "Bruno",
    "Carla",
    "Diego",
    "Elisa",
    "Fábio",
    "Gabi",
    "Hugo",
  ];
  const emails = NAMES.slice(0, Math.min(number("n", 2), NAMES.length)).map(
    (name) => `${name.split(" ")[0]?.toLowerCase()}@example.com`,
  );
  const me = emails[0] ?? "valls@example.com";
  /** A moving picture for a fake camera or screen. */
  function picture(label: string, width: number, height: number, hue: number) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    let frame = 0;
    const draw = () => {
      if (!ctx) return;
      ctx.fillStyle = `hsl(${hue} 30% 92%)`;
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = `hsl(${hue} 40% 40%)`;
      ctx.fillRect(0, 0, width, height * 0.08);
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = `hsl(${hue} 20% ${70 - i * 3}%)`;
        ctx.fillRect(
          width * 0.06,
          height * (0.16 + i * 0.09),
          width * (0.3 + ((i * 37) % 50) / 100),
          height * 0.04,
        );
      }
      ctx.fillStyle = "#222";
      ctx.font = `${Math.round(height * 0.06)}px sans-serif`;
      ctx.fillText(`${label} ${frame++ % 10}`, width * 0.06, height * 0.95);
    };
    draw();
    const timer = setInterval(draw, 500);
    timers.push(timer);
    return canvas.captureStream(4);
  }
  const timers: ReturnType<typeof setInterval>[] = [];
  onDestroy(() => timers.forEach(clearInterval));
  const share = params.get("share") === "1";
  const cam = number("cam");
  const muted = number("muted");
  const peers: CallPeer[] = emails.map((email, index) => ({
    email,
    session: `s${index}`,
    tracks: [
      "mic",
      ...(share && index === 1 ? ["screen"] : []),
      ...(index > 0 && index <= cam ? ["cam"] : []),
    ],
    // `muted=k`: the last k people have their microphone off (me among them when k reaches me).
    muted: index >= emails.length - muted,
  }));
  const room = {
    me,
    names: Object.fromEntries(
      emails.map((email, index) => [email, NAMES[index] ?? email]),
    ),
    call: [
      ...peers,
      ...(params.get("recording") === "1"
        ? [{ email: recorderEmail("fixture"), session: "rec", tracks: [] }]
        : []),
    ],
    callRecorded: true,
    handles: {},
    book: { title: "deco-chat-product" },
  } as unknown as Room;
  const store = writable<CallView>({
    phase: params.get("phase") === "idle" ? "idle" : "in",
    muted: peers[0]?.muted ?? false,
    sharing: false,
    screens:
      share && emails[1]
        ? { [emails[1]]: picture("screen", 1600, 900, 220) }
        : {},
    cams: Object.fromEntries(
      peers
        .filter((peer) => peer.tracks.includes("cam"))
        .map((peer, index) => [
          peer.email,
          picture(peer.email.split("@")[0] ?? "", 640, 360, 30 + index * 70),
        ]),
    ),
    camera: false,
    ownCam: null,
    watching: "",
    // `speaking=i`: the i-th person (1 = me) is speaking.
    speaking: emails.filter((_, index) => index + 1 === number("speaking")),
    own: null,
    error: "",
    limit: false,
    notice: "",
    // `silenced=i`: the i-th person is muted for me only.
    silenced: emails.filter((_, index) => index + 1 === number("silenced")),
    others: emails.length - 1,
  });
  // `music=playing|waiting|blocked|off`: the hold music of a person alone in the call, as it shows.
  const musicMode = params.get("music") ?? "";
  const musicView = writable<HoldMusicView>({
    song:
      musicMode === "playing" || musicMode === "blocked"
        ? {
            slug: "vai-com-deus-admin",
            title: "Vai com Deus, Admin",
            artist: "lnjaine",
            duration: 268.76,
            hue: 24,
          }
        : null,
    playing: musicMode === "playing",
    waiting: musicMode === "waiting",
    off: musicMode === "off",
  });
  const music: HoldMusic = {
    state: { subscribe: musicView.subscribe },
    toggle: () => musicView.update((view) => ({ ...view, off: !view.off })),
    skip() {},
    play: () => musicView.update((view) => ({ ...view, playing: true })),
    dispose() {},
  };
  const patch = (next: Partial<CallView>) =>
    store.update((view) => ({ ...view, ...next }));
  // The machine's own devices (a screenshot stubs enumerateDevices), and the choice in device storage, as the real
  // session reads them.
  const devices = writable<CallDevices>({
    inputs: [],
    outputs: [],
    mic: storedDevice("audioinput"),
    speaker: storedDevice("audiooutput"),
    output: canChooseOutput(),
  });
  async function refreshDevices() {
    const list =
      (await navigator.mediaDevices?.enumerateDevices().catch(() => [])) ?? [];
    const inputs = audioDevices(list, "audioinput"),
      outputs = audioDevices(list, "audiooutput");
    devices.set({
      inputs,
      outputs,
      output: canChooseOutput(),
      mic: chosenDevice(inputs, storedDevice("audioinput")),
      speaker: chosenDevice(outputs, storedDevice("audiooutput")),
    });
  }
  void refreshDevices();
  const hearingMe = writable(false);
  const call: CallSession = {
    state: { subscribe: store.subscribe },
    setPeers() {},
    join: () => patch({ phase: "in" }),
    leave: () => patch({ phase: "idle" }),
    toggleMute: () => store.update((view) => ({ ...view, muted: !view.muted })),
    toggleSilence: (email) =>
      store.update((view) => ({
        ...view,
        silenced: view.silenced.includes(email)
          ? view.silenced.filter((one) => one !== email)
          : [...view.silenced, email],
      })),
    toggleDenoise: async () => denoiseOn.update((on) => !on),
    setVolume: (email, volume) =>
      callVolumes.update((now) => ({ ...now, [email]: volume })),
    toggleCleanup: async (key) => {
      const now = get(micCleanup);
      saveCleanup({ ...now, [key]: !now[key] });
      return true;
    },
    devices: { subscribe: devices.subscribe },
    refreshDevices: () => void refreshDevices(),
    hearingMe: { subscribe: hearingMe.subscribe },
    toggleHearMe: () => hearingMe.update((on) => !on),
    // A voice at a normal level, so the meter shows.
    micLevel: { subscribe: writable(45).subscribe },
    chooseMic: async (id) => {
      storeDevice("audioinput", id);
      devices.update((value) => ({ ...value, mic: id }));
      return true;
    },
    chooseSpeaker: async (id) => {
      storeDevice("audiooutput", id);
      devices.update((value) => ({ ...value, speaker: id }));
      return true;
    },
    share: () => patch({ notice: "alone" }),
    stopShare: () => patch({ sharing: false }),
    startCamera: (stream) => patch({ camera: true, ownCam: stream }),
    stopCamera: () => patch({ camera: false, ownCam: null }),
    watch: (email) => patch({ watching: email }),
    dismissLimit: () => patch({ limit: false }),
  };
  let chatHidden = $state(params.get("chat") !== "1");
  let stageOpen = $state(params.get("stage") !== "0");
  let cameraOpen = $state(false);
  const t = (text: string, vars?: Record<string, string | number>) =>
    text.replace(/\{(\w+)\}/g, (_, key) => String(vars?.[key] ?? ""));
  const name = (email: string) =>
    (room.names?.[email] ?? email).split(" ")[0] ?? email;
  const phone = params.get("phone") === "1";
</script>

<div
  data-call-fixture
  class="flex h-screen w-screen gap-3 bg-background p-3 font-sans text-foreground"
>
  {#if !phone}<aside
      class="flex w-64 shrink-0 flex-col gap-3 rounded-xl bg-sidebar p-2"
    >
      <div data-fixture-row>
        <CallSidebarRow
          {call}
          peers={room.call}
          avatar={() => null}
          {name}
          t={(text, vars) =>
            text.replace(/\{(\w+)\}/g, (_, key) => String(vars?.[key] ?? ""))}
        />
      </div>
      <div data-fixture-rail class="flex w-12 flex-col items-center gap-2">
        <CallSidebarRow
          {call}
          peers={room.call}
          collapsed
          avatar={() => null}
          {name}
          t={(text, vars) =>
            text.replace(/\{(\w+)\}/g, (_, key) => String(vars?.[key] ?? ""))}
        />
      </div>
      <div data-fixture-top class="flex items-center gap-2">
        <CallControls
          {call}
          peers={room.call}
          {name}
          onopen={() => (stageOpen = true)}
          {t}
        /><CallControls
          {call}
          peers={[]}
          {name}
          onopen={() => (stageOpen = true)}
          t={(text) => text}
        />
      </div>
      <div data-fixture-panel-rail class="flex w-12 justify-center">
        <CallPanel
          {call}
          title="Call · 25/11 14:30"
          collapsed
          onopen={() => (stageOpen = true)}
          oncamera={() => (cameraOpen = true)}
          {t}
        />
      </div>
      <div data-fixture-panel class="mt-auto">
        <CallPanel
          {call}
          title="Call · 25/11 14:30"
          onopen={() => (stageOpen = true)}
          oncamera={() => (cameraOpen = true)}
          {music}
          {t}
        />
      </div>
    </aside>{/if}
  <div class="flex min-w-0 flex-1 flex-col">
    <CallStage
      {room}
      {call}
      send={() => true}
      open={() => {}}
      avatar={() => null}
      fill={!phone}
      chatHidden={phone ? undefined : chatHidden}
      onchat={() => (chatHidden = !chatHidden)}
      staged={stageOpen}
      bind:cameraOpen
      {music}
      {t}
    />
    {#if phone}<div class="flex-1 p-4 text-sm text-muted-foreground">
        Chat…
      </div>{/if}
  </div>
</div>
