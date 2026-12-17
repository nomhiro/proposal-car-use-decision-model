import { chromium } from "playwright"; import { answer } from "./ask";
const [base = "http://localhost:8799", out = "."] = process.argv.slice(2);
const b = await chromium.launch();
for (const [n, viewport] of [["m", { width: 390, height: 844 }], ["d", { width: 1280, height: 860 }]] as const) {
  const p = await b.newPage({ viewport, deviceScaleFactor: 1 });
  p.on("console", (m) => m.type() === "error" && console.log("console", m.text())); p.on("pageerror", (e) => console.log("pageerror", e.message));
  await p.goto(base); await p.waitForTimeout(800); await p.screenshot({ path: `${out}/${n}1.png`, fullPage: n === "m" });
  await p.click(".words summary"); await p.fill("#about", "小学生の息子がいて、週末は少年野球の送迎。昔はシルビアに乗ってたけど結婚して手放した。親がひざを悪くして乗り降りがつらそう。");
  await p.waitForTimeout(2000); await p.screenshot({ path: `${out}/${n}2.png`, fullPage: n === "m" }); await p.click("#wrote");
  await answer(p, "sports"); await answer(p, "club");
  await p.screenshot({ path: `${out}/${n}3.png`, fullPage: n === "m" });
  await p.click("#go"); await p.waitForTimeout(600); await p.screenshot({ path: `${out}/${n}4.png` });
  await p.waitForSelector(".res", { timeout: 15000 }); await p.waitForSelector(".speech:not(.wait)", { timeout: 25000 }); await p.waitForTimeout(900);
  await p.screenshot({ path: `${out}/${n}5.png` });
  await p.setViewportSize({ width: viewport.width, height: 2100 });
  await p.evaluate(() => { document.querySelector<HTMLElement>("details.stages")!.setAttribute("open", ""); });
  await p.screenshot({ path: `${out}/${n}6.png`, fullPage: true });
}
await b.close();
