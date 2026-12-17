// 画面の質問に答える操作。質問が入れ替わるのを data-q で待つ（1つだけ選ぶ質問は、採点が終わってから次へ進むため）
import type { Page } from "playwright";
export const q = (p: Page) => p.getAttribute("#ask", "data-q");
export const moved = (p: Page, from: string | null) => p.waitForFunction((x) => document.getElementById("ask")!.dataset.q !== x, from, { timeout: 6000 });
/** ids を押して次へ。空なら飛ばす */
export async function answer(p: Page, ...ids: string[]) {
  const from = await q(p), one = await p.locator("#ask .opts").count();
  for (const id of ids) await p.click(`#ask [data-${one ? "opt" : "chip"}="${id}"]`);
  if (!one || !ids.length) await p.click("#ask [data-next]");
  await moved(p, from);
}
export const answers = (p: Page) => p.locator("#answers button").evaluateAll((bs) => bs.map((b) => `${b.querySelector(".q")!.textContent}=${b.querySelector(".a")!.textContent}`));
