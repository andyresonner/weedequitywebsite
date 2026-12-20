// Writes data/weq.json, the static fallback the WEQ20 page uses if /api/weq is unavailable.
import fs from "node:fs";
import { computeWEQ } from "../api/_weq.js";
const d = await computeWEQ();
fs.mkdirSync(new URL("../data/", import.meta.url), { recursive: true });
fs.writeFileSync(new URL("../data/weq.json", import.meta.url), JSON.stringify(d));
console.log(`WEQ20 ${d.level} (${d.d1}% 1d, ${d.ytd}% YTD) as of ${d.asOf}; ${d.holdings.filter((h) => !h.missing).length}/20 holdings`);
