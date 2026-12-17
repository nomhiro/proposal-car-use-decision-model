// 押すだけで最後まで遊べるかを、画面を操作して確かめる。 npx tsx scripts/flow.ts <URL>
import { chromium, type Page } from "playwright"; import { answer, answers, moved, q } from "./ask";
const b = await chromium.launch(), bad: string[] = [], url = process.argv[2]!;
const open = async (o: object = {}) => { const p = await b.newPage({ viewport: { width: 390, height: 800 }, ...o }); p.on("pageerror", (e) => bad.push(String(e))); return p; };
const result = async (p: Page) => { await p.click("#go"); await p.waitForSelector(".res"); await p.waitForFunction(() => !document.querySelector(".speech.wait"), null, { timeout: 30000 }); return [await p.textContent("#call"), await p.locator(".speech").textContent()]; };
const first = async (p: Page) => (await p.locator("#ask .chips button, #ask .opts button").first().evaluate((x: HTMLElement) => x.dataset.chip ?? x.dataset.opt))!;
const focus = (p: Page) => p.evaluate(() => `${document.activeElement?.tagName}#${document.activeElement?.id}`);
let p = await open(); await p.goto(url); console.log("最初は始められない", await p.isDisabled("#go"));
await p.click("[data-dice]"); await p.waitForTimeout(1500); console.log("おまかせ", await answers(p), "/", await q(p)); console.log(await result(p)); await p.close();
p = await open(); await p.goto(url); const asked: string[] = [], foc = new Set<string>(), ms: number[] = [];
while (await q(p) !== "end") { asked.push((await q(p))!); const one = await p.locator("#ask .opts").count(), t = Date.now(); await answer(p, await first(p)); if (one) ms.push(Date.now() - t); foc.add(await focus(p)); }
console.log("全問", asked.length, asked.join(" "), "/", await p.textContent("#ask h3"), "/ フォーカス", [...foc], "/ 選んでから次の質問まで ms", ms); console.log("答え", await answers(p));
await p.click('#answers [data-edit="budget"]'); console.log("変更中", await q(p), "押してある", await p.locator("#ask [aria-pressed=true]").allTextContents()); await answer(p, "b4"); console.log("直したあと", await q(p), (await answers(p)).filter((x) => x.startsWith("月の予算")));
await p.click('#answers [data-edit="past"]'); await p.click('[data-chip="first"]'); await answer(p, "kei"); console.log("直したあと", (await answers(p)).filter((x) => x.startsWith("昔")));
await p.click("[data-back]"); console.log("1つ前に戻る", await q(p)); await p.click("[data-clear]"); await moved(p, "cash"); console.log("答えを消す", (await answers(p))[0]);
await p.click(".words summary"); await p.fill("#about", "週末は手話サークルに通っている。"); await p.waitForTimeout(1500); await p.click("#wrote"); console.log(await result(p)); await p.close();
p = await open(); await p.goto(url); for (let i = 0; i < 10; i++) await answer(p); console.log("全部飛ばす", await p.isDisabled("#go"), await p.textContent("#ask h3")); await p.click("[data-restart]"); console.log("最初に戻る", await q(p)); await p.close();
// 自分の言葉だけで答える。いまの質問の答えが読み取れたら「このまま次へ」になり、閉じると一覧に残る
p = await open(); await p.goto(url); await answer(p); await answer(p); await p.click("#words summary"); console.log("自由入力 例", await p.getAttribute("#about", "placeholder"), await focus(p));
await p.keyboard.type("子どもが3人いて、週末は少年野球の送迎。月3万円までなら出せる。"); await p.waitForTimeout(1800); console.log("  書いたあと", await q(p), await p.textContent("#ask [data-next]"), "/", await p.textContent("#hint"), "/", await focus(p));
await p.click("#wrote"); console.log("  書き終える", await focus(p)); { const at = await q(p); await p.click("#ask [data-next]"); await moved(p, at); } console.log("  次へ", await q(p), await answers(p)); await p.click('#answers [data-edit="words"]'); console.log("  変更", await focus(p), await p.inputValue("#about")); await p.fill("#about", ""); await p.waitForTimeout(1200); console.log("  消すと", await answers(p), await p.isDisabled("#go")); await p.close();
// 条件に合う車がないとき、結果から答えを直しに行ける
for (const mock of [false, true]) { p = await open(); if (mock) await p.route("**/api/draft", (r) => r.fulfill({ body: JSON.stringify({ type: "result", blocked: true, by: ["people", "budget"], fixes: [{ slot: "people", count: 3 }, { slot: "budget", count: 9 }], stages: [], ms: 900 }) + "\n" }));
  await p.goto(url); await answer(p, "kei"); await answer(p); await answer(p, "b1"); while (await q(p) !== "cash") await answer(p); await answer(p, "monthly"); await p.click("#go"); await p.waitForSelector(".res"); console.log(mock ? "条件で全滅（作り物の応答）" : "月1万円で見送り", await p.textContent("#call"), await p.locator("[data-close]").allTextContents());
  await p.click('[data-close="budget"]'); await p.waitForTimeout(700); console.log("  結果から直す", await q(p), await focus(p)); await answer(p, "b3"); console.log("  ", (await answers(p)).filter((x) => x.startsWith("月の")), await q(p)); await p.close(); }
// 採点が遅い、失敗する、動きを減らす設定。どれでも止まらず、答えは1回で1問だけ進む
for (const [name, o, route] of [["3秒遅い", {}, "slow"], ["500を返す", {}, "500"], ["通信が切れる", {}, "cut"], ["動きを減らす", { reducedMotion: "reduce" }, ""]] as const) {
  p = await open(o); if (route) await p.route("**/api/scout", async (r) => { if (route === "cut") return r.abort(); if (route === "500") return r.fulfill({ status: 503, json: { error: "混み合っています" } }); await new Promise((x) => setTimeout(x, 3000)); await r.continue().catch(() => {}); });
  await p.goto(url); await answer(p); await answer(p); const t = Date.now(); await answer(p, "b3"); const a = Date.now() - t, at = await q(p); await p.click('[data-opt="one"]'); await p.click('[data-opt="four"]'); await moved(p, at); console.log(name, "次へまで", a, "ms /", at, "→", await q(p), (await answers(p))[0]); await p.close();
}
// キーボードだけ
p = await open(); await p.goto(url); const tab = async (sel: string) => { for (let i = 0; i < 60; i++) { if (await p.evaluate((s) => document.activeElement?.matches(s), sel)) return i; await p.keyboard.press("Tab"); } throw new Error("届かない " + sel); };
const keys: number[] = []; while (await q(p) !== "end") { const at = await q(p), one = await p.locator("#ask .opts").count(); keys.push(await tab("#ask [data-chip], #ask [data-opt]")); await p.keyboard.press("Enter"); if (!one) { await tab("#ask [data-next]"); await p.keyboard.press("Enter"); } await moved(p, at); }
console.log("キーボードで全問、Tabの回数", keys); await tab('[data-edit="parking"]'); await p.keyboard.press("Enter"); console.log("変更へ", await q(p), await focus(p)); await tab('[data-opt="ok"]'); await p.keyboard.press("Space"); await moved(p, "parking"); console.log((await answers(p)).filter((x) => x.startsWith("駐車場")), await focus(p)); await p.close();
console.log("エラー", bad); await b.close();
