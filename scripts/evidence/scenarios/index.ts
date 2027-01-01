import chat from "./chat";
import composer from "./composer";
import agents from "./agents";
import connections from "./connections";
import entry from "./entry";
import { libraryScenarios, type Stories } from "./library";
import notices from "./notices";
import others from "./others";
import places from "./places";

export const allScenarios = (stories: Stories) => [
  ...chat,
  ...composer,
  ...places,
  ...entry,
  ...agents,
  ...connections,
  ...others,
  ...notices,
  ...libraryScenarios(stories),
];
