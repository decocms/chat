<script lang="ts" module>
  /** A microphone that needs no permission: a tone that rises and falls as words do. */
  let context: AudioContext | undefined;
  async function voice() {
    context ??= new AudioContext();
    await context.resume();
    const rate = context.sampleRate,
      sound = context.createBuffer(1, rate * 10, rate),
      data = sound.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const t = i / rate,
        syllable = Math.abs(Math.sin(t * 9)) ** 1.5,
        phrase = 0.15 + 0.85 * Math.abs(Math.sin(t * 1.3)),
        quiet = t % 3.1 > 2.5 ? 0.01 : 1;
      data[i] =
        Math.sin(t * 2 * Math.PI * 190) * 0.4 * syllable * phrase * quiet;
    }
    const source = context.createBufferSource(),
      out = context.createMediaStreamDestination();
    source.buffer = sound;
    source.loop = true;
    source.connect(out);
    source.start();
    return out.stream;
  }
</script>

<script lang="ts">
  import Chat from "../../features/chat/Chat.svelte";
  import Composer from "../../features/composer/Composer.svelte";
  import { createComposerDrafts } from "../../features/composer/drafts";
  import { chatActions, chatBridge, galleryPage, noop } from "./fixture";
  import { NAMES, voiceRoom } from "./voice";
  // Voice messages in the real chat, in each state, over the real composer with a microphone of the page
  // (`dev/gallery.html?probe=voice&theme=dark&lang=en`). The messages have no sound here: a play says that it failed,
  // unless the server of the page answers `/api/books/sala/files/<id>`.
  // Here, not with the module: the other pages of the gallery load this file too, and keep their own devices.
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: voice },
  });
  const page = galleryPage();
  const { room, messages } = voiceRoom();
  const vb = chatBridge(page, NAMES);
  const actions = chatActions();
  const drafts = createComposerDrafts();
  const never = () => new Promise<never>(noop);
  const refuse = async () => ({ ok: false as const, error: "failed" });
</script>

<div class="bg-background">
  <main class="mx-auto flex min-h-dvh max-w-3xl flex-col">
    <Chat
      {room}
      thread="main"
      list={messages}
      {vb}
      {actions}
      onloadolder={noop}
      rum={false}
    />
    <Composer
      {room}
      thread="main"
      {vb}
      {drafts}
      navigate={noop}
      upload={never}
      speechFactory={null}
      request={refuse}
    />
  </main>
</div>
