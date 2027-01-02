import apps from "./apps";
import chat from "./chat";
import composer from "./composer";
import account from "./account";
import agents from "./agents";
import connections from "./connections";
import entry from "./entry";
import { libraryScenarios, type Stories } from "./library";
import notices from "./notices";
import others from "./others";
import places from "./places";
import scroll from "./scroll";
import tasks from "./tasks";

export const allScenarios = (stories: Stories) => [
  ...apps,
  ...chat,
  ...scroll,
  ...composer,
  ...places,
  ...account,
  ...entry,
  ...agents,
  ...connections,
  ...others,
  ...notices,
  ...tasks,
  ...libraryScenarios(stories),
];
