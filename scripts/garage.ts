// 全車のシルエットを1枚で確認する。 npx tsx scripts/garage.ts 出力先.png
import { chromium } from "playwright"; import { CARS } from "../src/shared/cars"; import { silhouette } from "../src/shared/silhouette"; import { look } from "../src/shared/look";
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1500, height: 900 } });
await p.setContent(`<style>body{margin:0;background:#dde2e1;display:grid;grid-template-columns:repeat(8,1fr);font:12px sans-serif;text-align:center}</style>${CARS.map((c) => `<div>${silhouette(c)}${c.name}<br>${look(c).kind}</div>`).join("")}`);
await p.screenshot({ path: process.argv[2]!, fullPage: true }); await b.close();
