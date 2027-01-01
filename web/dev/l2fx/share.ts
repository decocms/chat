import { createCallSession } from "../../features/call/session";
// The real call session and the real stage; fake connection, room and screen.
const w = window as any;
export function realCall(me: string, other: string) {
  const mode = new URLSearchParams(location.search).get("sfu") ?? "ok";
  w.RTCPeerConnection = class {
    connectionState = "connected"; localDescription = { sdp: "" }; closed = false; n = 0;
    addTransceiver() { return { mid: String(++this.n), sender: { getParameters: () => ({ encodings: [] }), replaceTrack: async () => {} } }; }
    createOffer = async () => ({ type: "offer", sdp: "" }); setLocalDescription = async () => {};
    async setRemoteDescription() { if (this.closed) throw new Error("closed"); }
    getStats = async () => []; close() { this.closed = true; }
  };
  w.__screens = [];
  const canvas = (text: string) => { const c = document.createElement("canvas"); c.width = 1280; c.height = 720; const x = c.getContext("2d")!; setInterval(() => { x.fillStyle = "#dfe7f2"; x.fillRect(0, 0, 1280, 720); x.fillStyle = "#223"; x.font = "60px sans-serif"; x.fillText(text, 80, 380); }, 100); return (c as any).captureStream(5) as MediaStream; };
  const md = { enumerateDevices: async () => [], addEventListener() {}, removeEventListener() {},
    getUserMedia: async () => new AudioContext().createMediaStreamDestination().stream,
    getDisplayMedia: () => new Promise((ok) => { w.__pick = () => { const s = canvas("Tela de teste"); const a = new AudioContext().createMediaStreamDestination().stream.getAudioTracks()[0]!; s.addTrack(a); w.__screens.push(s); ok(s); }; }) };
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: md });
  const taken = { sessionDescription: { type: "answer", sdp: "" } };
  const api: any = { join: async () => "s1", leave: async () => {}, close: async () => {}, answer: async () => {},
    tracks: async (_: string, b: any) => { const n = b.push?.[0]?.name ?? ""; if (!n.startsWith("screen") || mode === "ok") return taken; if (mode === "slow") return new Promise((ok) => (w.__sfu = () => ok(taken))); throw new Error("call tracks 500"); } };
  const call = createCallSession("sala", api, () => true, () => "main");
  w.__call = call;
  call.join(false, false);
  setTimeout(() => call.setPeers([{ email: me, session: "s1", tracks: [], muted: false }, { email: other, session: "s2", tracks: [], muted: false }] as any, me), 600);
  return call;
}
