// Searches beside the page, so the tab stays usable.
import { mineSalt } from "./salt.ts";
postMessage(await mineSalt());
