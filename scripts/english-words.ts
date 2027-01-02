// Preload of `bun test` (bunfig.toml) and of the browser scripts: the English words, as web/main.ts gives them to a page.
import { setEnglish } from "../web/features/application/copy";
import { EN } from "../web/features/application/english";

setEnglish(EN);
