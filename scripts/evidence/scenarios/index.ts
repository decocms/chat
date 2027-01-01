import apps from "./apps";
import chat from "./chat";
import composer from "./composer";
import entry from "./entry";
import { libraryScenarios, type Stories } from "./library";
import others from "./others";
import places from "./places";

export const allScenarios = (stories: Stories) => [
  ...apps,
  ...chat,
  ...composer,
  ...places,
  ...entry,
  ...others,
  ...libraryScenarios(stories),
];
