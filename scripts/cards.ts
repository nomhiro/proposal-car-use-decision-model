// 盤面と結果を、スマホとPCの幅で撮る。 npx tsx scripts/cards.ts <URL> <出力先>
import { chromium } from "playwright"; import { answer, answers, moved, q } from "./ask";
const [url, out] = process.argv.slice(2) as [string, string], b = await chromium.launch();
for (const [n, width, height] of [["sp", 390, 800], ["pc", 1280, 900]] as const) {
  const p = await b.newPage({ viewport: { width, height } }), bad: string[] = [];
  p.on("console", (m) => { if (m.type() === "error") bad.push(m.text()); }); p.on("pageerror", (e) => bad.push(String(e)));
  await p.goto(url); await p.screenshot({ path: `${out}/${n}-first.png` });
  await p.click('[data-chip="sports"]'); await p.screenshot({ path: `${out}/${n}-ask.png` }); await answer(p, "miss"); await answer(p, "club", "parent");
  await p.click('[data-opt="b4"]'); await p.waitForTimeout(120); await p.screenshot({ path: `${out}/${n}-picked.png` }); await moved(p, "budget"); await answer(p, "four"); await p.waitForTimeout(900);
  console.log(n, "答え", await answers(p), "次の質問", await q(p)); await p.screenshot({ path: `${out}/${n}-top.png` });
  // 今の質問が、下の固定バーに隠れずに全部見えるか
  console.log(n, "質問の下端", await p.evaluate(() => { const bar = document.querySelector(".bar")!, fixed = getComputedStyle(bar).position === "fixed"; return [Math.round(document.getElementById("ask")!.getBoundingClientRect().bottom), fixed ? Math.round(bar.getBoundingClientRect().top) : innerHeight, "列の下端", Math.round(document.querySelector(".talk")!.getBoundingClientRect().bottom)]; }));
  await p.click('[data-edit="budget"]'); await p.waitForTimeout(700); await p.screenshot({ path: `${out}/${n}-edit.png` }); await p.click("#ask [data-next]");
  await p.evaluate(() => document.querySelector(".lot")!.scrollIntoView()); await p.screenshot({ path: `${out}/${n}-lot.png` });
  const over = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>(".card .name,.card .kind")].filter((e) => e.getBoundingClientRect().width > e.parentElement!.clientWidth + 1).map((e) => e.textContent));
  await p.click("#go"); await p.waitForSelector(".res"); await p.waitForTimeout(1200); await p.screenshot({ path: `${out}/${n}-res.png` });
  await p.evaluate(() => document.querySelector(".next3")?.scrollIntoView({ block: "center" })); await p.screenshot({ path: `${out}/${n}-next.png` });
  console.log(n, "はみ出し", over, "横スクロール", await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), "エラー", bad); await p.close();
}
await b.close(); export {};
