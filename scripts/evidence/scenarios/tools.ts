import type { Locator } from "@playwright/test";
import type { Driver, Scenario } from "../driver";

export const scenario = (value: Scenario) => value;

/** The first visible match: many controls are twice in the page, for a phone and for a computer. */
export const see = (t: Driver, selector: string) =>
  t.page.locator(`${selector}:visible`).first();

export const message = (t: Driver, text: string): Locator =>
  t.page.locator("[data-chat-message]").filter({ hasText: text }).last();

export const field = (t: Driver) => see(t, "[data-composer] textarea");

/** Waits until this text is in the chat, then the step can record it. */
export const arrives = (t: Driver, text: string) =>
  message(t, text).waitFor({ state: "visible" });

/** A finger that stays on the target, which opens a message's sheet or a row's menu. */
export async function hold(t: Driver, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error("Nothing to hold");
  const cdp = await t.page.context().newCDPSession(t.page);
  const touchPoints = [
    { x: box.x + Math.min(60, box.width / 2), y: box.y + box.height / 2 },
  ];
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints,
  });
  await t.page.waitForTimeout(800);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await cdp.detach();
}

/** Opens a pane of the room: the side panel on a computer, a sheet on a phone. */
export async function openPane(t: Driver, pane: string) {
  await pressPane(t, pane);
  if (t.phone) return;
  // The button that had the menu keeps the focus and shows its tip, now and then where the button was before the tabs
  // moved. The scenario "side panel" compares that focus; here only the pane matters.
  await t.page.mouse.move(2, 2);
  const add = t.page.locator("[data-side-panel-add]:visible");
  if (!(await add.count())) return;
  await t.page.locator('[role="menu"]:visible').waitFor({ state: "hidden" });
  await add.first().focus();
  await add.first().blur();
}
/** The same, and the focus and the pointer stay where the person left them. */
export async function pressPane(t: Driver, pane: string) {
  if (t.phone) {
    const direct = t.page.locator(
      `:is([data-room-bar], [data-phone-thread-bar]) [data-room-pane-button="${pane}"]:visible`,
    );
    if (await direct.count()) return direct.first().tap();
    await see(t, "[data-room-bar] [data-phone-more]").tap();
    return see(t, `[data-phone-more-item="${pane}"]`).tap();
  }
  const card = t.page.locator(
    `[data-side-panel-card] [data-room-pane-button="${pane}"]:visible`,
  );
  if (await card.count()) return card.first().click();
  const launch = `[data-side-panel-launcher-item="${pane}"]`;
  if (!(await t.page.locator(`${launch}:visible`).count())) {
    const tab = t.page.locator(
      `[data-side-panel-tabs] [data-room-pane-button="${pane}"]:visible`,
    );
    if (await tab.count()) return tab.first().click();
    const add = t.page.locator("[data-side-panel-add]:visible");
    if (await add.count()) {
      await add.first().click();
      return see(t, `[data-side-panel-add-item="${pane}"]`).click();
    }
    await see(t, "[data-room-bar] [data-room-panel-toggle]").click();
  }
  await see(t, launch).click();
}
