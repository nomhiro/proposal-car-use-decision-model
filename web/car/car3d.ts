// クルマの3Dモデル。実車の写真やロゴは使わず、寸法表（spec.ts）と横の輪郭（silhouette.ts）から曲面を組む。
// 前が -x を向き、地面が y=0。単位はm。
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Car } from "../../src/shared/cars";
import { look } from "../../src/shared/look";
import { ROOF, WINDOW } from "../../src/shared/silhouette";
import { buildBody } from "./body";
import { dims } from "./spec";
import { makeDecals, type Decals } from "./decals";
import { canvas, clamp, sstep, type V2 } from "./util";

const FONT = '"M PLUS Rounded 1c", "BIZ UDPGothic", sans-serif';
function texOf(c: HTMLCanvasElement) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function fitText(x: CanvasRenderingContext2D, text: string, cx: number, y: number, maxW: number, size: number, weight = 800) {
  let s = size; x.font = `${weight} ${s}px ${FONT}`;
  while (x.measureText(text).width > maxW && s > 16) { s -= 3; x.font = `${weight} ${s}px ${FONT}`; }
  x.fillText(text, cx, y);
}

export interface Kit {
  paint(c: string): THREE.MeshPhysicalMaterial; glass: THREE.Material; rubber: THREE.Material; rim: THREE.Material; trim: THREE.Material; chrome: THREE.Material;
  head: THREE.Material; tail: THREE.Material; shadow: THREE.Material; glow: THREE.Material; disc: THREE.Material; cal: THREE.Material; dark: THREE.Material; seat: THREE.Material; inner: THREE.Material; lens: THREE.Material; amber: THREE.Material;
  dec: Decals;
  disposables: { dispose(): void }[];
}
/** env を渡すと、塗装・ガラス・メッキだけ、その背景を映す（会場の照明とは別） */
export function makeKit(env?: THREE.Texture): Kit {
  const E = env ? { envMap: env } : {};
  const paints = new Map<string, THREE.MeshPhysicalMaterial>(), disposables: { dispose(): void }[] = [];
  const keep = <M extends { dispose(): void }>(m: M) => { disposables.push(m); return m; };
  const blob = (() => {
    const [c, x] = canvas(128, 128), g = x.createRadialGradient(64, 64, 6, 64, 64, 64);
    g.addColorStop(0, "rgba(0,0,0,.85)"); g.addColorStop(0.55, "rgba(0,0,0,.5)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return keep(new THREE.CanvasTexture(c));
  })();
  const beam = (() => { // ヘッドライトが床を照らす形。車の側（左）が明るく、先へ行くほど広がって消える
    const [c, x] = canvas(256, 128), img = x.createImageData(256, 128);
    for (let py = 0; py < 128; py++) for (let px = 0; px < 256; px++) {
      const u = px / 255, w = (py - 63.5) / 63.5, spread = 0.3 + 0.7 * u, a = Math.max(0, 1 - (w / spread) ** 2) * (1 - u) ** 1.4 * Math.min(1, u * 8);
      const o = (py * 256 + px) * 4; img.data[o] = 255; img.data[o + 1] = 238; img.data[o + 2] = 205; img.data[o + 3] = Math.round(a * 255);
    }
    x.putImageData(img, 0, 0); return keep(new THREE.CanvasTexture(c));
  })();
  return {
    paint(c) {
      if (!paints.has(c)) {
        const col = new THREE.Color(c), hsl = { h: 0, s: 0, l: 0 }; col.getHSL(hsl); if (hsl.l > 0.5) col.setHSL(hsl.h, hsl.s, 0.5); // 白い車がスポットで飛ばないように
        paints.set(c, keep(new THREE.MeshPhysicalMaterial({ color: col, metalness: 0.4, roughness: 0.42, clearcoat: 0.8, clearcoatRoughness: 0.28, ...E, envMapIntensity: env ? 0.8 : 1 })));
      }
      return paints.get(c)!;
    },
    glass: keep(new THREE.MeshPhysicalMaterial({ color: 0x0a1016, metalness: 0.5, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.62, depthWrite: false, envMapIntensity: 1.6, ...E })),
    rubber: keep(new THREE.MeshStandardMaterial({ color: 0x121316, roughness: 0.9 })),
    rim: keep(new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.9, roughness: 0.28, ...E })),
    trim: keep(new THREE.MeshStandardMaterial({ color: 0x14171a, metalness: 0.2, roughness: 0.62 })),
    chrome: keep(new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.12, ...E })),
    head: keep(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1d0, emissiveIntensity: 0.5 })),
    tail: keep(new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff1428, emissiveIntensity: 1.6 })),
    amber: keep(new THREE.MeshStandardMaterial({ color: 0x3a1a00, emissive: 0xff9a1a, emissiveIntensity: 0.8 })),
    disc: keep(new THREE.MeshStandardMaterial({ color: 0x5a5f66, metalness: 0.85, roughness: 0.45 })),
    cal: keep(new THREE.MeshStandardMaterial({ color: 0xc8201f, metalness: 0.3, roughness: 0.4 })),
    dark: keep(new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.95 })),
    seat: keep(new THREE.MeshStandardMaterial({ color: 0x1f2227, roughness: 0.9 })),
    inner: keep(new THREE.MeshStandardMaterial({ color: 0x101215, roughness: 0.95, side: THREE.BackSide })),
    lens: keep(new THREE.MeshPhysicalMaterial({ color: 0x1b2128, metalness: 0.2, roughness: 0.05, clearcoat: 1, ...E })),
    shadow: keep(new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false })),
    glow: keep(new THREE.MeshBasicMaterial({ map: beam, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.38 })),
    dec: makeDecals(keep, env),
    disposables,
  };
}
function plateTexture(car: Car) {
  const [c, x] = canvas(256, 80);
  x.fillStyle = car.kei ? "#f1cd35" : "#f3f5f0"; x.beginPath(); x.roundRect(3, 3, 250, 74, 10); x.fill();
  x.strokeStyle = car.kei ? "#2a2a1e" : "#2c6a40"; x.lineWidth = 5; x.stroke();
  x.fillStyle = car.kei ? "#1f2318" : "#1f6a3c"; x.textAlign = "center"; x.textBaseline = "middle"; fitText(x, car.name, 128, 44, 224, 40);
  return texOf(c);
}

