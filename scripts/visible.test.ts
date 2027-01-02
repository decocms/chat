// Is an element on screen (web/lib/visible.ts), on an older iPhone too.
//   bun test scripts/visible.test.ts
import { afterEach, describe, expect, test } from "bun:test";
import { visible } from "../web/lib/visible";

describe("what is on screen", () => {
  const page = globalThis as { getComputedStyle?: unknown },
    had = page.getComputedStyle;
  afterEach(() => {
    page.getComputedStyle = had;
  });
  test("an iPhone before iOS 17.4, with no checkVisibility", () => {
    const seen = (boxes: number, visibility: string) => {
      page.getComputedStyle = () => ({ visibility });
      return visible({
        getClientRects: () => Array(boxes),
      } as unknown as Element);
    };
    expect(seen(1, "visible")).toBe(true);
    expect(seen(1, "hidden")).toBe(false);
    expect(seen(0, "visible")).toBe(false);
  });
  test("a newer one answers itself, hidden by CSS too", () => {
    const asked: unknown[] = [];
    const node = {
      checkVisibility: (options: unknown) => !asked.push(options),
    } as unknown as Element;
    expect(visible(node)).toBe(false);
    expect(asked).toEqual([{ visibilityProperty: true }]);
  });
});
