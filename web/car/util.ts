// 車の3Dモデルを作る共通の道具。three.js はこのフォルダ全体で、3Dを選んだ人にだけ読み込む（stage3d.js に入る）
import * as THREE from "three";

export type V2 = [number, number];
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const sstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a || 1), 0, 1); return t * t * (3 - 2 * t); };

/** 折れ線の角を切り落としてなめらかにする（両端は動かさない） */
export function chaikin(pts: V2[], iters: number): V2[] {
  let p = pts;
  for (let k = 0; k < iters; k++) {
    const q: V2[] = [p[0]!];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i]!, b = p[i + 1]!;
      q.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    q.push(p[p.length - 1]!); p = q;
  }
  return p;
}
/** 2次ベジェ。n+1 個の点を返す */
export function bez(a: V2, c: V2, b: V2, n: number): V2[] {
  const out: V2[] = [];
  for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]); }
  return out;
}
/** 角 c を、半径 r（目安）で丸める。前後の点 a, b との距離の 45% までに収める。n+1 個の点 */
export function round(a: V2, c: V2, b: V2, r: number, n = 4): V2[] {
  const da = Math.hypot(a[0] - c[0], a[1] - c[1]) || 1, db = Math.hypot(b[0] - c[0], b[1] - c[1]) || 1, t = Math.min(r, 0.45 * da, 0.45 * db);
  return bez([c[0] + ((a[0] - c[0]) / da) * t, c[1] + ((a[1] - c[1]) / da) * t], c, [c[0] + ((b[0] - c[0]) / db) * t, c[1] + ((b[1] - c[1]) / db) * t], n);
}

/** 頂点と面をためて、素材ごとの面の組（groups）を持つ BufferGeometry にする */
export class Acc {
  p: number[] = []; uv: number[] = []; f: number[][] = [[], [], [], []];
  v(x: number, y: number, z: number, u = 0, w = 0) { this.p.push(x, y, z); this.uv.push(u, w); return this.p.length / 3 - 1; }
  tri(m: number, a: number, b: number, c: number) { this.f[m]!.push(a, b, c); }
  /** 2つの輪（長さ n の頂点列）のあいだに帯を張る。a→b の向きは、輪が上へ進み、b が +x 側のときに外向き */
  geo(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    const idx: number[] = []; let start = 0;
    this.f.forEach((a, m) => { if (a.length) { g.addGroup(start, a.length, m); for (const i of a) idx.push(i); start += a.length; } });
    g.setIndex(idx); g.computeVertexNormals(); return g;
  }
}
export function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")!];
}
