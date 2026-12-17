import type { Car } from "./cars";
import { look, type Shape } from "./look";
// 寸法（全長・全高）から横向きのシルエットを描く。実車の写真やロゴは使わない。
// 屋根の線だけをボディの種類ごとに持ち、[前後位置 0〜1, 高さ 0〜1] で表す（左が前）
export type P = [number, number];
export const ROOF: Record<Shape, P[]> = {
  tall: [[0, .34], [.015, .54], [.21, .6], [.31, .95], [.38, 1], [.86, .98], [.95, .9], [.99, .58], [1, .38]],
  jeep: [[0, .36], [.005, .6], [.29, .63], [.345, .97], [.38, 1], [.965, 1], [.985, .95], [.99, .4], [1, .36]],
  square: [[0, .35], [.02, .5], [.23, .6], [.36, .96], [.44, 1], [.93, .99], [.985, .62], [1, .4]],
  lift: [[0, .36], [.02, .5], [.2, .6], [.4, .97], [.5, 1], [.62, .97], [.93, .72], [.985, .7], [1, .42]],
  box: [[0, .34], [.02, .5], [.13, .56], [.2, .95], [.28, 1], [.93, 1], [.985, .9], [1, .4]],
  hatch: [[0, .34], [.02, .48], [.22, .6], [.4, .97], [.52, 1], [.82, .95], [.96, .64], [1, .4]],
  wagon: [[0, .36], [.02, .5], [.25, .62], [.4, .97], [.52, 1], [.88, .95], [.97, .64], [1, .4]],
  sedan: [[0, .36], [.02, .48], [.24, .62], [.4, .97], [.52, 1], [.64, .96], [.84, .7], [.98, .66], [1, .4]],
  coupe: [[0, .34], [.02, .5], [.32, .66], [.47, .98], [.56, 1], [.68, .94], [.88, .72], [.98, .68], [1, .42]],
  open: [[0, .36], [.02, .54], [.34, .72], [.43, 1], [.46, 1], [.45, .74], [.62, .74], [.66, .84], [.71, .84], [.75, .74], [.97, .68], [1, .44]],
  suv: [[0, .38], [.01, .58], [.25, .64], [.33, .97], [.4, 1], [.94, .99], [.985, .62], [1, .42]],
  cross: [[0, .38], [.02, .56], [.23, .62], [.34, .97], [.44, 1], [.86, .97], [.97, .66], [1, .42]],
  minivan: [[0, .32], [.02, .46], [.14, .54], [.3, .95], [.4, 1], [.93, .98], [.985, .8], [1, .38]],
  van: [[0, .34], [.01, .52], [.05, .58], [.14, .95], [.22, 1], [.97, 1], [.995, .94], [1, .38]],
  truck: [[0, .34], [.01, .54], [.04, .6], [.11, .96], [.17, 1], [.34, 1], [.37, .95], [.37, .5], [.99, .5], [1, .36]],
};
export const WINDOW: Record<Shape, P[][]> = {
  tall: [[[.255, .62], [.335, .91], [.55, .92], [.55, .62]], [[.58, .62], [.58, .92], [.85, .9], [.92, .84], [.945, .62]]],
  jeep: [[[.325, .66], [.37, .92], [.6, .92], [.6, .66]], [[.64, .66], [.64, .92], [.94, .92], [.95, .66]]],
  square: [[[.275, .63], [.38, .91], [.57, .92], [.57, .63]], [[.6, .63], [.6, .92], [.9, .91], [.945, .64]]],
  lift: [[[.27, .64], [.41, .91], [.56, .93], [.56, .65]], [[.59, .65], [.59, .93], [.63, .91], [.83, .73], [.8, .66]]],
  box: [[[.2, .6], [.265, .91], [.52, .91], [.52, .6]], [[.55, .6], [.55, .91], [.91, .91], [.95, .6]]],
  hatch: [[[.28, .63], [.42, .91], [.56, .93], [.56, .63]], [[.59, .63], [.59, .93], [.8, .89], [.89, .65]]],
  wagon: [[[.3, .65], [.42, .91], [.56, .93], [.56, .65]], [[.59, .65], [.59, .93], [.86, .89], [.91, .66]]],
  sedan: [[[.3, .65], [.42, .91], [.53, .93], [.53, .65]], [[.56, .65], [.56, .93], [.64, .89], [.78, .69]]],
  coupe: [[[.38, .69], [.48, .91], [.58, .93], [.64, .9], [.78, .72]]],
  open: [[[.385, .75], [.43, .95], [.44, .75]]],
  suv: [[[.28, .66], [.36, .91], [.55, .92], [.55, .66]], [[.58, .66], [.58, .92], [.915, .91], [.945, .66]]],
  cross: [[[.28, .65], [.36, .91], [.55, .93], [.55, .65]], [[.58, .65], [.58, .93], [.83, .9], [.91, .67]]],
  minivan: [[[.19, .58], [.31, .91], [.46, .92], [.46, .58]], [[.49, .58], [.49, .92], [.91, .91], [.95, .6]]],
  van: [[[.1, .62], [.16, .91], [.36, .92], [.36, .62]], [[.4, .62], [.4, .92], [.93, .92], [.94, .62]]],
  truck: [[[.08, .64], [.13, .91], [.31, .92], [.31, .64]]],
};
/** 窓の下の線より上だけを切り出す（2トーンの屋根） */
export function above(roof: P[], belt: number): P[] {
  const out: P[] = [];
  roof.forEach((b, i) => {
    const a = roof[i - 1];
    if (a && (a[1] < belt) !== (b[1] < belt)) out.push([a[0] + (b[0] - a[0]) * (belt - a[1]) / (b[1] - a[1]), belt]);
    if (b[1] >= belt) out.push(b);
  });
  return out;
}
/** hidden: 隣に車名を書く場所では、読み上げを重ねない */
export function silhouette(car: Car, hidden = false): string {
  const k = look(car), shape = k.shape ?? car.body, big = shape === "suv" || shape === "jeep";
  const L = car.length / 10, H = car.height / 10, wheel = big ? 37 : 32, clear = big ? 26 : 18;
  const W = 520, base = 214, x0 = (W - L) / 2, ink = "#23282c";
  const X = (u: number) => x0 + u * L, Y = (v: number) => base - v * H;
  const pts = (p: P[]) => p.map(([u, v]) => `${X(u).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
  const f = X(.185), r = X(car.body === "truck" ? .74 : .81), y = base - clear, arch = wheel + 6;
  const roof = ROOF[shape], win = WINDOW[shape], belt = win[0]![0]![1] - .015;
  const line = (d: string, w = 2.5, o = .55) => `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${w}" stroke-linecap="round" opacity="${o}"/>`;
  const seam = (u: number) => line(`M${X(u)},${Y(belt)} V${y}`), knob = (u: number) => `<rect x="${X(u)}" y="${Y(belt) + 11}" width="17" height="5" rx="2.5" fill="${ink}" opacity=".7"/>`;
  const a = win[0]!, b = win[1], a0 = Math.max(a[0]![0], .185 + arch / L), a1 = b ? (a.at(-1)![0] + b[0]![0]) / 2 : a.at(-1)![0];
  const doors = car.body === "truck" ? seam(.345) + knob(.25) + [.45, .58, .9].map((u) => line(`M${X(u)},${Y(.47)} V${Y(.28)}`)).join("")
    : seam(a0) + seam(a1) + knob(a1 - 26 / L) + (car.slide ? line(`M${X(a1)},${Y(belt) + 22} H${X(.96)}`, 4, .7) + knob(a1 + 9 / L) : b && !(car.body === "suv" && shape === "jeep" && car.length < 3500) ? knob(Math.min(.8, b.at(-1)![0] - .12)) : "");
  const clad = k.clad ? `<path d="M${f + arch},${y} H${r - arch} V${y - 13} H${f + arch} Z" fill="#2b3135"/>${[f, r].map((c) => `<path d="M${c - arch - 3},${y} A${arch + 3},${arch + 3} 0 0 1 ${c + arch + 3},${y}" fill="none" stroke="#2b3135" stroke-width="10"/>`).join("")}` : "";
  return `<svg class="car" viewBox="0 0 ${W} 224" ${hidden ? 'aria-hidden="true"' : `role="img" aria-label="${car.name}の横向きのイラスト"`}>
<ellipse cx="${W / 2}" cy="${base + 2}" rx="${L / 2 + 8}" ry="5" fill="#000" opacity=".22"/>
${k.spare ? `<rect x="${X(.975)}" y="${Y(.72)}" width="19" height="${H * .36}" rx="7" fill="${ink}"/>` : ""}
<path d="M${X(0)},${y} L${pts(roof).replaceAll(" ", " L")} L${X(1)},${y} L${r + arch},${y} A${arch},${arch} 0 0 0 ${r - arch},${y} L${f + arch},${y} A${arch},${arch} 0 0 0 ${f - arch},${y} Z" fill="${k.paint ?? car.color}" stroke="${ink}" stroke-width="5" stroke-linejoin="round"/>
${k.roof ? `<polygon points="${pts(above(roof, belt))}" fill="${k.roof}" stroke="${ink}" stroke-width="5" stroke-linejoin="round"/>` : ""}${clad}${doors}
${win.map((w) => `<polygon points="${pts(w)}" fill="#8fa9b5" stroke="${ink}" stroke-width="3.5" stroke-linejoin="round"/>`).join("")}
${k.round ? `<circle cx="${X(0) + 17}" cy="${Y(.45)}" r="11" fill="#fff6cf" stroke="${ink}" stroke-width="3.5"/>` : `<rect x="${X(.012)}" y="${Y(.46)}" width="17" height="11" rx="4" fill="#fff6cf" stroke="${ink}" stroke-width="2.5"/>`}<rect x="${X(1) - 14}" y="${Y(.5) + 3}" width="9" height="18" rx="3" fill="#c3272f" stroke="${ink}" stroke-width="2.5"/>
${[f, r].map((cx) => `<circle cx="${cx}" cy="${base - wheel}" r="${wheel}" fill="${ink}"/><circle cx="${cx}" cy="${base - wheel}" r="${wheel * .55}" fill="#c9cfd2"/><circle cx="${cx}" cy="${base - wheel}" r="${wheel * .16}" fill="${ink}"/>`).join("")}</svg>`;
}