/** 部品をためて、素材ごとに1つのメッシュにまとめる（描画の回数を減らす） */
class Parts {
  private by = new Map<THREE.Material, THREE.BufferGeometry[]>();
  constructor(private g: THREE.Group) {}
  add(m: THREE.Material, geo: THREE.BufferGeometry, pos?: [number, number, number], rot?: [number, number, number], scale?: [number, number, number]) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot ?? [0, 0, 0])));
    geo.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...(pos ?? [0, 0, 0])), q, new THREE.Vector3(...(scale ?? [1, 1, 1]))));
    if (!this.by.has(m)) this.by.set(m, []); this.by.get(m)!.push(geo);
  }
  box(m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, rot?: [number, number, number]) { this.add(m, new THREE.BoxGeometry(w, h, d), [x, y, z], rot); }
  /** 楕円体（丸みのある灯火やミラー）。sx, sy, sz は半径 */
  ell(m: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number, rot?: [number, number, number], seg = 14) { this.add(m, new THREE.SphereGeometry(1, seg, Math.ceil(seg / 2)), [x, y, z], rot, [sx, sy, sz]); }
  /** 点列に沿って細い棒を並べる（ルーフレール、ワイパーなど） */
  strip(m: THREE.Material, pts: [number, number, number][], w: number, h: number) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = new THREE.Vector3(...pts[i]!), b = new THREE.Vector3(...pts[i + 1]!), dir = b.clone().sub(a), len = dir.length();
      if (len < 1e-4) continue;
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir.normalize());
      const geo = new THREE.BoxGeometry(len + 0.004, h, w); geo.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
      if (!this.by.has(m)) this.by.set(m, []); this.by.get(m)!.push(geo);
    }
  }
  flush(cast = true) {
    for (const [m, list] of this.by) {
      const geo = mergeGeometries(list.map((l) => { l.deleteAttribute("uv1"); return l; }), false)!; list.forEach((l) => l.dispose());
      const o = new THREE.Mesh(geo, m); o.castShadow = cast; this.g.add(o);
    }
    this.by.clear();
  }
}

export interface Built { g: THREE.Group; wheels: THREE.Object3D[]; wheel: number; plate: THREE.Texture; plateMat: THREE.Material; free: { dispose(): void }[] }

