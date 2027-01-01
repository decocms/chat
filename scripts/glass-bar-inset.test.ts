// On a computer the chat scrolls under the glass top bar (RoomLayoutFrame). `scroll-padding-top` says how much of the
// chat the bar covers, and what the viewport measures from the chat's top starts under the bar. On a phone with the
// bottom bar, `scroll-padding-bottom` says the same of its foot (web/features/phone-bar/look.ts).
import { expect, test } from "bun:test";
import {
  coveredTop,
  createChatSurface,
} from "../web/features/chat-viewport/surface";

const box = (top: number, height: number) => ({
  top,
  height,
  bottom: top + height,
});

/** A chat at y 8, 600 px tall, with three 40 px messages; the bar covers its first `covered` px, the phone's its last
 *  `foot` px. */
function chat(covered: string, tops: number[], foot = "auto") {
  const rows = tops.map((top, index) => ({
    dataset: { chatMessage: String(index + 1) },
    isConnected: true,
    querySelector: () => null,
    getBoundingClientRect: () => box(top, 40),
  }));
  const element = {
    isConnected: true,
    clientHeight: 600,
    scrollHeight: 2000,
    scrollTop: 500,
    firstElementChild: null,
    ownerDocument: {
      defaultView: {
        getComputedStyle: () => ({
          scrollPaddingTop: covered,
          scrollPaddingBottom: foot,
        }),
      },
    },
    getClientRects: () => [1],
    getBoundingClientRect: () => box(8, 600),
    querySelectorAll: () => rows,
    querySelector: (selector: string) =>
      selector === "[data-unread-divider]"
        ? rows[1]
        : rows[Number(selector.match(/\d+/)?.[0]) - 1],
  } as unknown as HTMLElement;
  return { element, surface: createChatSurface(element) };
}

test("the bar covers nothing when the chat has no scroll padding", () => {
  const { element, surface } = chat("auto", [10, 70, 130]);
  expect(coveredTop(element)).toBe(0);
  expect(surface.anchor()).toEqual({ id: 1, offset: 2 });
  expect(surface.divider()).toBe(62);
});

test("a message under the bar is not the first one in view", () => {
  const { element, surface } = chat("52px", [10, 70, 130]);
  expect(coveredTop(element)).toBe(52);
  expect(surface.anchor()).toEqual({ id: 2, offset: 10 });
  expect(surface.offset(2)).toBe(10);
  expect(surface.divider()).toBe(10);
});

test("a message is centered in the part of the chat that you see", () => {
  // The part in view goes from 60 to 608: its middle is 334, a 40 px message's top is then 314.
  const { surface } = chat("52px", [314, 263, 400]);
  expect(surface.message(1)!.centered()).toBe(true);
  expect(surface.message(2)!.centered()).toBe(false);
});

test("what is under the phone's bottom bar is not in view", () => {
  // The chat goes to y 608, and the bar takes its last 80 px.
  expect(chat("auto", [10, 490, 560]).surface.anchor("last")?.id).toBe(3);
  const { surface } = chat("auto", [10, 490, 560], "80px");
  expect(surface.covered!()).toBe(80);
  expect(surface.anchor("last")?.id).toBe(2);
});

test("a message is centered over the phone's bottom bar", () => {
  // The part in view goes from 8 to 528: its middle is 268, a 40 px message's top is then 248.
  const { surface } = chat("auto", [248, 288, 400], "80px");
  expect(surface.message(1)!.centered()).toBe(true);
  expect(surface.message(2)!.centered()).toBe(false);
});
