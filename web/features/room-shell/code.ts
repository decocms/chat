import { createDeferredModule } from "../deferred-view/module";
import { preloadedViews } from "../deferred-view/preloaded";

/** An open room's code: the chat, the composer, the document, the call. It is large, and the home draws no room. */
const loadRoomScene = () =>
  import("./RoomScene.svelte").then((module) => module.default);
type RoomSceneView = Awaited<ReturnType<typeof loadRoomScene>>;

/** The room's code for the life of the app. RoomShell asks for it with `ensure` and draws the loading room until then. */
export function createRoomCode(
  current: () => boolean,
  options: {
    load?: () => Promise<RoomSceneView>;
    onStale?: () => boolean;
  } = {},
) {
  const load = options.load ?? loadRoomScene;
  const scene = createDeferredModule(load, {
    current,
    ready: preloadedViews.get<RoomSceneView>("room"),
    onStale: options.onStale,
  });
  return {
    scene,
    /** Before a room opens (deferred-view/early.ts): a failure changes nothing, so the room that opens asks again. */
    early: () => load().then(() => scene.ensure()),
  };
}
export type RoomCode = ReturnType<typeof createRoomCode>;
