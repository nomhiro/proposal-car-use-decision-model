// 3D専用の寸法表。判定に使う cars.ts とは分け、ここを変えても判定やAIに渡す文は変わらない。
// 全幅・軸距・標準的なタイヤは、各社が公表している代表グレードの値をmm単位で丸めたもの（見た目の比率を合わせるための目安で、正確な諸元ではない）。
import type { Car } from "../../src/shared/cars";

export type WheelStyle = "steel" | "five" | "ten" | "double" | "mesh";
/** [全幅mm, 軸距mm, タイヤ幅mm, 扁平率%, リム径inch, ホイール] */
type Row = [number, number, number, number, number, WheelStyle];
const ROWS: Record<string, Row> = {
  nbox: [1475, 2520, 155, 65, 14, "five"], spacia: [1475, 2460, 165, 55, 15, "five"], hustler: [1475, 2460, 165, 60, 15, "five"],
  jimny: [1475, 2250, 175, 80, 16, "five"], delicamini: [1475, 2495, 165, 60, 15, "five"], canbus: [1475, 2455, 155, 65, 14, "steel"],
  none: [1475, 2520, 155, 65, 14, "five"], miraes: [1475, 2455, 155, 65, 14, "steel"], nvan: [1475, 2520, 155, 65, 14, "steel"],
  hijet: [1475, 1900, 145, 80, 12, "steel"], sakura: [1475, 2495, 165, 55, 15, "mesh"], yaris: [1695, 2550, 185, 60, 15, "five"],
  fit: [1695, 2530, 185, 60, 15, "five"], swift: [1695, 2450, 175, 60, 16, "ten"], roomy: [1670, 2490, 165, 70, 14, "steel"],
  sienta: [1695, 2750, 185, 65, 15, "five"], freed: [1695, 2740, 185, 65, 15, "five"], noah: [1730, 2850, 205, 60, 16, "ten"],
  delicad5: [1795, 2850, 225, 70, 16, "five"], alphard: [1850, 3000, 225, 65, 17, "double"], raize: [1695, 2525, 195, 65, 16, "ten"],
  yariscross: [1765, 2560, 215, 60, 17, "ten"], vezel: [1790, 2610, 225, 60, 17, "ten"], crosstrek: [1800, 2670, 225, 60, 17, "five"],
  forester: [1830, 2670, 225, 60, 17, "ten"], nomade: [1645, 2590, 195, 80, 15, "five"], lc250: [1980, 2850, 265, 65, 18, "ten"],
  harrier: [1855, 2690, 225, 60, 18, "double"], corollatouring: [1745, 2640, 205, 55, 16, "five"], levorg: [1795, 2670, 225, 50, 17, "double"],
  prius: [1780, 2750, 195, 60, 17, "mesh"], civic: [1800, 2735, 235, 40, 18, "double"], golf: [1790, 2620, 205, 55, 16, "ten"],
  model3: [1850, 2875, 235, 45, 18, "mesh"], leaf: [1815, 2700, 215, 50, 17, "mesh"], roadster: [1735, 2310, 195, 50, 16, "double"],
  gr86: [1775, 2575, 215, 45, 17, "double"], fairladyz: [1845, 2550, 245, 45, 18, "double"], hiace: [1695, 2570, 195, 80, 15, "steel"],
  probox: [1695, 2550, 165, 80, 14, "steel"],
};
export interface Dims { W: number; WB: number; tireW: number; R: number; rimR: number; wheel: WheelStyle }
export function dims(car: Car): Dims {
  const [w, wb, sec, asp, rim, wheel] = ROWS[car.id] ?? [car.kei ? 1475 : 1740, Math.round(car.length * 0.6), 185, 60, 15, "five"];
  const rimR = rim * 0.0127;
  return { W: w / 1000, WB: wb / 1000, tireW: sec / 1000, R: rimR + (sec * asp) / 100_000, rimR, wheel };
}
