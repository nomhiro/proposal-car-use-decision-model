// 車体の曲面。横から見た輪郭（屋根の線）に、前から後ろへ断面を並べて張る。
// 下の車体（バンパー・フェンダー・ドアの下・ボンネット）と、窓から上のキャビンを別々に作る。座標は、前が s=0、後ろが s=L、地面が y=0、横が z。
import * as THREE from "three";
import { Acc, bez, canvas, chaikin, clamp, lerp, round, sstep, type V2 } from "./util";

export interface BodyIn {
  L: number; H: number; W: number; clear: number;
  /** 屋根の線 [s, y]（m） */
  roof: V2[];
  /** 窓の下の線の高さ */
  belt: number;
  /** 窓の枠の後ろの端。セダンなどで、荷室のふたまで枠に含めないため */
  cutS?: number;
  wheels: { s: number; r: number; tw: number }[];
  clad: boolean; open: boolean; truck: boolean;
  /** 角を立てる（箱型・バン・トラック） */
  sharp: boolean;
  front: number; rear: number; c0f: number; c0r: number;
  /** 横から見た窓の形 [前後0〜1, 高さ0〜1] */
  windows: V2[][];
  noBack?: boolean;
}
export interface Run { i0: number; i1: number; s0: number; s1: number; y0: number; y1: number; top: number }
export interface Pane { a0: number; a1: number }
export interface BodyOut {
  lower: THREE.BufferGeometry; cabins: THREE.BufferGeometry[];
  mask: HTMLCanvasElement; maskInv: HTMLCanvasElement;
  hw: (s: number) => number; yb: (s: number) => number; arch: (s: number) => number;
  /** ボンネットや荷室のふたの上で、位置 (s, z) の車体の表面の高さ */
  surf: (s: number, z: number) => number;
  runs: Run[]; belt: number; topAt: (s: number) => number; noseY: number; tailY: number;
  /** 屋根の線の最高の高さ */ roofY: number;
}
interface St { s: number; y: number }

/** 線分の途中に s の点を足す（すでに点がある、または縦の線分なら何もしない） */
function insertS(P: St[], s: number) {
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i]!, b = P[i + 1]!;
    if (a.s < s - 1e-4 && b.s > s + 1e-4) { P.splice(i + 1, 0, { s, y: lerp(a.y, b.y, (s - a.s) / (b.s - a.s)) }); return; }
  }
}

