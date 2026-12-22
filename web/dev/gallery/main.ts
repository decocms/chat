import { mount, unmount } from "svelte";
import Gallery from "./Gallery.svelte";
import RoomLayoutFixture from "./RoomLayoutFixture.svelte";
import CallFixture from "./CallFixture.svelte";
import AgentFootFixture from "./AgentFootFixture.svelte";
import SystemLinesFixture from "./SystemLinesFixture.svelte";
import SnackbarFixture from "./SnackbarFixture.svelte";
import TaskDoingFixture from "./TaskDoingFixture.svelte";
import ResumeFixture from "./ResumeFixture.svelte";
import RowEndSlotFixture from "./RowEndSlotFixture.svelte";

export function mountGallery(target: Element) {
  const probe = new URLSearchParams(location.search).get("probe");
  const instance = mount(
    probe === "room-layout"
      ? RoomLayoutFixture
      : probe === "call"
        ? CallFixture
        : probe === "agent-foot"
          ? AgentFootFixture
          : probe === "system-lines"
            ? SystemLinesFixture
            : probe === "snackbar"
              ? SnackbarFixture
              : probe === "task-doing"
                ? TaskDoingFixture
                : probe === "resume"
                  ? ResumeFixture
                  : probe === "row-end-slot"
                    ? RowEndSlotFixture
                    : Gallery,
    { target },
  );
  return () => unmount(instance);
}
