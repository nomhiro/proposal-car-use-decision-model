// 共有用の画像（1200×630）を、車種×買い方の数だけ先に作っておく。 npx tsx scripts/og.ts
import { mkdirSync, readFileSync, rmSync } from "node:fs"; import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { CARS, NO_DRAFT } from "../src/shared/cars"; import { BUYS, BUY_LABEL } from "../src/shared/money"; import { silhouette } from "../src/shared/silhouette"; import { card } from "../src/shared/plate"; import { look } from "../src/shared/look";
const dir = fileURLToPath(new URL("../public/og/", import.meta.url)); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const css = readFileSync(new URL("../public/style.css", import.meta.url), "utf8");
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.setContent(`<html lang="ja"><head><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=BIZ+UDPGothic:wght@400;700&family=M+PLUS+Rounded+1c:wght@500;800&display=block"><style>${css}
*{animation:none!important}body{padding:0;width:1200px;height:630px;overflow:hidden;font-family:var(--round);font-weight:800}
.sign{margin:28px 36px 0;padding:24px 34px;font-size:38px;line-height:1.35}.sign b{display:block;font-size:var(--s,76px);line-height:1.2;white-space:nowrap}
.road{position:absolute;inset:auto 0 0;height:104px;background:var(--road)}.pic{position:absolute;left:30px;bottom:52px;width:690px}.pic svg{display:block;width:100%}
.buyline{position:absolute;right:44px;top:282px;width:420px;font-size:34px;line-height:1.4}.buyline b{display:block;font-size:46px;color:var(--stamp);line-height:1.3}
.tag{position:absolute;right:44px;bottom:26px;color:#fff;font-size:32px}.wall{display:grid;grid-template-columns:repeat(10,1fr);gap:10px 12px;padding:16px 36px}.wall .kind{display:none}.wall .name{font-size:min(17px,calc(98cqi/var(--n)));margin:3px 0}.wall .plate{width:54%}.wall .bay{background:linear-gradient(#f3f5f4 84%,#8b9398 84%)}.kindline{position:absolute;left:44px;top:222px;font-size:36px}</style></head><body></body></html>`);
const shot = async (name: string, html: string) => { await p.evaluate((h) => { document.body.innerHTML = h; }, html); await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: `${dir}${name}.png` }); };
const wall = CARS.filter((_, i) => i % 4 < 3).map((c, i) => card(c, ((i * 37 + 41) % 89 + 8) / 100 + .0007 * i)).join("");
await shot("home", `<div class="sign">選ぶのは、クルマのほう。<b style="--s:80px">クルマドラフト会議</b></div><div class="wall">${wall}</div>`);
await p.waitForTimeout(1500);
await shot("home", `<div class="sign">選ぶのは、クルマのほう。<b style="--s:80px">クルマドラフト会議</b></div><div class="wall">${wall}</div>`);
await shot(NO_DRAFT, `<div class="sign">第1巡選択希望オーナー<b>全車、指名を見送りました</b></div><div class="buyline" style="left:60px;width:auto;top:300px">買わないのも正解。<b>必要な日だけカーシェアで</b></div><div class="road"></div><div class="tag">クルマドラフト会議</div>`);
for (const c of CARS) for (const buy of BUYS) await shot(`${c.id}-${buy}`, `<div class="sign">第1巡、交渉権を獲得したのは<b style="--s:${[...c.maker + c.name].length > 13 ? 60 : 76}px">${c.maker} ${c.name}</b></div><div class="kindline">${look(c).kind}</div><div class="road"></div><div class="pic">${silhouette(c)}</div><div class="buyline">買い方は<b>${BUY_LABEL[buy]}</b></div><div class="tag">クルマドラフト会議</div>`);
await b.close();
