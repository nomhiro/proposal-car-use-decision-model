import type { Car } from "./cars";
import { look } from "./look";
import { silhouette } from "./silhouette";
const KANA: Record<string, string> = { ホンダ: "ほ", スズキ: "す", 三菱: "み", ダイハツ: "だ", 日産: "に", トヨタ: "と", スバル: "ば", マツダ: "ま", フォルクスワーゲン: "わ", テスラ: "て" };
/** 相性をナンバープレートで表す。91.20% は 91-20。未採点は実物と同じく中黒で埋める */
export const plateNumber = (fit: number | null) => {
  if (fit === null) return "・・-・・";
  const n = String(Math.min(9999, Math.max(0, Math.round(fit * 10_000)))).padStart(4, "0");
  return `${n.slice(0, 2)}-${n.slice(2)}`;
};
/** 実物で地名が入る場所に「相性」と書く。車名はプレートの外に出す */
export const plate = (car: Car, fit: number | null) =>
  `<span class="plate ${car.kei ? "kei" : ""}"><span class="plate-name">相性</span><span class="plate-row"><span class="plate-kana" aria-hidden="true">${KANA[car.maker] ?? "く"}</span><span class="plate-num">${plateNumber(fit)}</span></span></span>`;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** クルマ1台ぶんの札。絵、車名、どんなクルマかの一言、相性（退場した車はその理由） */
export const card = (car: Car, fit: number | null, out: string | null = null) =>
  `<span class="card ${out ? "out" : ""}"><span class="bay">${silhouette(car, true)}</span><span class="name" style="--n:${Math.max(7, [...car.name].length)}">${car.name}</span><span class="kind">${look(car).kind}</span>${out ? `<span class="why">${esc(out)}</span>` : plate(car, fit)}</span>`;
