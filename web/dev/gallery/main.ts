import { mount, unmount } from "svelte";
import Gallery from "./Gallery.svelte";
import RoomLayoutFixture from "./RoomLayoutFixture.svelte";
import CallFixture from "./CallFixture.svelte";
import AgentFootFixture from "./AgentFootFixture.svelte";
import SystemLinesFixture from "./SystemLinesFixture.svelte";
import ComposerPropsFixture from "./ComposerPropsFixture.svelte";
import ComposerSlotFixture from "./ComposerSlotFixture.svelte";
import TaskDoingFixture from "./TaskDoingFixture.svelte";
import ResumeFixture from "./ResumeFixture.svelte";
import RowEndFixture from "./RowEndFixture.svelte";
import InboxPagesFixture from "./InboxPagesFixture.svelte";
import TriageFixture from "./TriageFixture.svelte";
import ChoicesRunFixture from "./ChoicesRunFixture.svelte";
import VoiceFixture from "./VoiceFixture.svelte";
import UpdateRowFixture from "./UpdateRowFixture.svelte";
import { setEnglish } from "../../features/application/copy";
import { EN } from "../../features/application/english";

setEnglish(EN);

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
            : probe === "composer-slot"
              ? ComposerSlotFixture
              : probe === "composer-props"
                ? ComposerPropsFixture
                : probe === "task-doing"
                  ? TaskDoingFixture
                  : probe === "resume"
                    ? ResumeFixture
                    : probe === "row-end"
                      ? RowEndFixture
                      : probe === "inbox-pages"
                        ? InboxPagesFixture
                        : probe === "triage"
                          ? TriageFixture
                          : probe === "choices-run"
                            ? ChoicesRunFixture
                            : probe === "voice"
                              ? VoiceFixture
                              : probe === "update-row"
                                ? UpdateRowFixture
                                : Gallery,
    { target },
  );
  return () => unmount(instance);
}