/** 前が -x を向いた車を組む。単位はm。detail: 0=軽め 1=ふつう */
export function buildCar(car: Car, kit: Kit, detail = 1): Built {
  const k = look(car), shape = k.shape ?? car.body, d = dims(car);
  const L = car.length / 1000, H = car.height / 1000, W = d.W, R = d.R, big = shape === "suv" || shape === "jeep";
  const roof = ROOF[shape], win = WINDOW[shape];
  const sharp = ["box", "tall", "square", "van", "truck", "jeep", "minivan"].includes(shape);
  const sporty = shape === "coupe" || shape === "open";
  const clear = sporty ? 0.115 : big ? 0.2 : shape === "van" || shape === "truck" ? 0.17 : 0.14;
  const fr = shape === "van" || shape === "truck" ? 0.34 : car.kei || shape === "minivan" || shape === "tall" ? 0.42 : sporty ? 0.46 : 0.45;
  const fo = (L - d.WB) * fr, ax = [fo, fo + d.WB];
  const belt = shape === "open" ? (roof[5]![1] + 0.004) * H : (win[0]![0]![1] - 0.015) * H;
  const cutS = shape === "sedan" ? L * 0.84 : shape === "coupe" ? L * 0.88 : undefined;
  const body = buildBody({
    L, H, W, clear, belt, cutS, roof: roof.map(([u, h]) => [u * L, h * H] as V2), windows: win,
    wheels: ax.map((s) => ({ s, r: R, tw: d.tireW })), clad: !!k.clad, open: shape === "open", truck: shape === "truck", sharp,
    front: sporty ? 0.9 : sharp ? 0.55 : 0.75, rear: sporty ? 0.75 : sharp ? 0.5 : 0.65, c0f: sharp ? 0.8 : 0.6, c0r: sharp ? 0.82 : 0.72, noBack: shape === "open" || shape === "truck",
  });
  const paint = k.paint ?? car.color, paintM = kit.paint(paint), g = new THREE.Group(), free: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(o: T) => { free.push(o); return o; };
  const sx = (s: number) => s - L / 2; // 前が -x
  g.add(new THREE.Group());
  const holder = new THREE.Group(); holder.position.x = -L / 2; g.add(holder); // 以降の座標は、前から測った s

  // 下の車体
  // 陰影を頂点の色に焼き込む：地面ぎわと、ホイールアーチのまわりを暗くして、車体を地面に落ち着かせる
  { const pos = body.lower.getAttribute("position") as THREE.BufferAttribute, col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const s = pos.getX(i), y = pos.getY(i), b = body.yb(s); let a = 0.4 + 0.6 * sstep(b, b + 0.36, y);
      for (const ws of ax) a *= 0.46 + 0.54 * sstep(R + 0.05, R + 0.26, Math.hypot(s - ws, y - R));
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = a;
    }
    body.lower.setAttribute("color", new THREE.BufferAttribute(col, 3)); }
  const vc = <M extends THREE.Material>(m: M) => { const c = own(m.clone()) as M & { vertexColors: boolean }; c.vertexColors = true; return c; };
  const paintV = vc(paintM), trimV = vc(kit.trim);
  const lowerMesh = new THREE.Mesh(own(body.lower), [paintV, trimV, trimV, paintV]); lowerMesh.castShadow = true; holder.add(lowerMesh);
  // 窓の枠：塗装と、ガラスを同じ形で重ねる。窓の抜き型で出し分ける
  const mk = (c: HTMLCanvasElement) => { const t = own(new THREE.CanvasTexture(c)); t.anisotropy = 4; return t; };
  const maskT = mk(body.mask), maskI = mk(body.maskInv);
  const masked = (m: THREE.MeshPhysicalMaterial, t: THREE.Texture) => { const c = own(m.clone()); c.alphaMap = t; c.alphaTest = 0.5; return c; };
  const paintC = masked(paintM, maskT), roofC = k.roof ? masked(kit.paint(k.roof), maskT) : paintC, glassC = masked(kit.glass as THREE.MeshPhysicalMaterial, maskI);
  for (const cg of body.cabins) {
    own(cg);
    const a = new THREE.Mesh(cg, [paintC, roofC]); a.castShadow = true; holder.add(a);
    const b = new THREE.Mesh(cg, [glassC, glassC]); b.renderOrder = 2; holder.add(b);
    if (body.runs.length) holder.add(new THREE.Mesh(cg, kit.inner));
  }
  const P = new Parts(holder);
  // ---- 細部 ----
  const hw = body.hw, noseY = body.noseY, tailY = body.tailY, bLow = body.yb(0);
  const lo = clear + 0.02, sporty2 = sporty, kei = car.kei, tall = ["box", "tall", "van", "minivan", "square", "jeep", "suv"].includes(shape);
  /** 前（rear=false）か後ろの端で、横の位置 z が車体の縁にあたる s と、縁の向き（平面の角度） */
  const edge = (z: number, rear: boolean) => {
    let a = 0, b = L * 0.45; const h = (x: number) => hw(rear ? L - x : x);
    for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if (h(m) < z) a = m; else b = m; }
    const x = b, dh = (h(x + 0.02) - h(Math.max(0, x - 0.02))) / 0.04;
    return { s: rear ? L - x : x, ang: Math.atan2(1, dh) };
  };
  const FZ = -0.012, RZ = L + 0.012, D = kit.dec;
  /** 楕円体の表面の一部に模様を貼る（front: 前を向く面、そうでなければ後ろ向き）。flip は、模様の外側が右になるよう左右を入れ替える */
  const patch = (front: boolean, flip: boolean, A: number, B: number) => {
    const g = own(new THREE.SphereGeometry(1, 26, 10, front ? -A : Math.PI - A, 2 * A, Math.PI / 2 - B, 2 * B)), uv = g.getAttribute("uv") as THREE.BufferAttribute;
    if (flip) for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    return g;
  };
  /** 前を向いた薄い面（グリルなど）。rz はその面の傾き、dd は面の中心から前へ出す量 */
  const facePlane = (m: THREE.Material, w: number, h: number, x: number, y: number, z: number, rz: number, dd: number) => {
    const g = new THREE.PlaneGeometry(w, h); g.rotateY(-Math.PI / 2); P.add(m, g, [x - dd * Math.cos(rz), y - dd * Math.sin(rz), z], [0, 0, rz]);
  };
  // 前の顔：ヘッドライトとグリル、バンパーの下の吸気口
  const faceTop = roof[1]![1] * H, s1 = roof[1]![0] * L, slant = (y: number) => clamp((y - noseY) / Math.max(0.01, faceTop - noseY), 0, 1) * s1, tilt = Math.atan2(s1, Math.max(0.05, faceTop - noseY));
  const lampY = Math.max(noseY + 0.05, faceTop - (tall ? 0.11 : 0.085)), lw = (tall ? 0.14 : 0.19) * (kei ? 0.85 : 1), lh = tall ? 0.085 : 0.066;
  for (const sd of [-1, 1]) {
    const zc = sd * Math.min(hw(0.12) * 0.8, W * 0.36), e = edge(Math.abs(zc), false), es = e.s + slant(lampY);
    const rot: [number, number, number] = [0, sd > 0 ? e.ang : -e.ang, -tilt];
    if (k.round) {
      const rr = kei ? 0.085 : 0.1;
      P.add(kit.lens, new THREE.CylinderGeometry(rr, rr, 0.06, 24), [es - 0.02, lampY - 0.01, zc], [0, rot[1], Math.PI / 2 - tilt]);
      P.add(kit.head, new THREE.CylinderGeometry(rr * 0.74, rr * 0.74, 0.06, 24), [es - 0.04, lampY - 0.01, zc], [0, rot[1], Math.PI / 2 - tilt]);
      P.add(kit.chrome, new THREE.TorusGeometry(rr * 1.02, 0.009, 8, 28), [es - 0.05, lampY - 0.01, zc], [0, rot[1] + Math.PI / 2, -tilt * 0.3]);
      { const g = new THREE.CircleGeometry(rr * 0.73, 28); g.rotateY(-Math.PI / 2); P.add(D.round, g, [es - 0.04 - 0.0315 * Math.cos(tilt), lampY - 0.01 + 0.0315 * Math.sin(tilt), zc], [0, rot[1], -tilt]); }
    } else {
      P.ell(kit.lens, 0.065, lh, lw, es - 0.03, lampY, zc, rot);
      P.add(D.head, patch(true, sd < 0, 1.0, 0.85), [es - 0.03, lampY, zc], rot, [0.065 * 1.012, lh * 1.012, lw * 1.012]);
    }
    if (!kei && !tall && !sporty2) { const e2 = edge(Math.abs(zc) * 0.97, false); P.ell(kit.lens, 0.03, 0.03, 0.05, e2.s + 0.01, lo + 0.1, sd * Math.abs(zc) * 0.97, [0, rot[1], 0]); P.ell(kit.head, 0.02, 0.018, 0.035, e2.s - 0.006, lo + 0.1, sd * Math.abs(zc) * 0.97, [0, rot[1], 0], 10); }
  }
  const gw = W * (tall ? 0.38 : sporty2 ? 0.34 : 0.3), gy = lampY - 0.02, gs = slant(gy) + FZ, gr: [number, number, number] = [0, 0, -tilt];
  if (shape === "jeep") { for (let i = -3; i <= 3; i++) P.box(kit.trim, 0.04, 0.22, 0.05, gs - 0.01, faceTop - 0.2, i * 0.075); P.box(kit.chrome, 0.045, 0.022, gw * 1.05, gs - 0.012, faceTop - 0.07, 0); }
  else if (shape === "minivan" || shape === "suv" || shape === "cross") { P.box(kit.trim, 0.05, tall ? 0.14 : 0.1, gw * 1.7, gs, gy - 0.02, 0, gr); P.box(kit.chrome, 0.06, 0.02, gw * 1.75, gs - 0.006, gy + (tall ? 0.045 : 0.03), 0, gr); P.box(kit.chrome, 0.06, 0.016, gw * 1.75, gs - 0.006, gy - 0.06, 0, gr); }
  else if (!sporty2) { P.box(kit.trim, 0.05, 0.075, gw * 1.5, gs, gy - 0.01, 0, gr); P.box(kit.chrome, 0.058, 0.012, gw * 1.45, gs - 0.004, gy + 0.02, 0, gr); }
  P.box(kit.trim, 0.05, 0.07, W * (sporty2 ? 0.5 : 0.42), FZ, lo + 0.17, 0);
  if (shape === "minivan" || shape === "suv" || shape === "cross") facePlane(D.grille, gw * 1.7 - 0.03, (tall ? 0.14 : 0.1) - 0.03, gs, gy - 0.02, 0, -tilt, 0.0255);
  else if (!sporty2 && shape !== "jeep") facePlane(D.grille, gw * 1.5 - 0.02, 0.075 - 0.016, gs, gy - 0.01, 0, -tilt, 0.0255);
  facePlane(D.intake, W * (sporty2 ? 0.5 : 0.42) - 0.03, 0.07 - 0.014, FZ, lo + 0.17, 0, 0, 0.0255);
  if (sporty2) P.box(kit.trim, 0.07, 0.02, W * 0.5, 0.0, lo - 0.01, 0); // スプリッター
  const plateY = lo + 0.2;
  // 後ろの顔：テールライトと、バンパー
  const rear = shape === "van" || shape === "truck" || shape === "box" || shape === "tall" || shape === "jeep" || shape === "minivan" || shape === "suv" || shape === "square";
  const tw0 = rear ? 0.14 : 0.12, tY = Math.max(lo + 0.3, Math.min(body.topAt(L - 0.05) - 0.1, belt - 0.05)), tz = rear ? hw(L - 0.05) - 0.1 : W * 0.3;
  for (const sd of [-1, 1]) {
    const zc = sd * tz, e = edge(Math.abs(zc), true), rot: [number, number, number] = [0, sd > 0 ? -e.ang : e.ang, 0];
    const ry = rear ? 0.16 : 0.055, rz = tw0 * (rear ? 0.4 : 1), ty = rear ? tY - 0.02 : tY;
    P.ell(D.tailLens, 0.04, ry, rz, e.s + 0.004, ty, zc, rot);
    P.add(rear ? D.tailTall : D.tail, patch(false, sd > 0, 1.0, 0.85), [e.s + 0.004, ty, zc], rot, [0.04 * 1.012, ry * 1.012, rz * 1.012]);
    if (shape === "van" || shape === "truck") P.ell(kit.lens, 0.03, 0.04, 0.05, e.s - 0.002, tY - 0.28, zc, rot, 10);
  }
  if (shape === "lift") P.box(kit.tail, 0.03, 0.02, W * 0.5, RZ - 0.004, tY, 0); // 車幅いっぱいの赤い線
  P.box(kit.trim, 0.05, 0.08, W * 0.5, RZ, lo + 0.17, 0);
  if (sporty2 || shape === "hatch" || shape === "lift") for (const sd of [-1, 1]) P.add(kit.chrome, new THREE.CylinderGeometry(0.036, 0.036, 0.09, 16), [L + 0.01, lo + 0.07, sd * (sporty2 ? 0.52 : 0.62) * (shape === "hatch" || shape === "lift" ? 0.9 : 1) * (W / 1.74)], [0, 0, Math.PI / 2]);
  // 横：ドアの合わせ目、取っ手、ミラー、窓の下の線
  const all = win.flat(), u0 = Math.min(...all.map((p) => p[0])), u1 = Math.max(...all.map((p) => p[0]));
  const bz = (s: number) => hw(s) * 1.0; // 腰のあたりの横幅
  const yTop = belt - 0.01, yBot = body.yb(L / 2) + 0.07;
  const seams: number[] = [u0 * L - 0.04];
  if (win.length > 1 && shape !== "truck" && shape !== "open") for (let i = 0; i < win.length - 1; i++) seams.push(((Math.max(...win[i]!.map((p) => p[0])) + Math.min(...win[i + 1]!.map((p) => p[0]))) / 2) * L);
  seams.push(Math.min(L - 0.3, u1 * L + (win.length > 1 ? 0.02 : 0.12)));
  const handles: number[] = [];
  seams.forEach((sm, i) => { if (i > 0) handles.push(sm - 0.1); });
  for (const sd of [-1, 1]) {
    for (const sm of seams) P.box(kit.dark, 0.006, yTop - yBot, 0.006, sm, (yTop + yBot) / 2, sd * (bz(sm) + 0.0005));
    // 前のフェンダーと、ドアの下の合わせ目
    P.box(kit.dark, seams[seams.length - 1]! - seams[0]!, 0.006, 0.006, (seams[0]! + seams[seams.length - 1]!) / 2, yBot, sd * (bz((seams[0]! + seams[seams.length - 1]!) / 2) + 0.0005));
    for (const hs of handles) P.box(car.slide && hs > L * 0.45 ? kit.trim : kit.paint(paint), 0.11, 0.022, 0.02, hs, belt - 0.085, sd * (bz(hs) + 0.006));
    // ミラー
    const ms = u0 * L + 0.04, mz = sd * (bz(ms) + 0.1);
    P.ell(kit.paint(paint), 0.06, 0.05, 0.1, ms, belt + 0.075, mz, [0, 0, 0], 12);
    P.box(kit.trim, 0.05, 0.03, 0.09, ms + 0.02, belt + 0.03, sd * (bz(ms) + 0.03));
  }
  // 窓の下の線（めっきの細い帯）
  if (!sporty2 || shape === "coupe") for (const sd of [-1, 1]) P.box(kit.chrome, (u1 - u0) * L * 0.92, 0.016, 0.012, ((u0 + u1) / 2) * L, belt + 0.004, sd * (bz(((u0 + u1) / 2) * L) + 0.0008));
  // ホイールアーチの縁（樹脂の黒いフェンダー）
  if (k.clad) for (const s0 of ax) for (const sd of [-1, 1]) P.add(kit.trim, archRibbon(s0, R + 0.069, 0.045, sd, L), [0, R, sd * (hw(s0) * 0.985 + 0.004)]);
  // ボンネットと荷室のふたの合わせ目：車体の表面にそって細い黒い線を引く
  { const dk = kit.dark, run = body.runs[0];
    if (run) {
      const sA = run.s0 - 0.04, sB = Math.max(0.2, s1 + 0.12), f = sporty2 ? 0.7 : 0.8;
      if (sA - sB > 0.3) {
        const line = (pts: [number, number][]) => P.strip(dk, pts.map(([ss, zz]) => [ss, body.surf(ss, zz) + 0.0035, zz] as [number, number, number]), 0.005, 0.003);
        for (const sd of [-1, 1]) { const pts: [number, number][] = []; for (let i = 0; i <= 9; i++) { const ss = sB + ((sA - sB) * i) / 9; pts.push([ss, sd * f * hw(ss)]); } line(pts); }
        const cr: [number, number][] = []; for (let i = 0; i <= 10; i++) cr.push([sB, ((i / 5 - 1) * f) * hw(sB)]); line(cr);
      }
    }
    const rn = body.runs[body.runs.length - 1];
    if (rn && (shape === "coupe" || shape === "lift") && L - rn.s1 > 0.3) {
      const sT = rn.s1 + 0.02, f = 0.84, pts: [number, number][] = []; for (let i = 0; i <= 10; i++) pts.push([sT, ((i / 5 - 1) * f) * hw(sT)]);
      P.strip(dk, pts.map(([ss, zz]) => [ss, body.surf(ss, zz) + 0.0035, zz] as [number, number, number]), 0.005, 0.003);
      for (const sd of [-1, 1]) { const q: [number, number][] = []; for (let i = 0; i <= 6; i++) { const ss = sT + ((L - 0.1 - sT) * i) / 6; q.push([ss, sd * f * hw(ss)]); } P.strip(dk, q.map(([ss, zz]) => [ss, body.surf(ss, zz) + 0.0035, zz] as [number, number, number]), 0.005, 0.003); }
    }
  }
  // 給油口のふた（後ろの右側）
  { const fs = (ax[1]! + L) / 2 + 0.08;
    if (body.runs.length && L - ax[1]! > R + 0.42 && !sporty2) P.add(kit.dark, new THREE.TorusGeometry(0.058, 0.0028, 6, 24), [fs, belt - 0.14, hw(fs) + 0.0012]);
  }
  // 屋根：ルーフレール、アンテナ、リアスポイラー、ワイパー
  const rails = shape === "wagon" || shape === "suv" || shape === "cross" || shape === "lift" && false;
  const run0 = body.runs[0], runN = body.runs[body.runs.length - 1];
  if (run0 && runN && !sporty2) {
    const s0 = run0.s0 + (runN.s1 - run0.s0) * 0.2, s1 = runN.s0 + (runN.s1 - runN.s0) * 0.82;
    if (rails) for (const sd of [-1, 1]) {
      const pts: [number, number, number][] = []; for (let i = 0; i <= 12; i++) { const s = s0 + ((s1 - s0) * i) / 12; pts.push([s, body.topAt(s) - 0.018, sd * hw(s) * 0.62]); }
      P.strip(kit.trim, pts, 0.03, 0.022);
    }
    if (!kei) P.ell(kit.trim, 0.09, 0.03, 0.024, run0.s0 + (runN.s1 - run0.s0) * 0.62, body.topAt(run0.s0 + (runN.s1 - run0.s0) * 0.62) + 0.01, 0, [0, 0, 0], 10);
  }
  if (shape === "coupe") {
    P.box(kit.paint(paint), 0.2, 0.035, W * 0.78, L - 0.2, body.topAt(L - 0.2) + 0.045, 0, [0, 0, 0.12]);
    for (const sd of [-1, 1]) P.box(kit.trim, 0.04, 0.05, 0.03, L - 0.2, body.topAt(L - 0.2) + 0.012, sd * W * 0.26);
  }
  if (runN && ["hatch", "lift", "wagon", "cross", "suv", "minivan", "box", "tall"].includes(shape)) {
    const wl = win[win.length - 1]!, top = wl.reduce((m, p) => (p[1] > m[1] ? p : m), wl[0]!), sp = Math.min(L - 0.05, Math.max(top[0] * L + 0.1, runN.s1 - 0.5)), sl = Math.atan2(body.topAt(sp + 0.05) - body.topAt(sp - 0.05), 0.1);
    const se = top[0] * L - 0.02, sy = body.topAt(se) + 0.016, tl = clamp(Math.atan2(body.topAt(se) - body.topAt(se - 0.1), 0.1), -0.2, 0.05) - 0.08; void sl; void sp;
    P.ell(paintM, 0.085, 0.013, W * 0.31, se + 0.045, sy, 0, [0, 0, tl], 16);
    for (const sd of [-1, 1]) P.box(kit.trim, 0.05, 0.02, 0.012, se, sy - 0.012, sd * W * 0.27);
  }
  if (run0) for (const [zz, ln] of [[-0.12, 0.62], [-0.62, 0.55]] as const) { const sA = run0.s0 + 0.08, zr = hw(sA) * 0.7; void zr; const x0 = sA + 0.12, x1 = sA + 0.02; P.strip(kit.dark, [[x0, body.topAt(x0) + 0.003, zz * W * 0.6 * (ln / ln)], [x1, body.topAt(x1) + 0.003, zz * W * 0.6 * (ln / ln) - ln * 0.28]], 0.012, 0.006); }
  // スペアタイヤ（背面）
  if (k.spare) {
    const sp = new THREE.LatheGeometry([new THREE.Vector2(0.2, -0.11), new THREE.Vector2(0.3, -0.115), new THREE.Vector2(0.345, -0.08), new THREE.Vector2(0.352, 0), new THREE.Vector2(0.345, 0.08), new THREE.Vector2(0.3, 0.115), new THREE.Vector2(0.2, 0.11)], 28);
    P.add(kit.rubber, sp, [L + 0.14, belt * 0.92, 0], [0, 0, Math.PI / 2]);
    P.add(kit.paint(paint), new THREE.CylinderGeometry(0.205, 0.205, 0.22, 24), [L + 0.14, belt * 0.92, 0], [0, 0, Math.PI / 2]);
    P.box(kit.trim, 0.04, 0.05, 0.1, L + 0.04, belt * 0.92 - 0.3, 0);
  }
  // トラックの荷台：左右と後ろの板
  if (shape === "truck" && runN) {
    const bs = runN.s1 + 0.01, h = 0.26, t = 0.03, deck = noseY * 0 + roof.at(-2)![1] * H;
    for (const sd of [-1, 1]) P.box(paintM, L - bs, h, t, (bs + L) / 2, deck + h / 2, sd * (hw(L * 0.7) - t / 2 - 0.005));
    P.box(paintM, t, h, W - 0.04, L - t / 2, deck + h / 2, 0); P.box(paintM, t, h * 1.15, W - 0.04, bs + t / 2, deck + h * 0.575, 0);
    P.box(kit.trim, L - bs - 0.03, 0.012, W - 0.12, (bs + L) / 2, deck + 0.004, 0);
  }
  // オープンカーの室内（座席が見える）
  if (shape === "open" && body.runs.length >= 2) {
    const a = body.runs[0]!.s1, b = body.runs[1]!.s0, mid = (a + b) / 2;
    P.box(kit.inner, b - a + 0.05, 0.5, W * 0.74, mid, belt - 0.27, 0);
    for (const sd of [-1, 1]) { P.box(kit.seat, 0.14, 0.42, 0.4, mid + 0.14, belt - 0.12, sd * 0.3, [0, 0, -0.18]); P.box(kit.seat, 0.4, 0.12, 0.4, mid - 0.1, belt - 0.2, sd * 0.3); P.ell(kit.seat, 0.05, 0.09, 0.13, mid + 0.23, belt + 0.12, sd * 0.3); }
    P.box(kit.trim, 0.3, 0.12, W * 0.7, a + 0.2, belt - 0.12, 0);
    P.add(kit.trim, new THREE.TorusGeometry(0.17, 0.014, 8, 20), [a + 0.4, belt + 0.1, -0.3], [0, Math.PI / 2, 0.5]);
  }
  // 室内（窓から見える座席とハンドル）
  else if (body.runs.length && detail > 0) {
    const wi = win[0]!, ux = (i: number) => win[i] ? (Math.min(...win[i]!.map((p) => p[0])) + Math.max(...win[i]!.map((p) => p[0]))) / 2 * L : undefined;
    const rows = win.length > 1 && shape !== "truck" ? [ux(0)!, ux(1)!] : [ux(0)!];
    rows.forEach((s0, i) => { for (const sd of [-1, 1]) { P.box(kit.seat, 0.12, 0.45, 0.42, s0 + 0.2, belt + 0.03, sd * 0.36, [0, 0, -0.16]); P.box(kit.seat, 0.45, 0.13, 0.42, s0 - 0.05, belt - 0.2, sd * 0.36); P.ell(kit.seat, 0.05, 0.08, 0.12, s0 + 0.26, belt + 0.31, sd * 0.36, [0, 0, 0], 10); if (i === 1 && !sporty2) break; } });
    void wi;
    const ds = run0 ? run0.s0 + 0.22 : L * 0.3;
    P.box(kit.inner, 0.3, 0.14, W * 0.82, ds, belt - 0.06, 0); P.box(kit.trim, 0.04, 0.03, 0.4, ds + 0.2, belt + 0.03, -0.36, [0, 0, 0.2]);
    P.add(kit.trim, new THREE.TorusGeometry(0.15, 0.014, 8, 20), [ds + 0.2, belt + 0.07, -0.36], [0, Math.PI / 2, 0.45]);
  }
  // ---- 細部ここまで ----
  // ホイール
  const wheels: THREE.Object3D[] = [];
  const zc = (s: number) => body.hw(s) * 0.945 - d.tireW / 2 - 0.012;
  const wg = wheelGeos(d.R, d.rimR, d.tireW, d.wheel, detail > 0 ? 40 : 26); wg.all.forEach((x) => own(x));
  for (const s of ax) for (const z of [-1, 1]) {
    const axle = new THREE.Group(), spin = new THREE.Group(), face = new THREE.Group();
    axle.rotation.x = Math.PI / 2; axle.position.set(s, d.R, z * zc(s)); face.rotation.x = z < 0 ? Math.PI : 0; axle.add(spin); spin.add(face);
    face.add(new THREE.Mesh(wg.tire, kit.rubber), new THREE.Mesh(wg.rim, kit.rim), new THREE.Mesh(wg.disc, kit.disc));
    face.children.forEach((c) => (c.castShadow = true)); holder.add(axle); wheels.push(spin);
  }
  // ブレーキキャリパー（ホイールのすき間から見える、円盤をはさむ部品）。車輪と一緒には回さない
  if (d.wheel !== "steel" && !kei) for (const s of ax) for (const z of [-1, 1]) {
    const th = z * (s < L / 2 ? 0.7 : 0.7), cx = s + (z > 0 ? 1 : -1) * 0, rr = d.rimR * 0.64, zc0 = z * (zc(s) + (d.tireW / 2 - 0.03) - 0.095);
    void th; void cx;
    P.box(sporty2 ? kit.cal : kit.disc, 0.17, d.rimR * 0.3, 0.075, s + rr * Math.cos(0.65), d.R + rr * Math.sin(0.65), zc0, [0, 0, 0.65 - Math.PI / 2]);
  }
  P.flush();
  // ナンバーと、床の影、ヘッドライトの照り
  const plate = plateTexture(car), plateMat = new THREE.MeshBasicMaterial({ map: plate }), pg = new THREE.PlaneGeometry(0.52, 0.16); own(pg);
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(L * 1.18, W * 1.45), kit.shadow); sh.rotation.x = -Math.PI / 2; sh.position.set(L / 2, 0.012, 0); own(sh.geometry); holder.add(sh);
  for (const [x, ry, y] of [[-0.058, -Math.PI / 2, lo + 0.215], [L + 0.058, Math.PI / 2, lo + 0.31]] as const) { const pl = new THREE.Mesh(pg, plateMat); pl.position.set(x, y, 0); pl.rotation.y = ry; holder.add(pl); }
  const gl = new THREE.Mesh(new THREE.PlaneGeometry(4, W * 1.9), kit.glow); gl.rotation.set(-Math.PI / 2, 0, Math.PI); gl.position.set(-1.95, 0.015, 0); own(gl.geometry); holder.add(gl);
  void sx; void clamp;
  return { g, wheels, wheel: d.R, plate, plateMat, free };
}

