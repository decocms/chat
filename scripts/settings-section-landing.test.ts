import { expect, test } from "bun:test";
import {
  createSectionLanding,
  type SectionLink,
} from "../web/features/account/sectionLanding";

const page = { account: "ana@example.test", revision: 1, generation: 1 };
const device: SectionLink = { page, hash: "#device", loaded: false };

test("the page goes to the section of the address when it opens", () => {
  const land = createSectionLanding();
  expect(land({ ...device, page: null })).toBeNull();
  expect(land(device)).toBe("device");
});

test("an update of the account that changes nothing does not move the page", () => {
  const land = createSectionLanding();
  land(device);
  land({ ...device, loaded: true });
  for (let update = 0; update < 3; update++)
    expect(land({ ...device, loaded: true })).toBeNull();
});

test("the first list of ways to sign in lands again, a second read does not", () => {
  const land = createSectionLanding();
  land(device);
  expect(land({ ...device, loaded: true })).toBe("device");
  expect(land({ ...device, loaded: false })).toBeNull();
  expect(land({ ...device, loaded: true })).toBeNull();
});

test("a new address moves the page, an unknown section does not", () => {
  const land = createSectionLanding();
  land({ ...device, loaded: true });
  expect(land({ ...device, hash: "#agents", loaded: true })).toBe("agents");
  expect(land({ ...device, hash: "#nothing", loaded: true })).toBeNull();
  expect(land({ ...device, hash: "", loaded: true })).toBeNull();
  expect(land({ ...device, loaded: true })).toBe("device");
});

test("the page that opens again goes to the section again", () => {
  const land = createSectionLanding();
  land({ ...device, loaded: true });
  expect(land({ ...device, page: null })).toBeNull();
  const again = { ...page, generation: 2 };
  expect(land({ ...device, page: again })).toBe("device");
  expect(land({ ...device, page: again, loaded: true })).toBe("device");
});
