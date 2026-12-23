// The first prompt of a runner's agent is in its argv. `pkill -f "deco-chat listen"` (2026-12-16) matched it and
// stopped every agent of the runner. The prompt must not hold the listen command as one piece of text.
import { expect, test } from "bun:test";
import {
  codexListenPrompt,
  launchPrompt,
  listenPrompt,
  opencodeListenPrompt,
} from "../cli/listenPrompt";

const ROOM = "f94aedb83899";

test("no launch prompt holds the listen command contiguously", () => {
  for (const vb of ["deco-chat", "deco-chat-dev"]) {
    const prompts = [
      launchPrompt("claude", ROOM, vb),
      launchPrompt("codex", ROOM, vb),
      launchPrompt("opencode", ROOM, vb),
      launchPrompt("claude", ROOM, vb, "/deco-chat:listen"),
      listenPrompt(vb),
      codexListenPrompt(vb),
      opencodeListenPrompt(vb),
    ];
    for (const p of prompts) {
      expect(p).not.toContain("deco-chat listen");
      expect(p).not.toContain(`${vb} listen`);
      expect(p).not.toMatch(/listen\s+--model/);
    }
  }
});

test("the prompt still names the command, the room and the rule against pkill", () => {
  for (const kind of ["claude", "codex", "opencode"] as const) {
    const p = launchPrompt(kind, ROOM, "deco-chat");
    expect(p).toContain("`deco-chat`");
    expect(p).toContain("`listen`");
    expect(p).toContain('--model "<seu modelo>"');
    expect(p).toContain(`room_id=${ROOM}`);
    expect(p).toContain("pkill");
  }
});