/** アーチの縁の帯（s の範囲 0.03〜L-0.03 の内側だけ）。z=0 の面に作り、側面へ平行移動して使う */
function archRibbon(s0: number, r: number, w: number, sd: number, L: number) {
  const pos: number[] = [], idx: number[] = [], N = 28;
  for (let i = 0; i <= N; i++) { const th = -0.1 + ((Math.PI + 0.2) * i) / N, c = Math.cos(th), sn = Math.sin(th); for (const rr of [r, r + w]) pos.push(s0 + rr * c, rr * sn + 0, 0); }
  const keep = (i: number) => { const x = s0 + r * Math.cos(-0.1 + ((Math.PI + 0.2) * i) / N), x2 = s0 + (r + w) * Math.cos(-0.1 + ((Math.PI + 0.2) * i) / N); return Math.min(x, x2) > 0.03 && Math.max(x, x2) < L - 0.03; };
  for (let i = 0; i < N; i++) if (keep(i) && keep(i + 1)) { const a = i * 2, b = a + 1, c = a + 2, d = a + 3; if (sd > 0) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2)); g.setIndex(idx); g.computeVertexNormals();
  const n = g.getAttribute("normal") as THREE.BufferAttribute; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 0, sd); return g;
}

/** ホイールの形。中心軸は y。+y がクルマの外側 */
function wheelGeos(R: number, rimR: number, tw: number, style: string, seg: number) {
  const hw = tw / 2;
  // タイヤ：側面がふくらみ、肩が丸い
  const rb = rimR * 0.97, half: [number, number][] = [[rb, 0.86], [rb + (R - rb) * 0.3, 0.97], [rb + (R - rb) * 0.62, 1], [R - 0.022, 0.96], [R - 0.006, 0.8], [R, 0.5]];
  const tireProfile = [...half.map(([r, y]) => new THREE.Vector2(r, -hw * y)), new THREE.Vector2(R, 0), ...[...half].reverse().map(([r, y]) => new THREE.Vector2(r, hw * y))];
  const tire = new THREE.LatheGeometry(tireProfile, seg);
  // リム：外から見える面の皿と、縁
  const lip = 0.012, rr = rimR * 0.985, face = hw - 0.03, parts: THREE.BufferGeometry[] = [];
  const barrel = new THREE.LatheGeometry([new THREE.Vector2(rr - lip, -hw * 0.8), new THREE.Vector2(rr, -hw * 0.78), new THREE.Vector2(rr, face - 0.012), new THREE.Vector2(rr + 0.004, face), new THREE.Vector2(rr - 0.012, face + 0.004)], seg - 8);
  parts.push(barrel);
  const spokeN = style === "steel" ? 0 : style === "ten" ? 10 : style === "mesh" ? 16 : style === "double" ? 10 : 5, spokeW = style === "mesh" ? 0.016 : style === "ten" ? 0.024 : style === "double" ? 0.03 : 0.05;
  const dish = new THREE.CylinderGeometry(rimR * 0.2, rimR * 0.2, 0.02, 20); dish.translate(0, face - 0.045, 0); parts.push(dish);
  if (style === "steel") { const pl = new THREE.CylinderGeometry(rr * 0.97, rr * 0.9, 0.02, 32); pl.translate(0, face - 0.03, 0); parts.push(pl); const cap = new THREE.CylinderGeometry(rimR * 0.34, rimR * 0.34, 0.03, 24); cap.translate(0, face - 0.025, 0); parts.push(cap); }
  for (let i = 0; i < spokeN; i++) {
    const a = (i / spokeN) * Math.PI * 2, len = rr * 0.93 - rimR * 0.16;
    const sp = new THREE.BoxGeometry(len, 0.02, spokeW * (style === "five" ? 1 : 1)); sp.translate(rimR * 0.16 + len / 2, face - 0.03, 0);
    sp.applyMatrix4(new THREE.Matrix4().makeRotationY(a + (style === "double" && i % 2 ? 0.1 : 0)));
    parts.push(sp);
  }
  const rim = mergeGeometries(parts, false)!; parts.forEach((p) => p.dispose());
  // ブレーキの円盤と、その奥の暗い面
  const dc = new THREE.CylinderGeometry(rimR * 0.74, rimR * 0.74, 0.026, seg - 6); dc.translate(0, face - 0.095, 0);
  const back = new THREE.CylinderGeometry(rr * 0.96, rr * 0.96, 0.01, 32); back.translate(0, face - 0.16, 0);
  const disc = mergeGeometries([dc, back], false)!; dc.dispose(); back.dispose();
  return { tire, rim, disc, all: [tire, rim, disc] };
}