export function buildBody(inp: BodyIn): BodyOut {
  const { L, H, W, clear, belt } = inp, half = W / 2, EPS = 1e-4;
  const tireW = Math.max(...inp.wheels.map((w) => w.tw));

  /* ---- 中心線：屋根の線をなめらかにし、窓の枠（キャビン）の範囲を決める ---- */
  let sm = -Infinity; const mono: V2[] = inp.roof.map(([s, y]) => { sm = Math.max(sm, s); return [sm, y] as V2; }); // 屋根の線は前から後ろへ（戻らない）
  const prof0 = chaikin(mono, inp.sharp ? 1 : 2);
  const S: St[] = prof0.map(([s, y]) => ({ s, y }));
  if (inp.cutS !== undefined) insertS(S, inp.cutS);
  // 窓の下の線と交わるところに点を足す
  for (let i = S.length - 1; i > 0; i--) {
    const a = S[i - 1]!, b = S[i]!;
    if ((a.y - belt) * (b.y - belt) < 0) { const t = (belt - a.y) / (b.y - a.y); S.splice(i, 0, { s: lerp(a.s, b.s, t), y: belt }); }
  }
  // 前後の角、ホイールアーチの縁、長い線分に、断面を足す
  const ras = inp.wheels.map((w) => w.r + 0.065);
  const extra: number[] = [];
  inp.wheels.forEach((w, k) => { for (const f of [1, 0.97, 0.92, 0.84, 0.72, 0.56, 0.38, 0.18, 0]) { extra.push(w.s - f * ras[k]!); if (f) extra.push(w.s + f * ras[k]!); } });
  for (const f of [0.02, 0.06, 0.12, 0.2, 0.32, 0.5, 0.75, 1]) { extra.push(f * inp.front, L - f * inp.rear); }
  for (const s of extra) if (s > 0 && s < L) insertS(S, s);
  for (let i = 0; i < S.length - 1; i++) { // 長い線分は割る
    const a = S[i]!, b = S[i + 1]!, n = Math.floor((b.s - a.s) / 0.2);
    for (let k = n; k >= 1; k--) { const t = k / (n + 1); S.splice(i + 1, 0, { s: lerp(a.s, b.s, t), y: lerp(a.y, b.y, t) }); }
    i += n;
  }
  S.sort((p, q) => p.s - q.s || 0); // 縦の線分（同じ s）は、元の順を保つ
  const noseY = S[0]!.y, tailY = S[S.length - 1]!.y, roofY = Math.max(...S.map((p) => p.y));

  // 窓の枠の範囲（連続して belt より上にある区間）
  const runs: Run[] = [];
  for (let i = 0; i < S.length; i++) {
    if (S[i]!.y <= belt + EPS) continue;
    let j = i; while (j + 1 < S.length && S[j + 1]!.y > belt + EPS) j++;
    let i0 = Math.max(0, i - 1), i1 = Math.min(S.length - 1, j + 1);
    if (inp.cutS !== undefined && S[i0]!.s < inp.cutS - 1e-3 && S[i1]!.s > inp.cutS + 1e-3) { const ic = S.findIndex((p, k) => k >= i0 && Math.abs(p.s - inp.cutS!) < 1e-3); if (ic > 0) i1 = ic; }
    let top = 0; for (let k = i0; k <= i1; k++) top = Math.max(top, S[k]!.y);
    runs.push({ i0, i1, s0: S[i0]!.s, s1: S[i1]!.s, y0: S[i0]!.y, y1: S[i1]!.y, top }); i = j;
  }
  const runOf = (i: number) => runs.findIndex((r) => i >= r.i0 && i <= r.i1);
  const shelf = (r: Run, s: number) => lerp(r.y0, r.y1, clamp((s - r.s0) / (r.s1 - r.s0 || 1), 0, 1));
  const topAt = (s: number) => { for (let i = 0; i < S.length - 1; i++) if (S[i]!.s <= s && S[i + 1]!.s >= s && S[i + 1]!.s > S[i]!.s) return lerp(S[i]!.y, S[i + 1]!.y, (s - S[i]!.s) / (S[i + 1]!.s - S[i]!.s)); return S[S.length - 1]!.y; };

  /* ---- 平面の形（角を丸めた長方形）、下の縁、ホイールアーチ ---- */
  const corner = (d: number, r: number, c0: number) => { const t = clamp(d / r, 0, 1); return c0 + (1 - c0) * Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t))); };
  const hw = (s: number) => half * corner(s, inp.front, inp.c0f) * corner(L - s, inp.rear, inp.c0r) * (1 - 0.018 * ((s - L / 2) / (L / 2)) ** 2);
  const lipF = Math.min(0.13, (noseY - clear) * 0.4), lipR = Math.min(0.12, (tailY - clear) * 0.4);
  const yb = (s: number) => clear + lipF * (1 - clamp(s / 0.4, 0, 1)) ** 2 + lipR * (1 - clamp((L - s) / 0.34, 0, 1)) ** 2;
  const arch = (s: number) => { let y = -Infinity; inp.wheels.forEach((w, k) => { const dx = Math.abs(s - w.s), ra = ras[k]!; if (dx < ra) y = Math.max(y, w.r + Math.sqrt(ra * ra - dx * dx)); }); return y; };
  const runBlend = (s: number) => { let k = 0; for (const r of runs) if (s > r.s0 && s < r.s1) k = Math.max(k, sstep(0, 0.28, Math.min(s - r.s0, r.s1 - s))); return k; };

  /* ---- 下の車体 ---- */
  const HL = 15, NL = 2 * (HL - 1); // 断面の半分の点の数、輪の点の数
  const lowerHalf = (s: number, top: number, kRun: number): V2[] => {
    const h = hw(s), b = yb(s), cd = lerp(inp.open ? 0.028 : 0.034, 0.008, kRun), rs = lerp(inp.sharp ? 0.05 : 0.09, 0.018, kRun);
    const yD = Math.max(b + 0.22, top - cd);
    const ya = Math.min(Math.max(b, arch(s)), yD - 0.1);
    const zb = h * 0.945, zin = Math.max(0.12, Math.min(zb - 0.08, h - tireW - 0.17));
    const yS = inp.clad ? clamp(Math.max(b + 0.24, ya + 0.1), ya + 0.02, yD - 0.1) : ya, zS = inp.clad ? h * 0.955 : zb;
    const C: V2 = [h, lerp(yS, yD, 0.45)], D: V2 = [h * 0.99, yD], E: V2 = [h * 0.99 * (inp.open ? 0.78 : 0.5), top - cd * 0.28];
    const pts: V2[] = [[0, b], [zin, b], [zin, ya], [zb, ya], [zb, ya], [zS, yS], [zS, yS], C, ...round(C, D, E, rs, 4), E, [0, top]];
    return pts;
  };
  const surf = (s: number, z: number) => {
    const top = topAt(s), half = lowerHalf(s, top, 0), az = Math.abs(z);
    for (let k = 7; k < half.length - 1; k++) { const a = half[k]!, b = half[k + 1]!; if (a[0] > b[0] && az <= a[0] + 1e-6 && az >= b[0] - 1e-6) return lerp(a[1], b[1], (a[0] - az) / (a[0] - b[0])); }
    return top;
  };
  const acc = new Acc();
  const rowOf: number[] = [], stationsS: number[] = [];
  const inFloor: boolean[] = [];
  S.forEach((st, i) => {
    const r = runOf(i), top = r >= 0 ? shelf(runs[r]!, st.s) : st.y, kRun = runBlend(st.s);
    const half = lowerHalf(st.s, top, kRun);
    const ring: V2[] = [...half]; for (let k = HL - 2; k >= 1; k--) ring.push([-half[k]![0], half[k]![1]]);
    rowOf.push(acc.p.length / 3); stationsS.push(st.s);
    for (const [z, y] of ring) acc.v(st.s, y, z);
    inFloor.push(r >= 0 && st.y - top > 0.04);
  });
  const segMat = (k: number, floor: boolean, clad: boolean) => {
    const j = k < HL - 1 ? k : NL - k - 1; // 左右対称な半分の線分の番号
    if (j <= 3) return 1;
    if (j === 4) return clad ? 1 : 0;
    return floor && j >= 12 ? 2 : 0;
  };
  // 穴（オープンカーのコックピット）
  const holeA = inp.open && runs.length >= 2 ? runs[0]!.s1 + 0.03 : Infinity, holeB = inp.open && runs.length >= 2 ? runs[1]!.s0 - 0.03 : -Infinity;
  for (let i = 0; i < S.length - 1; i++) {
    const a = rowOf[i]!, b = rowOf[i + 1]!, floor = inFloor[i]! && inFloor[i + 1]!, mid = (S[i]!.s + S[i + 1]!.s) / 2;
    for (let k = 0; k < NL; k++) {
      const k1 = (k + 1) % NL, j = k < HL - 1 ? k : NL - k - 1;
      if (mid > holeA && mid < holeB && (j === HL - 2 || j === HL - 3)) continue; // 穴
      const m = segMat(k, floor, inp.clad);
      acc.tri(m, a + k, b + k, a + k1); acc.tri(m, a + k1, b + k, b + k1);
    }
  }
  // 前後の蓋。輪を中心へ縮めながら、真ん中をふくらませる（dir=1: 前、-1: 後ろ）
  const cap = (row: number, s0: number, dir: number, bulge: number) => {
    const ring: V2[] = []; for (let k = 0; k < NL; k++) ring.push([acc.p[(row + k) * 3 + 2]!, acc.p[(row + k) * 3 + 1]!]);
    const cy = (Math.min(...ring.map((p) => p[1])) + Math.max(...ring.map((p) => p[1]))) / 2, R = 5;
    let prev = Array.from({ length: NL }, (_, k) => row + k);
    for (let r = 1; r <= R; r++) {
      const f = 1 - r / R, x = s0 - dir * bulge * Math.sin((r / R) * Math.PI / 2), last = r === R;
      const cur = last ? Array<number>(NL).fill(acc.v(x, cy, 0)) : ring.map(([z, y]) => acc.v(x, cy + (y - cy) * f, z * f));
      for (let k = 0; k < NL; k++) {
        const k1 = (k + 1) % NL;
        if (dir > 0) { acc.tri(0, prev[k]!, prev[k1]!, cur[k]!); if (!last) acc.tri(0, prev[k1]!, cur[k1]!, cur[k]!); }
        else { acc.tri(0, prev[k]!, cur[k]!, prev[k1]!); if (!last) acc.tri(0, prev[k1]!, cur[k]!, cur[k1]!); }
      }
      prev = cur;
    }
  };
  cap(rowOf[0]!, S[0]!.s, 1, 0.05); cap(rowOf[S.length - 1]!, S[S.length - 1]!.s, -1, 0.035);
  const lower = acc.geo();

  /* ---- 窓の枠（キャビン）：窓の下の線より上。窓の形は、あとで画像の抜き型にする ---- */
  const HC = 10, NC = 2 * (HC - 1);
  const cabins: THREE.BufferGeometry[] = [];
  const panesOf: { front?: { a0: number; a1: number; zw: [number, number][] }; back?: { a0: number; a1: number; zw: [number, number][] } }[] = [];
  const ARC = 1.7 * L, Zm = half;
  runs.forEach((run, ri) => {
    // この区間の断面の位置（点を増やす）
    const pts: St[] = S.slice(run.i0, run.i1 + 1).map((p) => ({ ...p }));
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!, b = pts[i + 1]!, n = Math.floor(Math.hypot(b.s - a.s, b.y - a.y) / 0.16);
      for (let k = n; k >= 1; k--) { const t = k / (n + 1); pts.splice(i + 1, 0, { s: lerp(a.s, b.s, t), y: lerp(a.y, b.y, t) }); }
      i += n;
    }
    const ca = new Acc(); const arc: number[] = [0], zrs: number[] = [], ys: number[] = [];
    pts.forEach((p, i) => {
      if (i) arc.push(arc[i - 1]! + Math.hypot(p.s - pts[i - 1]!.s, p.y - pts[i - 1]!.y));
      const h = hw(p.s), sh = shelf(run, p.s), y0 = sh - 0.12, z0 = h * 0.986;
      const yG = Math.max(y0 + 0.05, p.y - 0.04), yF = Math.max(p.y, yG + 0.002) + 0.003, zr = z0 - clamp(0.26 * (yG - y0), 0, 0.2 * h);
      const G: V2 = [zr, yG], P0: V2 = [z0, y0], E: V2 = [zr * 0.5, lerp(yG, yF, 0.78)];
      const a = round(P0, G, E, 0.075, 4); // 5点。真ん中（2番）で窓の面と屋根の面の画像の座標を切り替える
      const u = (p.s / L), ut = ri === 0 ? arc[i]! / ARC : 0.999;
      const side = (y: number) => 0.5 * (y / H);
      const topV = (z: number) => 0.5 + 0.5 * (z + Zm) / (2 * Zm);
      const half: [number, number, number, number][] = [ // z, y, u, v
        [0, y0, u, side(y0)], [P0[0], P0[1], u, side(P0[1])],
        [a[0]![0], a[0]![1], u, side(a[0]![1])], [a[1]![0], a[1]![1], u, side(a[1]![1])], [a[2]![0], a[2]![1], u, side(a[2]![1])],
        [a[2]![0], a[2]![1], ut, topV(a[2]![0])], [a[3]![0], a[3]![1], ut, topV(a[3]![0])], [a[4]![0], a[4]![1], ut, topV(a[4]![0])],
        [E[0], E[1], ut, topV(E[0])], [0, yF, ut, topV(0)],
      ];
      for (let k = 0; k < HC; k++) ca.v(p.s, half[k]![1], half[k]![0], half[k]![2], half[k]![3]);
      for (let k = HC - 2; k >= 1; k--) ca.v(p.s, half[k]![1], -half[k]![0], half[k]![2], k >= 5 ? topV(-half[k]![0]) : half[k]![3]);
      zrs.push(zr); ys.push(p.y);
    });
    for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < NC; k++) {
      const a = i * NC + k, b = (i + 1) * NC + k, k1 = (k + 1) % NC, a1 = i * NC + k1, b1 = (i + 1) * NC + k1;
      const m = k >= 5 && k <= 12 ? 1 : 0; // 屋根の面は別の素材（2トーンの屋根）
      ca.tri(m, a, b, a1); ca.tri(m, a1, b, b1);
    }
    const g = ca.geo();
    // 窓の面と屋根の面の境目（同じ位置の2点）は、法線をそろえる
    const nrm = g.getAttribute("normal") as THREE.BufferAttribute;
    for (let i = 0; i < pts.length; i++) for (const m of [0, 1]) {
      const A = i * NC + 4, B = i * NC + 5, ia = m ? NC - 4 : A; void ia;
      const pa = m ? i * NC + (NC - 4) : A, pb = m ? i * NC + (NC - 5) : B; // 反対側の境目は、後ろ側の点列の途中にある
      const nx = nrm.getX(pa) + nrm.getX(pb), ny = nrm.getY(pa) + nrm.getY(pb), nz = nrm.getZ(pa) + nrm.getZ(pb), l = Math.hypot(nx, ny, nz) || 1;
      nrm.setXYZ(pa, nx / l, ny / l, nz / l); nrm.setXYZ(pb, nx / l, ny / l, nz / l);
    }
    cabins.push(g);
    // フロントガラスとリアガラスの範囲（画像の座標：弧の長さ）
    if (ri === 0) {
      const ptsShelf = pts.map((p) => shelf(run, p.s));
      const find = (f: (i: number) => boolean, from: number, to: number) => { const d = from <= to ? 1 : -1; for (let i = from; i !== to + d; i += d) if (f(i)) return i; return -1; };
      const pane: { front?: { a0: number; a1: number; zw: [number, number][] }; back?: { a0: number; a1: number; zw: [number, number][] } } = {};
      const zwAt = (i0: number, i1: number) => { const o: [number, number][] = []; for (let i = i0; i <= i1; i++) o.push([arc[i]! / ARC, zrs[i]! - 0.1]); return o; };
      const w0 = inp.windows[0]!, hTopF = clamp(w0[1]![1] * H, belt + 0.1, run.top - 0.06);
      const fa = find((i) => pts[i]!.s >= run.s0 + 0.11, 0, pts.length - 1), fb = find((i) => pts[i]!.y >= hTopF, 0, pts.length - 1);
      if (fa >= 0 && fb > fa + 1) pane.front = { a0: arc[fa]! / ARC, a1: arc[fb]! / ARC, zw: zwAt(fa, fb) };
      if (!inp.noBack && !inp.open) {
        const wl = inp.windows[inp.windows.length - 1]!, hTopR = clamp(wl[wl.length - 2]![1] * H, belt + 0.1, run.top - 0.06);
        const bb = find((i) => pts[i]!.y - ptsShelf[i]! >= 0.06, pts.length - 1, 0), ba = find((i) => pts[i]!.y >= hTopR, pts.length - 1, 0);
        if (ba >= 0 && bb >= 0 && ba < bb - 1 && ba > (fb >= 0 ? fb : 0)) pane.back = { a0: arc[ba]! / ARC, a1: arc[bb]! / ARC, zw: zwAt(ba, bb) };
      }
      panesOf.push(pane);
    }
  });

  /* ---- 窓の抜き型。横の窓は (前後, 高さ)、前後のガラスは (弧の長さ, 横)。inv=false は白がガラス以外 ---- */
  const tz = (z: number) => (1 - (0.5 + 0.5 * (z + Zm) / (2 * Zm))) * 512;
  const paneFill = (mx: CanvasRenderingContext2D, p?: { zw: [number, number][] }) => {
    if (!p) return;
    mx.beginPath(); p.zw.forEach(([u, w], i) => (i ? mx.lineTo(u * 512, tz(-w)) : mx.moveTo(u * 512, tz(-w))));
    for (let i = p.zw.length - 1; i >= 0; i--) mx.lineTo(p.zw[i]![0] * 512, tz(p.zw[i]![1]));
    mx.closePath(); mx.fill();
  };
  const drawMask = (inv: boolean) => {
    const [mc, mx] = canvas(512, 512);
    mx.fillStyle = inv ? "#000" : "#fff"; mx.fillRect(0, 0, 512, 512); mx.fillStyle = inv ? "#fff" : "#000";
    for (const poly of inp.windows) { mx.beginPath(); poly.forEach(([u, h], i) => (i ? mx.lineTo(u * 512, (1 - 0.5 * h) * 512) : mx.moveTo(u * 512, (1 - 0.5 * h) * 512))); mx.closePath(); mx.fill(); }
    paneFill(mx, panesOf[0]?.front); paneFill(mx, panesOf[0]?.back);
    return mc;
  };
  const mask = drawMask(false), maskInv = drawMask(true);

  return { lower, cabins, mask, maskInv, hw, yb, arch, surf, runs, belt, topAt, noseY, tailY, roofY };
}
