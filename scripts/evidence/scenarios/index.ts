import chat from "./chat";
import composer from "./composer";
import { libraryScenarios, type Stories } from "./library";
import places from "./places";

export const allScenarios = (stories: Stories) => [
  ...chat,
  ...composer,
  ...places,
  ...libraryScenarios(stories),
];
