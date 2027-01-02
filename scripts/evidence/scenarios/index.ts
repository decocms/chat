import chat from "./chat";
import composer from "./composer";
import entry from "./entry";
import { libraryScenarios, type Stories } from "./library";
import others from "./others";
import places from "./places";
import scroll from "./scroll";

export const allScenarios = (stories: Stories) => [
  ...chat,
  ...scroll,
  ...composer,
  ...places,
  ...entry,
  ...others,
  ...libraryScenarios(stories),
];
