// グループ版の中継を、立体の会場で見せる。room.ts から場面（誰に何が来ているか、いま何を映すか）を受け取り、
// クルマを走らせてカメラを向ける。three.js はこのファイルにだけ入れ、3Dを選んだ人にだけ読み込む（public/stage3d.js）。
// 会場：奥に大型画面、その下の搬入口から車が出てきて、中央の回転台で紹介され、まわりの展示枠（1人1枠）へ下がる。
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { CAR_BY_ID, type Car } from "../src/shared/cars";
import { silhouette } from "../src/shared/silhouette";
import { makeKit, buildCar, type Built } from "./car/car3d";
import { studioEnv } from "./car/studio";

export interface StageSeat { id: string; name: string; pos: string; me: boolean }
/** lineup は1人版の質問画面。いまの1位を回転台に載せ、窓（opts.window）の奥に見せ続ける。won は1人版の指名の発表（窓の奥で、紙吹雪つき） */
export type CueKind = "intro" | "round" | "nominate" | "lottery" | "opened" | "signs" | "pass" | "speech" | "together" | "lineup" | "won";
/** 場面の見出しと映すもの。大型画面に出す文字、hero: 回転台に載せる車のキー（全員の1台は group:id）、pic: 画面に出す車、who: 映す人 */
export interface StageCue { kind: CueKind; title: string; big: string; sub: string; note: string; lines: [string, string][]; hero: string | null; pic: string | null; who: string[] }
/** parked: 交渉権が決まった車、waiting: その人を指名して来ている車、pool: この回にまだ指名していない車 */
export interface StageState { parked: Record<string, string>; waiting: Record<string, string[]>; pool: string[]; passed: string[]; cue: StageCue }
/** grab: キャンバスの上に重なった要素（窓）でも、指で会場を見回せるようにする */
export interface Stage { apply(s: StageState, animate: boolean): void; pause(on: boolean): void; suspend(on: boolean): void; grab(el: HTMLElement | null): void; dispose(): void }
/** window: 回転台を、この要素の真ん中に見せる。maxFps: 背景として使うときは描く回数を減らす */
export interface StageOptions { window?: () => HTMLElement | null; maxFps?: number }

type V3 = THREE.Vector3;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = v(0, 1, 0);
const FONT = '"M PLUS Rounded 1c", "BIZ UDPGothic", sans-serif';
const XMAS = true; // クリスマス仕様。false にすると、元の青い会場に戻る
const BG = 0x03050b, GOLD = 0xffc45c, RED = 0xff2d48, CYAN = XMAS ? 0x23d47c : 0x3cc0ff, BLUE = XMAS ? 0xff3b4e : 0x2f6bff; // クリスマスでは、青い光を緑と赤に替える
const MARK_Y = XMAS ? 2.72 : 2.35; // 「あなた」の印。サンタ帽をかぶるので、少し高く
const T = v(0, 0, -7); // 回転台の中心
const R_BAY = 11, R_APRON = 7.4, R_TOTEM = 14.4, TT_R = 3.3, TT_H = 0.2, POOL_Z = -19.5, SCREEN_Z = -24, WALL_Z = -25.6, GATE_Z = -31;
const SHIRTS = [0xe9a23b, 0x6aa6d6, 0x7cbf8e, 0xd77a8f, 0x9c88d4, 0xe3c84e, 0x5fb7b0, 0xe58a5c];
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
/** 前が -x を向いた車を (dx, dz) に向けるときの回転 */
const yawOf = (dx: number, dz: number) => Math.atan2(dz, -dx);
const diff = (a: number, b: number) => ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
const turn = (a: number, b: number, t: number) => a + diff(a, b) * t;
function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")!];
}
function texOf(c: HTMLCanvasElement) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
/** 幅に収まる大きさで書く（名前はユーザーが書いた文字。canvas に描くだけで、HTMLには入れない） */
function fit(x: CanvasRenderingContext2D, text: string, cx: number, y: number, maxW: number, size: number, weight = 800) {
  let s = size; x.font = `${weight} ${s}px ${FONT}`;
  while (x.measureText(text).width > maxW && s > 16) { s -= 3; x.font = `${weight} ${s}px ${FONT}`; }
  x.fillText(text, cx, y); return s;
}

/** クリスマスの大型画面：枠に豆電球を並べる */
function xmasFrame(x: CanvasRenderingContext2D, W: number, H: number) {
  x.save(); x.lineJoin = "round";
  x.strokeStyle = "#0f5a35"; x.lineWidth = 18; x.strokeRect(24, 24, W - 48, H - 48);
  x.strokeStyle = "#2a9a5e"; x.lineWidth = 5; x.setLineDash([9, 13]); x.strokeRect(24, 24, W - 48, H - 48); x.setLineDash([]);
  const cols = ["#ff4455", "#ffc45c", "#4be08f", "#ffffff", "#5aa9ff"]; let k = 0;
  const bulb = (px: number, py: number) => { const c = cols[k++ % cols.length]!; x.shadowColor = c; x.shadowBlur = 16; x.fillStyle = c; x.beginPath(); x.arc(px, py, 9, 0, Math.PI * 2); x.fill(); };
  for (let px = 56; px < W - 40; px += 56) { bulb(px, 24); bulb(px, H - 24); }
  for (let py = 80; py < H - 60; py += 56) { bulb(24, py); bulb(W - 24, py); }
  x.restore();
}
/** 大型画面の雪（文字のうしろに、うっすら） */
function xmasSnow(x: CanvasRenderingContext2D, W: number, H: number) {
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; x.save(); x.fillStyle = "#fff";
  for (let i = 0; i < 80; i++) { x.globalAlpha = 0.1 + rnd() * 0.2; x.beginPath(); x.arc(60 + rnd() * (W - 120), 60 + rnd() * (H - 120), 2 + rnd() * 4, 0, Math.PI * 2); x.fill(); }
  x.restore();
}

/* ---- 光の柱。円すいを足し算で重ねるだけの、軽いにせもの ---- */
const BEAM_VS = `varying float vH; varying vec3 vN; varying vec3 vV;
void main(){ vH = uv.y; vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`;
const BEAM_FS = `uniform vec3 color; uniform float strength; varying float vH; varying vec3 vN; varying vec3 vV;
void main(){ float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.2); float a = strength * (0.12 + 0.88 * pow(vH, 1.7)) * edge; gl_FragColor = vec4(color * a, 1.0); }`;
interface Beam { m: THREE.Mesh; mat: THREE.ShaderMaterial; from: V3; to: V3; spread: number; level: number; goal: number }

/* ---- 動き ---- */
interface Move { p0: V3; p1: V3; y0: number; y1: number; h: number; t: number; dur: number; wait: number; leave: boolean; back: boolean }
interface Mob extends Built { id: string; yaw: number; move: Move | null }

export function createStage(host: HTMLElement, seats: StageSeat[], calm: boolean, opts: StageOptions = {}): Stage {
  const force = new URLSearchParams(location.search).has("hq"); // 確認用：重くても画質を落とさない
  const small = matchMedia("(pointer: coarse)").matches || Math.min(innerWidth, innerHeight) < 700;
  let hq = !small;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  const ratio = () => Math.min(devicePixelRatio, hq ? 1.75 : 1.5);
  renderer.setPixelRatio(ratio());
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = hq; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.setAttribute("aria-hidden", "true");
  host.append(renderer.domElement);

  const scene = new THREE.Scene(); scene.background = new THREE.Color(BG); scene.fog = new THREE.FogExp2(BG, 0.011);
  const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment(), env = pmrem.fromScene(room, 0.04).texture;
  room.dispose(); scene.environment = env; scene.environmentIntensity = 0.5;
  const carEnv = studioEnv(renderer), kit = makeKit(carEnv), keep = <M extends { dispose(): void }>(m: M) => { kit.disposables.push(m); return m; };
  const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => keep(new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o }));
  const glowMat = (color: number, power: number) => { const m = keep(new THREE.MeshBasicMaterial({ color, toneMapped: false })); m.color.multiplyScalar(power); return m; };
  const add = <O extends THREE.Object3D>(o: O) => { scene.add(o); return o; };
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => { const m = add(new THREE.Mesh(geo, mat)); m.position.set(x, y, z); return m; };

  /* 光：空間全体はうす暗く、回転台にだけ強いスポット。色の付いた逆光で塗装に映り込みを作る */
  add(new THREE.HemisphereLight(0x8aa6ff, 0x05060a, 0.3));
  const fill = add(new THREE.DirectionalLight(0xbcd0ff, 0.55)); fill.position.set(0, 12, 18);
  const key = add(new THREE.SpotLight(0xffffff, 700, 40, 0.42, 0.55, 2)); key.position.set(0, 14, -3); key.target.position.copy(T); add(key.target);
  key.castShadow = hq; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004;
  for (const [x, c] of [[-14, XMAS ? 0x2fd27a : 0x2f8bff], [14, XMAS ? 0xff3347 : 0xff3d8b]] as const) { const s = add(new THREE.SpotLight(c, 420, 45, 0.45, 0.7, 2)); s.position.set(x, 9, -18); s.target.position.copy(T); add(s.target); }

  /* 床。広い端末では鏡面に映し込み、上に半透明の床を重ねてつやを出す */
  const tile = (() => {
    const [c, x] = canvas(512, 512); x.fillStyle = "#0b0e16"; x.fillRect(0, 0, 512, 512); x.strokeStyle = "rgba(110,150,210,.16)"; x.lineWidth = 3;
    for (let i = 0; i <= 512; i += 128) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 512); x.moveTo(0, i); x.lineTo(512, i); x.stroke(); }
    const t = keep(texOf(c)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(17, 17); t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t;
  })();
  let mirror: Reflector | null = null;
  const floorMat = std(0xffffff, { map: tile, roughness: 0.5, metalness: 0.35 });
  const floor = mesh(new THREE.PlaneGeometry(90, 90), floorMat); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  function useMirror(on: boolean) {
    if (on && !mirror) {
      mirror = new Reflector(new THREE.PlaneGeometry(90, 90), { clipBias: 0.003, textureWidth: 512, textureHeight: 512, color: 0x8a909c, multisample: 0 });
      mirror.rotation.x = -Math.PI / 2; mirror.position.y = -0.002; scene.add(mirror);
    } else if (!on && mirror) { scene.remove(mirror); mirror.dispose(); mirror = null; }
    Object.assign(floorMat, on ? { transparent: true, opacity: 0.82, roughness: 0.4, metalness: 0.2 } : { transparent: false, opacity: 1, roughness: 0.5, metalness: 0.35 });
    floorMat.needsUpdate = true;
  }

  /* 壁、天井、搬入口 */
  const wall = std(0x070a12, { roughness: 0.85 });
  mesh(new THREE.BoxGeometry(1, 18, 60), wall, -23.5, 9, -5); mesh(new THREE.BoxGeometry(1, 18, 60), wall, 23.5, 9, -5);
  mesh(new THREE.BoxGeometry(48, 18, 1), wall, 0, 9, 19);
  mesh(new THREE.BoxGeometry(17, 18, 1), wall, -15.5, 9, WALL_Z); mesh(new THREE.BoxGeometry(17, 18, 1), wall, 15.5, 9, WALL_Z);
  mesh(new THREE.BoxGeometry(14, 15.2, 1), wall, 0, 10.6, WALL_Z);
  mesh(new THREE.BoxGeometry(14, 3, 9), std(0x020307), 0, 1.5, WALL_Z - 5); // 搬入口の奥は真っ暗に
  const ceil = mesh(new THREE.PlaneGeometry(48, 60), std(0x05070c, { roughness: 1 }), 0, 17, -5); ceil.rotation.x = Math.PI / 2;
  const cyanLine = glowMat(CYAN, 2.2), blueLine = glowMat(BLUE, 1.6);
  mesh(new THREE.BoxGeometry(0.12, 2.7, 0.12), cyanLine, -6.5, 1.35, WALL_Z + 0.55); mesh(new THREE.BoxGeometry(0.12, 2.7, 0.12), cyanLine, 6.5, 1.35, WALL_Z + 0.55);
  mesh(new THREE.BoxGeometry(13.1, 0.12, 0.12), cyanLine, 0, 2.7, WALL_Z + 0.55);
  for (let i = 0; i < 6; i++) mesh(new THREE.BoxGeometry(0.1, 0.01, 1.6), cyanLine, 0, 0.01, WALL_Z - 1 - i * 2.2); // 搬入口へ続く誘導灯
  for (const sx of [-1, 1]) for (let z = -22; z <= 14; z += 4) mesh(new THREE.BoxGeometry(0.08, 9, 0.18), (z / 4) % 2 ? blueLine : cyanLine, sx * 22.95, 6.5, z);
  // 横の壁の幕
  const banner = (() => {
    const [c, x] = canvas(1400, 260), g = x.createLinearGradient(0, 0, 1400, 0); g.addColorStop(0, XMAS ? "#a3122a" : "#0b3f9e"); g.addColorStop(1, XMAS ? "#650b1b" : "#0a2a6a");
    x.fillStyle = g; x.fillRect(0, 0, 1400, 260); x.strokeStyle = XMAS ? "#ffd37a" : "#7fd3ff"; x.lineWidth = 8; x.strokeRect(14, 14, 1372, 232);
    x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "middle";
    if (XMAS) { x.fillStyle = "#ffe3a0"; fit(x, "Merry Christmas", 700, 62, 900, 56); x.fillStyle = "#fff"; fit(x, "クルマドラフト会議", 700, 168, 1240, 118); } else fit(x, "クルマドラフト会議", 700, 136, 1240, 150);
    return keep(texOf(c));
  })();
  const bannerMat = keep(new THREE.MeshBasicMaterial({ map: banner, toneMapped: false })); bannerMat.color.setScalar(0.8);
  for (const sx of [-1, 1]) { const b = mesh(new THREE.PlaneGeometry(14, 2.6), bannerMat, sx * 22.9, 11.5, -6); b.rotation.y = -sx * Math.PI / 2; }

  /* 大型画面 */
  const [scr, sx] = canvas(1600, 900), scrTex = keep(texOf(scr)); scrTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const scrMat = keep(new THREE.MeshBasicMaterial({ map: scrTex, toneMapped: false }));
  mesh(new THREE.BoxGeometry(20.8, 12, 0.5), std(0x0b0f18, { metalness: 0.6, roughness: 0.4 }), 0, 8.55, SCREEN_Z - 0.3);
  mesh(new THREE.PlaneGeometry(20, 11.25), scrMat, 0, 8.55, SCREEN_Z);
  let flash = 0;

  /* 回転台 */
  const rings = (() => {
    const [c, x] = canvas(512, 512); x.fillStyle = "#000"; x.fillRect(0, 0, 512, 512); x.strokeStyle = "#fff";
    for (let r = 40; r < 256; r += 36) { x.lineWidth = r > 240 ? 6 : 2; x.globalAlpha = r > 240 ? 1 : 0.45; x.beginPath(); x.arc(256, 256, r, 0, Math.PI * 2); x.stroke(); }
    x.globalAlpha = 0.5; for (let a = 0; a < 24; a++) { const t = (a / 24) * Math.PI * 2; x.beginPath(); x.moveTo(256 + Math.cos(t) * 200, 256 + Math.sin(t) * 200); x.lineTo(256 + Math.cos(t) * 236, 256 + Math.sin(t) * 236); x.stroke(); }
    return keep(new THREE.CanvasTexture(c));
  })();
  mesh(new THREE.CylinderGeometry(TT_R + 0.14, TT_R + 0.3, TT_H, 80), std(0x141923, { metalness: 0.85, roughness: 0.3 }), T.x, TT_H / 2, T.z);
  const ttTop = mesh(new THREE.CylinderGeometry(TT_R, TT_R, 0.02, 80), std(0x10141c, { metalness: 0.7, roughness: 0.32, emissive: CYAN, emissiveMap: rings, emissiveIntensity: 0.5 }), T.x, TT_H + 0.005, T.z);
  const ttMat = ttTop.material as THREE.MeshStandardMaterial;
  const ringMat = glowMat(CYAN, 2), ring = mesh(new THREE.TorusGeometry(TT_R + 0.2, 0.05, 8, 140), ringMat, T.x, TT_H, T.z); ring.rotation.x = Math.PI / 2;
  let ringGlow = 1;

  /* 天井の輪のトラス（展示枠の真上）と、奥のトラス */
  const metal = std(0x3a414c, { metalness: 0.9, roughness: 0.35 });
  const halo = mesh(new THREE.TorusGeometry(R_BAY, 0.16, 8, 160), metal, T.x, 12, T.z); halo.rotation.x = Math.PI / 2;
  const haloLine = mesh(new THREE.TorusGeometry(R_BAY, 0.05, 6, 160), cyanLine, T.x, 11.8, T.z); haloLine.rotation.x = Math.PI / 2;
  mesh(new THREE.BoxGeometry(26, 0.35, 0.35), metal, 0, 14.6, -20.5);
  const lampHead = new THREE.CylinderGeometry(0.22, 0.3, 0.4, 16), lampDisc = new THREE.CircleGeometry(0.24, 16), lampFace = glowMat(0xffffff, 3);
  const lamp = (p: V3) => { mesh(lampHead, metal, p.x, p.y + 0.25, p.z); mesh(lampDisc, lampFace, p.x, p.y + 0.04, p.z).rotation.x = Math.PI / 2; };

  /* 光の柱 */
  const beamGeo = new THREE.CylinderGeometry(0.03, 1, 1, 36, 1, true).translate(0, 0.5, 0);
  const beams: Beam[] = [], dir = new THREE.Vector3();
  function aim(b: Beam) { dir.copy(b.from).sub(b.to); const len = dir.length(); b.m.position.copy(b.to); b.m.quaternion.setFromUnitVectors(UP, dir.normalize()); b.m.scale.set(len * b.spread, len, len * b.spread); }
  function beam(from: V3, to: V3, color: number, spread: number, level = 0): Beam {
    const mat = keep(new THREE.ShaderMaterial({ uniforms: { color: { value: new THREE.Color(color) }, strength: { value: level } }, vertexShader: BEAM_VS, fragmentShader: BEAM_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    const b: Beam = { m: add(new THREE.Mesh(beamGeo, mat)), mat, from, to, spread, level, goal: level }; b.m.renderOrder = 2; aim(b); beams.push(b); lamp(from); return b;
  }
  const heroBeams = [v(-4.5, 11.6, T.z - 1.5), v(4.5, 11.6, T.z - 1.5), v(0, 11.6, T.z + 4.5)].map((p) => beam(p, T.clone(), 0xdde8ff, 0.26, 0.2));
  const sweep = [-10, -6, -2, 2, 6, 10].map((x, i) => beam(v(x, 14.3, -20.5), v(x, 0, -4), [CYAN, BLUE, GOLD][i % 3]!, 0.11, 0.3));

  /* 展示枠。左右に半分ずつ、回転台を囲む馬てい形に並べる */
  const n = seats.length, left = Math.ceil(n / 2);
  const bays = seats.map((s, i) => {
    const onLeft = i < left, k = onLeft ? i : i - left, cnt = onLeft ? left : n - left;
    const deg = cnt === 1 ? 92 : 60 + (k * (134 - 60)) / (cnt - 1), a = THREE.MathUtils.degToRad(deg) * (onLeft ? -1 : 1);
    const d = v(Math.sin(a), 0, Math.cos(a)), side = v(d.z, 0, -d.x);
    return { seat: s, i, d, side, at: T.clone().addScaledVector(d, R_BAY), yaw: yawOf(-d.x, -d.z) };
  });
  const bayOf = new Map(bays.map((b) => [b.seat.id, b]));
  const frameGeo = [new THREE.BoxGeometry(0.08, 0.01, 5.8), new THREE.BoxGeometry(2.9, 0.01, 0.08)];
  const body = { leg: new THREE.CapsuleGeometry(0.1, 0.6, 4, 8), torso: new THREE.CapsuleGeometry(0.27, 0.5, 4, 12), arm: new THREE.CapsuleGeometry(0.075, 0.5, 4, 8), head: new THREE.SphereGeometry(0.23, 20, 14), hair: new THREE.SphereGeometry(0.245, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2) };
  const dark = std(0x1c2230), skin = std(0xf0cfb2, { roughness: 0.5 }), totemBox = new THREE.BoxGeometry(1.7, 3.84, 0.24), totemFace = new THREE.PlaneGeometry(1.6, 3.6), totemMat = std(0x0c111b, { metalness: 0.6, roughness: 0.4 });
  const hatGeo = { cone: new THREE.ConeGeometry(0.22, 0.44, 14), brim: new THREE.TorusGeometry(0.22, 0.07, 8, 20), pom: new THREE.SphereGeometry(0.075, 10, 8) };
  const hatRed = std(0xc81e34, { roughness: 0.8 }), hatWhite = std(0xfafafa, { roughness: 0.9 });
  const people = bays.map((b) => {
    // 床の枠
    const frame = new THREE.Group(), lineMat = keep(new THREE.MeshBasicMaterial({ color: b.seat.me ? RED : 0x8fa4c8, toneMapped: false }));
    for (const sx of [-1, 1]) { const o = new THREE.Mesh(frameGeo[0]!, lineMat); o.position.x = sx * 1.45; frame.add(o); }
    const back = new THREE.Mesh(frameGeo[1]!, lineMat); back.position.z = -2.9; frame.add(back);
    frame.position.copy(b.at).setY(0.01); frame.rotation.y = Math.atan2(-b.d.x, -b.d.z); scene.add(frame);
    // 名札の柱
    const [c, x] = canvas(512, 1152), tex = keep(texOf(c)), face = keep(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    const totem = new THREE.Group(); totem.add(new THREE.Mesh(totemBox, totemMat));
    const fp = new THREE.Mesh(totemFace, face); fp.position.z = 0.125; totem.add(fp);
    totem.position.copy(T).addScaledVector(b.d, R_TOTEM).setY(1.95); totem.rotation.y = Math.atan2(-b.d.x, -b.d.z); scene.add(totem);
    // 人
    const g = new THREE.Group(), shirt = std(b.seat.me ? 0xd31b33 : SHIRTS[b.i % SHIRTS.length]!, { roughness: 0.55 });
    for (const lx of [-0.13, 0.13]) { const l = new THREE.Mesh(body.leg, dark); l.position.set(lx, 0.42, 0); g.add(l); }
    const torso = new THREE.Mesh(body.torso, shirt); torso.position.y = 1.12; g.add(torso);
    for (const ax of [-0.36, 0.36]) { const a = new THREE.Mesh(body.arm, shirt); a.position.set(ax, 1.1, 0); a.rotation.z = ax > 0 ? 0.15 : -0.15; g.add(a); }
    const head = new THREE.Mesh(body.head, skin); head.position.y = 1.72; g.add(head);
    const hair = new THREE.Mesh(body.hair, dark); hair.position.y = 1.75; hair.rotation.x = -0.25; g.add(hair);
    if (XMAS) { // サンタ帽
      const hat = new THREE.Group(); hat.position.set(0, 1.9, 0); hat.rotation.z = 0.32;
      const cone = new THREE.Mesh(hatGeo.cone, hatRed); cone.position.y = 0.2; hat.add(cone);
      const brim = new THREE.Mesh(hatGeo.brim, hatWhite); brim.rotation.x = Math.PI / 2; hat.add(brim);
      const pom = new THREE.Mesh(hatGeo.pom, hatWhite); pom.position.set(0, 0.42, 0); hat.add(pom); g.add(hat);
    }
    let mark: THREE.Mesh | null = null;
    if (b.seat.me) { mark = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.32, 4), glowMat(RED, 2.2)); mark.rotation.x = Math.PI; mark.position.y = MARK_Y; g.add(mark); }
    g.position.copy(T).addScaledVector(b.d, R_TOTEM - 1.1).addScaledVector(b.side, 1.45); g.rotation.y = Math.atan2(-b.d.x, -b.d.z); scene.add(g);
    const top = T.clone().addScaledVector(b.d, R_BAY - 0.5).setY(11.8), bm = beam(top, b.at.clone(), GOLD, 0.17, 0);
    return { ...b, x, tex, lineMat, g, shirt, mark, beam: bm, sig: "", status: { waiting: [] as string[], passed: false } as { parked?: string; waiting: string[]; passed: boolean }, cheer: -9, base: g.position.clone() };
  });
  type Person = (typeof people)[number];
  function drawTotem(p: Person, status: Person["status"], force = false) {
    const sig = JSON.stringify(status); if (sig === p.sig && !force) return; p.sig = sig; p.status = status;
    const { x, seat } = p, me = seat.me;
    const g = x.createLinearGradient(0, 0, 0, 1152); g.addColorStop(0, "#101a2e"); g.addColorStop(1, "#060912"); x.fillStyle = g; x.fillRect(0, 0, 512, 1152);
    x.fillStyle = status.passed ? "#3a4252" : me ? "#d31b33" : XMAS ? "#0f6b43" : "#0b4ea2"; x.fillRect(0, 0, 512, 170);
    x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = "#fff"; fit(x, me ? "あなた" : seat.pos || "参加者", 256, 88, 440, 64);
    fit(x, seat.name, 256, 330, 450, 132);
    x.fillStyle = "#93a6c6"; if (me) fit(x, seat.pos, 256, 450, 440, 50, 700);
    x.fillStyle = "rgba(147,166,198,.35)"; x.fillRect(48, 520, 416, 4);
    if (status.parked) {
      const c = CAR_BY_ID.get(status.parked)!;
      x.fillStyle = "#ffc45c"; fit(x, "交渉権確定", 256, 620, 440, 58);
      x.fillStyle = "#fff"; fit(x, c.name, 256, 760, 450, 104);
      x.fillStyle = "#93a6c6"; fit(x, c.maker, 256, 870, 440, 46, 700);
    } else if (status.waiting.length) {
      x.fillStyle = "#3cc0ff"; fit(x, status.waiting.length > 1 ? `${status.waiting.length}台が指名` : "指名あり", 256, 620, 440, 58);
      x.fillStyle = "#fff"; status.waiting.forEach((c, k) => fit(x, CAR_BY_ID.get(c)!.name, 256, 730 + k * 96, 450, 78));
    } else { x.fillStyle = status.passed ? "#8a93a3" : "#5d6b84"; fit(x, status.passed ? "見送り" : "指名待ち", 256, 680, 440, status.passed ? 96 : 64); }
    x.fillStyle = "#4b5a75"; fit(x, "クルマドラフト会議", 256, 1090, 420, 34, 700);
    p.tex.needsUpdate = true;
  }
  for (const p of people) drawTotem(p, p.status, true);

  /* ---- クリスマス：ツリー、プレゼント、壁の飾り、雪。XMAS を false にすると全部なくなる ---- */
  let xmasTick: ((dt: number, near: boolean, t: number) => void) | null = null;
  if (XMAS) {
    let sd = 11; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, m4 = new THREE.Matrix4();
    const bulbCols = [0xff4455, 0xffc45c, 0x4be08f, 0xffffff, 0x5aa9ff].map((c) => new THREE.Color(c));
    const twA = glowMat(0xffffff, 1.4), twB = glowMat(0xffffff, 1.4), bulbGeo = new THREE.SphereGeometry(0.075, 8, 6);
    /** 豆電球の列。偶数番と奇数番が、交互にまたたく */
    const bulbs = (parent: THREE.Object3D, pts: V3[]) => {
      for (const par of [0, 1]) {
        const list = pts.filter((_, i) => i % 2 === par); if (!list.length) continue;
        const im = new THREE.InstancedMesh(bulbGeo, par ? twB : twA, list.length);
        list.forEach((p, i) => { im.setMatrixAt(i, m4.makeTranslation(p.x, p.y, p.z)); im.setColorAt(i, bulbCols[(i * 2 + par) % bulbCols.length]!); });
        parent.add(im);
      }
    };
    /* ツリー。枝を1本ずつ、下にたれた葉の房として並べる。飾りの玉とモールは、車と同じスタジオの映り込みで光らせる */
    const pine = std(0x0e5c35, { roughness: 0.92 }); // リース用
    const needleTex = keep((() => {
      const [c, x] = canvas(256, 256); x.fillStyle = "#8a8a8a"; x.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 1100; i++) { const u = rnd() * 256, v0 = rnd() * 256, l = 24 + rnd() * 90, g = 60 + Math.floor(rnd() * 190); x.strokeStyle = `rgb(${g},${g},${g})`; x.lineWidth = 1 + rnd() * 1.5; x.beginPath(); x.moveTo(u, v0); x.lineTo(u + (rnd() - 0.5) * 5, v0 + l); x.stroke(); }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 1); t.anisotropy = 4; return t;
    })());
    const frond = keep(new THREE.ConeGeometry(0.5, 1, 9, 3, true).rotateZ(-Math.PI / 2).translate(0.5, 0, 0)); // 根もとが原点、先が +x の、平たい房
    { // 根もと→先で明るく、下側は暗く
      const p = frond.attributes.position!, col = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const t = p.getX(i), up = clamp((p.getY(i) / Math.max(1e-4, 0.5 * (1 - t))) * 0.5 + 0.5, 0, 1), k = (0.45 + 0.55 * up) * 1.35, m = lerp(0.35, 1, t ** 0.7);
        col[i * 3] = lerp(0.04, 0.16, m) * k; col[i * 3 + 1] = lerp(0.16, 0.5, m) * k; col[i * 3 + 2] = lerp(0.08, 0.26, m) * k;
      }
      frond.setAttribute("color", new THREE.BufferAttribute(col, 3));
    }
    const needleMat = std(0xffffff, { map: needleTex, vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), frostMat = std(0xdfe8f4, { roughness: 0.95, side: THREE.DoubleSide });
    const coreMat = std(0x06231a, { roughness: 0.95 }), skirtMat = std(0xa81a2e, { roughness: 0.9 }), furMat = std(0xfafafa, { roughness: 0.95 });
    const ornMat = keep(new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: 0.07, envMap: carEnv, envMapIntensity: 1.7 })), ornGeo = new THREE.SphereGeometry(1, 20, 14);
    const capMat = keep(new THREE.MeshStandardMaterial({ color: 0xffd27a, metalness: 1, roughness: 0.3, envMap: carEnv, envMapIntensity: 1.2 })), capGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
    const goldTin = keep(new THREE.MeshStandardMaterial({ color: 0xffd27a, metalness: 1, roughness: 0.3, envMap: carEnv, envMapIntensity: 1.4 })), silverTin = keep(new THREE.MeshStandardMaterial({ color: 0xe8eef8, metalness: 1, roughness: 0.28, envMap: carEnv, envMapIntensity: 1.3 }));
    const ornCols = [0xffc45c, 0xe0213a, 0xe8edf5, 0x1f4fd8, 0xe0213a, 0xf2b8c6, 0xffc45c, 0x1f9d57].map((c) => new THREE.Color(c));
    const soft = (() => { const [c, x] = canvas(64, 64), g = x.createRadialGradient(32, 32, 0, 32, 32, 30); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.35, "rgba(255,255,255,.35)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return keep(texOf(c)); })();
    const softMat = keep(new THREE.PointsMaterial({ map: soft, size: 0.45, vertexColors: true, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
    const starTex = keep((() => { // 4つの尖った、きらめきの形
      const [c, x] = canvas(64, 64); x.fillStyle = "#000"; x.fillRect(0, 0, 64, 64);
      x.fillStyle = "#fff"; x.beginPath(); x.moveTo(32, 0); x.quadraticCurveTo(35, 29, 64, 32); x.quadraticCurveTo(35, 35, 32, 64); x.quadraticCurveTo(29, 35, 0, 32); x.quadraticCurveTo(29, 29, 32, 0); x.fill();
      const g = x.createRadialGradient(32, 32, 0, 32, 32, 12); g.addColorStop(0, "rgba(255,255,255,.9)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return texOf(c);
    })());
    const glintMat = keep(new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 }, map: { value: starTex }, k: { value: 300 * ratio() }, gain: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: "attribute float ph; uniform float t; uniform float k; varying float a; void main() { a = pow(max(0.0, sin(t * 2.2 + ph)), 12.0); vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = max(0.0, 1.1 * a * k / -mv.z); gl_Position = projectionMatrix * mv; }",
      fragmentShader: "uniform sampler2D map; uniform float gain; varying float a; void main() { float c = texture2D(map, gl_PointCoord).r; gl_FragColor = vec4(vec3(1.0, 0.93, 0.78) * c * a * gain, 1.0); }",
    }));
    const starShape = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.3 : 0.75, a = Math.PI / 2 + (i * Math.PI) / 5, px = Math.cos(a) * r, py = Math.sin(a) * r; if (i) starShape.lineTo(px, py); else starShape.moveTo(px, py); }
    const starGeo = keep(new THREE.ExtrudeGeometry(starShape, { depth: 0.2, bevelEnabled: false }).translate(0, 0, -0.1)), starMat = glowMat(GOLD, 2.4), stars: THREE.Mesh[] = [];
    const haloMat = keep(new THREE.SpriteMaterial({ map: soft, color: 0xffd48a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.5 }));
    const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion(), qI = new THREE.Quaternion(), ZA = v(0, 0, 1), XA = v(1, 0, 0), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), up3 = new THREE.Vector3(), gc = new THREE.Color();
    const tree = (x: number, z: number, h: number, sx: number) => {
      const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
      const RINGS = small ? 12 : 18, y0 = 1.5, y1 = 1.2 + h * 0.93, sr = h * 0.41;
      interface Tip { a: number; r: number; L: number; d: number; base: number }
      const tips: Tip[][] = [], env: { y: number; r: number }[] = [], mats: THREE.Matrix4[] = [], frost: THREE.Matrix4[] = [], greys: number[] = [];
      for (let r = 0; r < RINGS; r++) {
        const t = r / (RINGS - 1), y = lerp(y0, y1, t), reach = lerp(h * 0.38, 0.4, t ** 0.85), cnt = Math.round(lerp(small ? 20 : 30, 6, t ** 0.8)), off = rnd() * 6.3, ring: Tip[] = []; let ey = 0, er = 0;
        for (let k = 0; k < cnt; k++) {
          const a = off + (k / cnt) * Math.PI * 2 + (rnd() - 0.5) * 0.3, L = reach * (0.85 + rnd() * 0.3), d = lerp(0.55, 0.22, t) + (rnd() - 0.5) * 0.18, wid = L * 0.52, thick = wid * 0.32;
          qa.setFromAxisAngle(UP, -a); qb.setFromAxisAngle(ZA, -d); qc.setFromAxisAngle(XA, (rnd() - 0.5) * 0.7); qa.multiply(qb).multiply(qc);
          mats.push(new THREE.Matrix4().compose(p3.set(Math.cos(a) * 0.12, y + (rnd() - 0.5) * 0.15, Math.sin(a) * 0.12), qa, s3.set(L, thick, wid))); greys.push(0.75 + rnd() * 0.5);
          if (rnd() < 0.22) { up3.set(0, thick * 0.55, 0).applyQuaternion(qa); frost.push(new THREE.Matrix4().compose(p3.add(up3), qa, s3.set(L * 0.6, thick * 0.3, wid * 0.55))); }
          ring.push({ a, r: Math.cos(d) * L, L, d, base: y }); ey += y - Math.sin(d) * L * 0.75; er += Math.cos(d) * L * 0.75;
        }
        tips.push(ring); env.push({ y: ey / cnt, r: er / cnt });
      }
      const fol = new THREE.InstancedMesh(frond, needleMat, mats.length); mats.forEach((m, i) => { fol.setMatrixAt(i, m); fol.setColorAt(i, gc.setScalar(greys[i]!)); }); g.add(fol);
      const fr = new THREE.InstancedMesh(frond, frostMat, frost.length); frost.forEach((m, i) => fr.setMatrixAt(i, m)); g.add(fr);
      const core = new THREE.Mesh(new THREE.ConeGeometry(h * 0.17, h * 0.95, 18), coreMat); core.position.y = 1.2 + h * 0.475; g.add(core);
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(sr, sr * 1.04, 0.16, 48), skirtMat); skirt.position.y = 0.08; g.add(skirt);
      const fur = new THREE.Mesh(new THREE.TorusGeometry(sr * 1.02, 0.16, 10, 64), furMat); fur.rotation.x = Math.PI / 2; fur.position.y = 0.14; g.add(fur);
      const at = (u: number) => { const f = u * (RINGS - 1), i = Math.min(RINGS - 2, Math.floor(f)), k = f - i; return { y: lerp(env[i]!.y, env[i + 1]!.y, k), r: lerp(env[i]!.r, env[i + 1]!.r, k) }; };
      // 豆電球：らせんに5本。まわりに、にじむ光の粒を重ねる
      const strands = small ? 3 : 5, per = small ? 55 : 85, bpos: V3[] = [];
      for (let s = 0; s < strands; s++) for (let j = 0; j < per; j++) { const u = (j + 0.5) / per, e = at(u * 0.97), a = u * Math.PI * 2 * (5 + s * 0.4) + (s * Math.PI * 2) / strands, rr = e.r * (0.9 + rnd() * 0.2) + 0.1; bpos.push(v(Math.cos(a) * rr, e.y + 0.05, Math.sin(a) * rr)); }
      bulbs(g, bpos);
      const gGeo = keep(new THREE.BufferGeometry().setFromPoints(bpos)), gcol = new Float32Array(bpos.length * 3);
      bpos.forEach((_, i) => { const c = bulbCols[i % bulbCols.length]!; gcol.set([c.r * 0.8, c.g * 0.8, c.b * 0.8], i * 3); }); gGeo.setAttribute("color", new THREE.BufferAttribute(gcol, 3)); g.add(new THREE.Points(gGeo, softMat));
      // 飾りの玉（枝の先に、ぶらさげる）と、金具
      const NO = small ? 46 : 96, orn = new THREE.InstancedMesh(ornGeo, ornMat, NO), cap = new THREE.InstancedMesh(capGeo, capMat, NO), glintPts: V3[] = [];
      for (let i = 0; i < NO; i++) {
        const ring = tips[Math.floor(rnd() ** 0.8 * (RINGS - 1.2))]!, tp = ring[Math.floor(rnd() * ring.length)]!, f = 0.4 + rnd() * 0.55, s = 0.13 + rnd() * 0.13 + (i % 9 === 0 ? 0.08 : 0);
        const rr = 0.12 + tp.r * f, y = tp.base - Math.sin(tp.d) * tp.L * f - s * 1.2 - 0.05, px = Math.cos(tp.a) * rr, pz = Math.sin(tp.a) * rr;
        orn.setMatrixAt(i, m4.compose(p3.set(px, y, pz), qI, s3.set(s, s, s))); orn.setColorAt(i, ornCols[i % ornCols.length]!);
        cap.setMatrixAt(i, m4.compose(p3.set(px, y + s, pz), qI, s3.set(s * 0.4, s * 0.35, s * 0.4)));
        if (i % 3 === 0) glintPts.push(v(px, y + s * 0.4, pz));
      }
      g.add(orn, cap);
      // モール：金と銀を、らせんに巻く
      for (const [mat, ph] of [[goldTin, 0], [silverTin, Math.PI]] as const) {
        const pts: V3[] = [], N = small ? 140 : 260;
        for (let j = 0; j <= N; j++) { const u = j / N, e = at(u * 0.96), a = u * Math.PI * 2 * 6 + ph, rr = e.r * 1.12 + 0.12 + Math.sin(u * 150) * 0.06; pts.push(v(Math.cos(a) * rr, e.y + 0.18 + Math.cos(u * 150) * 0.04, Math.sin(a) * rr)); }
        g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), N * 2, 0.045, 5), mat));
      }
      // きらめき：飾りと豆電球のところで、ときどき光る
      glintPts.push(...bpos.filter((_, i) => i % 11 === 0));
      const kGeo = keep(new THREE.BufferGeometry().setFromPoints(glintPts)); kGeo.setAttribute("ph", new THREE.BufferAttribute(Float32Array.from(glintPts, () => rnd() * 6.3), 1)); g.add(new THREE.Points(kGeo, glintMat));
      const star = new THREE.Mesh(starGeo, starMat); star.scale.setScalar(1.25); star.position.y = y1 + 0.55; g.add(star); stars.push(star);
      const halo = new THREE.Sprite(haloMat); halo.scale.setScalar(3.4); halo.position.copy(star.position); g.add(halo); // 星のまわりの、ほんのりした光
      const pl = new THREE.PointLight(0xffd7a0, 28, 14, 2); pl.position.set(-sx * (sr + 1.2), h * 0.42, 2.4); g.add(pl); // 会場の中央側から、ほんのり暖かく照らす
    };
    // 大型画面の両わき。搬入口（x ±7）と、並んだ車（x ±8.5）の外側
    tree(-14.5, -21.5, 10, -1); tree(14.5, -21.5, 10, 1);

    /* プレゼント。ツリーの根もとに積む */
    const giftMats = [0xd62839, 0x1f9d57, 0xf2c14e, 0xf4f4f0, 0x2a6fdb].map((c) => std(c, { roughness: 0.5 })), ribbonMat = std(0xffd37a, { metalness: 0.5, roughness: 0.35 });
    const giftGeo = new THREE.BoxGeometry(1, 1, 1), ribA = new THREE.BoxGeometry(1.02, 1.02, 0.16), ribB = new THREE.BoxGeometry(0.16, 1.02, 1.02), bowGeo = new THREE.SphereGeometry(0.15, 10, 8);
    const gifts = (cx: number, cz: number, n: number, sx: number, sr: number) => { // sr: ツリーのスカートの半径。その外に置く
      for (let i = 0; i < n; i++) {
        const size = 0.5 + rnd() * 0.7, a = Math.PI * (0.05 + 0.45 * rnd()), rad = sr + 0.6 + rnd() * 1.4;
        const b = new THREE.Mesh(giftGeo, giftMats[i % giftMats.length]!); b.scale.setScalar(size); b.position.set(cx + sx * Math.cos(a) * rad, size / 2, cz + Math.sin(a) * rad); b.rotation.y = rnd() * Math.PI;
        for (const geo of [ribA, ribB]) b.add(new THREE.Mesh(geo, ribbonMat));
        const bow = new THREE.Mesh(bowGeo, ribbonMat); bow.position.y = 0.56; b.add(bow); scene.add(b);
      }
    };
    gifts(-14.5, -21.5, 8, -1, 4.1); gifts(14.5, -21.5, 8, 1, 4.1);

    /* 壁のリースと、壁沿いのガーランド */
    const ringGeo = new THREE.TorusGeometry(0.95, 0.24, 10, 28), bowRed = std(0xd62839, { roughness: 0.5 }), bowWing = new THREE.SphereGeometry(0.2, 10, 8);
    for (const sx of [-1, 1]) {
      for (const z of [-8, 0, 8]) {
        const w = new THREE.Group(); w.position.set(sx * 22.85, 6.4, z); w.rotation.y = -sx * Math.PI / 2; scene.add(w);
        w.add(new THREE.Mesh(ringGeo, pine));
        const knot = new THREE.Mesh(bowGeo, bowRed); knot.position.set(0, -0.92, 0.2); w.add(knot);
        for (const k of [-1, 1]) { const wing = new THREE.Mesh(bowWing, bowRed); wing.scale.set(1.5, 0.8, 0.6); wing.position.set(k * 0.3, -0.92, 0.2); wing.rotation.z = k * 0.4; w.add(wing); }
      }
      for (let z = -22; z < 14; z += 4) {
        const pts: V3[] = [], arc: V3[] = [];
        for (let i = 0; i <= 8; i++) { const s = i / 8; arc.push(v(sx * 22.8, 10.9 - 0.9 * 4 * s * (1 - s), z + 4 * s)); }
        for (let i = 1; i < 8; i++) pts.push(arc[i]!);
        scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arc), 16, 0.07, 6), pine)); bulbs(scene, pts);
      }
    }
    // 天井の輪にも、豆電球をひとまわり
    bulbs(scene, Array.from({ length: 72 }, (_, i) => { const a = (i / 72) * Math.PI * 2; return v(T.x + Math.cos(a) * R_BAY, 11.55, T.z + Math.sin(a) * R_BAY); }));

    /* 雪。足し算にせず、白の濃さも1以下に抑える（にじみと白とびを出さない） */
    const SN = small ? 320 : 640, sp = new Float32Array(SN * 3), sph = new Float32Array(SN), spd = new Float32Array(SN);
    const place = (i: number, top: boolean) => { sp[i * 3] = (rnd() - 0.5) * 44; sp[i * 3 + 1] = top ? 15 + rnd() * 2 : rnd() * 16; sp[i * 3 + 2] = -24 + rnd() * 41; };
    for (let i = 0; i < SN; i++) { place(i, false); sph[i] = rnd() * 6.3; spd[i] = 0.45 + rnd() * 0.6; }
    const snowGeo = keep(new THREE.BufferGeometry()), snowPos = new THREE.BufferAttribute(sp, 3); snowPos.setUsage(THREE.DynamicDrawUsage); snowGeo.setAttribute("position", snowPos);
    const [sc, sx2] = canvas(64, 64), sg = sx2.createRadialGradient(32, 32, 0, 32, 32, 30); sg.addColorStop(0, "rgba(255,255,255,1)"); sg.addColorStop(0.5, "rgba(255,255,255,.7)"); sg.addColorStop(1, "rgba(255,255,255,0)"); sx2.fillStyle = sg; sx2.fillRect(0, 0, 64, 64);
    const snowMat = keep(new THREE.PointsMaterial({ map: keep(texOf(sc)), size: 0.13, transparent: true, opacity: 0.75, depthWrite: false, sizeAttenuation: true }));
    const snow = add(new THREE.Points(snowGeo, snowMat)); snow.frustumCulled = false;

    xmasTick = (dt, near, t) => {
      const k = calm ? 0 : Math.sin(t * 2.2) * 0.45, base = near ? 0.95 : 1.35;
      twA.color.setScalar(base + k); twB.color.setScalar(base - k);
      glintMat.uniforms.t!.value = calm ? 0 : t; glintMat.uniforms.gain!.value = lerp(glintMat.uniforms.gain!.value, near ? 0.45 : 1, 1 - Math.exp(-dt * 3)); softMat.opacity = (near ? 0.25 : 0.42) + (calm ? 0 : Math.sin(t * 2.2) * 0.08);
      snowMat.opacity = lerp(snowMat.opacity, near ? 0.4 : 0.75, 1 - Math.exp(-dt * 3));
      if (calm) return;
      for (const s of stars) s.rotation.y += dt * 0.8;
      for (let i = 0; i < SN; i++) {
        sp[i * 3 + 1]! -= spd[i]! * dt; sp[i * 3]! += Math.sin(t * 0.6 + sph[i]!) * 0.25 * dt; sp[i * 3 + 2]! += Math.cos(t * 0.5 + sph[i]!) * 0.2 * dt;
        if (sp[i * 3 + 1]! < 0) place(i, true);
      }
      snowPos.needsUpdate = true;
    };
  }

  /* 紙吹雪 */
  const CN = 900, cg = new THREE.PlaneGeometry(0.07, 0.13), cm = keep(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }));
  const conf = add(new THREE.InstancedMesh(cg, cm, CN)); conf.instanceMatrix.setUsage(THREE.DynamicDrawUsage); conf.frustumCulled = false;
  const cp = new Float32Array(CN * 3), cvel = new Float32Array(CN * 3), cax = new Float32Array(CN * 3), clife = new Float32Array(CN);
  const palette = (XMAS ? [0xffc45c, 0xffffff, 0x35d98a, 0xff4f6d, 0x2fb36a, 0xffe28a] : [0xffc45c, 0xffffff, 0x3cc0ff, 0xff4f6d, 0x6f8cff, 0xffe28a]).map((c) => new THREE.Color(c));
  const zero = new THREE.Matrix4().makeScale(0, 0, 0), mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), ax = new THREE.Vector3(), pv = new THREE.Vector3(), sv = new THREE.Vector3();
  for (let i = 0; i < CN; i++) { conf.setColorAt(i, palette[i % palette.length]!); conf.setMatrixAt(i, zero); }
  let ci = 0, alive = 0;
  function burst(at: V3, count: number, spread: number, up: number, rain = false) {
    if (calm) return;
    for (let k = 0; k < count; k++) {
      const i = ci++ % CN, r = Math.random() * spread, a = Math.random() * Math.PI * 2;
      cp[i * 3] = at.x + (rain ? Math.cos(a) * r : (Math.random() - 0.5) * 0.4); cp[i * 3 + 1] = at.y + (rain ? Math.random() * 2 : 0); cp[i * 3 + 2] = at.z + (rain ? Math.sin(a) * r : (Math.random() - 0.5) * 0.4);
      cvel[i * 3] = rain ? 0 : Math.cos(a) * r * 1.3; cvel[i * 3 + 1] = rain ? -0.5 : up * (0.65 + Math.random() * 0.5); cvel[i * 3 + 2] = rain ? 0 : Math.sin(a) * r * 1.3;
      ax.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(); cax[i * 3] = ax.x; cax[i * 3 + 1] = ax.y; cax[i * 3 + 2] = ax.z;
      clife[i] = 4.5 + Math.random() * 2.5;
    }
    alive = CN;
  }
  function confetti(dt: number, time: number) {
    if (!alive) return; let live = 0;
    for (let i = 0; i < CN; i++) {
      if (clife[i]! <= 0) continue;
      clife[i]! -= dt; const j = i * 3;
      if (clife[i]! <= 0) { conf.setMatrixAt(i, zero); continue; }
      live++;
      cvel[j + 1] = Math.max(cvel[j + 1]! - 6 * dt, -1.4); cvel[j]! *= 1 - 1.5 * dt; cvel[j + 2]! *= 1 - 1.5 * dt;
      cp[j]! += (cvel[j]! + Math.sin(time * 3 + i) * 0.35) * dt; cp[j + 1]! += cvel[j + 1]! * dt; cp[j + 2]! += (cvel[j + 2]! + Math.cos(time * 2.6 + i) * 0.35) * dt;
      const ground = cp[j + 1]! <= 0.03; if (ground) { cp[j + 1] = 0.03; cvel[j] = cvel[j + 1] = cvel[j + 2] = 0; }
      ax.set(cax[j]!, cax[j + 1]!, cax[j + 2]!); q.setFromAxisAngle(ax, ground ? 1.2 + i : time * 7 + i);
      const s = Math.min(1, clife[i]! / 0.7); mtx.compose(pv.set(cp[j]!, cp[j + 1]!, cp[j + 2]!), q, sv.setScalar(s)); conf.setMatrixAt(i, mtx);
    }
    conf.instanceMatrix.needsUpdate = true; alive = live;
  }

  /* 大型画面に、いまの場面を書く */
  const pics = new Map<string, HTMLImageElement>();
  let cue: StageCue = { kind: "intro", title: "", big: "", sub: "", note: "", lines: [], hero: null, pic: null, who: [] };
  function picture(id: string) {
    if (pics.has(id)) return pics.get(id)!;
    const img = new Image(), svg = silhouette(CAR_BY_ID.get(id)!, true).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
    img.onload = () => { if (cue.pic === id) drawScreen(); }; img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; pics.set(id, img); return img;
  }
  function drawScreen() {
    const x = sx, W = 1600, H = 900, c = cue;
    const g = x.createRadialGradient(W / 2, H * 0.35, 40, W / 2, H * 0.4, 980); g.addColorStop(0, XMAS ? "#1f7a4d" : "#1b4fae"); g.addColorStop(0.55, XMAS ? "#0d3b27" : "#0a1f4d"); g.addColorStop(1, XMAS ? "#04120c" : "#040816");
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.save(); x.globalAlpha = 0.09; x.strokeStyle = XMAS ? "#d8ffe6" : "#9fd3ff"; x.lineWidth = 2; for (let i = -H; i < W; i += 46) { x.beginPath(); x.moveTo(i, H); x.lineTo(i + H, 0); x.stroke(); } x.restore();
    if (XMAS) { xmasSnow(x, W, H); xmasFrame(x, W, H); } else { x.strokeStyle = "#5fc8ff"; x.lineWidth = 6; x.strokeRect(24, 24, W - 48, H - 48); }
    x.fillStyle = XMAS ? "#c3172d" : "#0b4ea2"; x.beginPath(); x.roundRect(56, 52, 430, 72, 12); x.fill(); x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "middle"; fit(x, "クルマドラフト会議", 271, 90, 390, 44);
    const pic = c.pic ? picture(c.pic) : null, hasPic = !!pic && pic.complete && pic.naturalWidth > 0;
    x.fillStyle = XMAS ? "#ffe9a8" : "#8fd4ff"; fit(x, c.title, W / 2, hasPic ? 205 : 250, 1300, 76);
    x.save(); x.shadowColor = XMAS ? "rgba(255,196,92,.8)" : "rgba(95,200,255,.85)"; x.shadowBlur = 40; x.fillStyle = "#fff"; fit(x, c.big, W / 2, hasPic ? 345 : 420, 1420, hasPic ? 170 : 220); x.restore();
    if (c.sub) { x.fillStyle = "#e6eefc"; fit(x, c.sub, W / 2, hasPic ? 470 : 580, 1400, 64, 700); }
    if (c.note) { x.fillStyle = "#ffc45c"; fit(x, c.note, W / 2, hasPic ? 545 : 670, 1400, 52, 700); }
    if (c.lines.length) {
      const cols = c.lines.length > 4 ? 2 : 1, rows = Math.ceil(c.lines.length / cols), top = 560, lh = Math.min(70, 280 / rows);
      c.lines.forEach(([a, b], k) => {
        const col = Math.floor(k / rows), cx = cols === 1 ? W / 2 : col === 0 ? W * 0.29 : W * 0.71, y = top + (k % rows) * lh;
        x.textAlign = "right"; x.fillStyle = "#cfe0ff"; fit(x, a, cx - 24, y, cols === 1 ? 560 : 330, 54, 700);
        x.textAlign = "left"; x.fillStyle = "#fff"; fit(x, b, cx + 24, y, cols === 1 ? 560 : 330, 54);
      });
      x.textAlign = "center";
    }
    if (hasPic) {
      const w = 760, h = (w * 224) / 520, gx = W / 2 - w / 2, gy = H - h - 40;
      const glow = x.createRadialGradient(W / 2, gy + h * 0.92, 10, W / 2, gy + h * 0.92, w * 0.6); glow.addColorStop(0, XMAS ? "rgba(255,205,130,.4)" : "rgba(120,200,255,.45)"); glow.addColorStop(1, XMAS ? "rgba(255,205,130,0)" : "rgba(120,200,255,0)");
      x.fillStyle = glow; x.fillRect(gx - 100, gy, w + 200, h + 40); x.drawImage(pic!, gx, gy, w, h);
    }
    scrTex.needsUpdate = true;
  }
  // 丸ゴシックが届いたら、画面と名札を書き直す
  document.fonts?.load(`800 64px "M PLUS Rounded 1c"`).then(() => { drawScreen(); for (const p of people) drawTotem(p, p.status, true); }).catch(() => {});

  /* クルマの出し入れ */
  const mobs = new Map<string, Mob>();
  function spawn(key: string, at: V3, yaw: number): Mob {
    const car = CAR_BY_ID.get(key.replace(/^group:/, ""))!, b = buildCar(car, kit, small ? 0 : 1), m: Mob = { ...b, id: key, yaw, move: null };
    m.g.position.copy(at); m.g.rotation.y = yaw; scene.add(m.g); mobs.set(key, m); return m;
  }
  function drop(m: Mob) {
    scene.remove(m.g); mobs.delete(m.id); m.plate.dispose(); m.plateMat.dispose(); for (const f of m.free) f.dispose();
  }
  function go(m: Mob, to: V3, yaw: number, wait = 0, leave = false) {
    const p0 = m.g.position.clone().setY(0), d = p0.distanceTo(to);
    if (d < 0.05 && Math.abs(diff(m.yaw, yaw)) < 0.01) { m.move = null; return; }
    let h = d > 0.5 ? yawOf(to.x - p0.x, to.z - p0.z) : yaw, back = false;
    if (d > 0.5 && !leave && Math.abs(diff(h, yaw)) > Math.PI / 2) { h += Math.PI; back = true; } // 展示枠へは、前を回転台に向けたままバックで入る
    m.move = { p0, p1: to.clone(), y0: m.yaw, y1: yaw, h, t: 0, dur: clamp(d / 8, 0.8, 2), wait, leave, back };
  }
  const gate = (x: number) => v(clamp(x * 0.5, -4, 4), 0, GATE_Z);
  const FACE = yawOf(0, 1); // 客席（カメラ）のほうを向く
  let hero: string | null = null, prevParked = new Set<string>(), shotT = 0, snap = true, time = 0;
  const later: { at: number; f: () => void }[] = [];

  function apply(s: StageState, animate: boolean) {
    const anim = animate && !calm, oldCue = cue;
    cue = s.cue; hero = s.cue.hero; shotT = 0; if (!anim) snap = true;
    if (JSON.stringify(oldCue) !== JSON.stringify(cue)) { drawScreen(); flash = anim ? 1 : 0; }
    const target = new Map<string, { p: V3; yaw: number; wait: number }>();
    s.pool.forEach((c, k) => { const gap = Math.min(2.5, 17 / Math.max(1, s.pool.length - 1)); target.set(c, { p: v((k - (s.pool.length - 1) / 2) * gap, 0, POOL_Z), yaw: FACE, wait: k * 0.22 }); });
    for (const [m, cs] of Object.entries(s.waiting)) {
      const b = bayOf.get(m); if (!b) continue;
      cs.forEach((c, k) => target.set(c, cs.length === 1 ? { p: b.at.clone(), yaw: b.yaw, wait: 0 } : { p: T.clone().addScaledVector(b.d, R_APRON).addScaledVector(b.side, (k - (cs.length - 1) / 2) * 2.35), yaw: b.yaw, wait: 0 }));
    }
    for (const [m, c] of Object.entries(s.parked)) { const b = bayOf.get(m); if (b) target.set(c, { p: b.at.clone(), yaw: b.yaw, wait: 0 }); }
    if (hero) { const cur = mobs.get(hero), on = !!cur && cur.g.position.distanceTo(T) < 0.6; target.set(hero, { p: T.clone(), yaw: on ? cur!.yaw : FACE, wait: on ? 0 : 0.3 }); }
    for (const [key, t] of target) {
      let m = mobs.get(key);
      if (!m) {
        if (!anim) { spawn(key, t.p, t.yaw); continue; }
        m = spawn(key, gate(t.p.x), FACE);
      }
      if (!anim) { m.g.position.copy(t.p); m.yaw = t.yaw; m.g.rotation.y = t.yaw; m.move = null; } else go(m, t.p, t.yaw, t.wait);
    }
    for (const [key, m] of [...mobs]) if (!target.has(key)) { if (!anim) drop(m); else go(m, gate(m.g.position.x), FACE + Math.PI, 0, true); }
    const passed = new Set(s.passed);
    for (const p of people) {
      const id = p.seat.id, parked = s.parked[id], out = passed.has(id);
      drawTotem(p, { ...(parked ? { parked } : {}), waiting: s.waiting[id] ?? [], passed: out });
      p.beam.goal = parked ? 0.55 : s.waiting[id]?.length ? 0.16 : 0;
      p.lineMat.color.set(parked ? GOLD : p.seat.me ? RED : out ? 0x2a3140 : 0x8fa4c8).multiplyScalar(parked ? 2 : 1);
      p.shirt.color.set(out ? 0x555b66 : p.seat.me ? 0xd31b33 : SHIRTS[p.i % SHIRTS.length]!);
      if (anim && parked && !prevParked.has(id)) { const at = p.at.clone().setY(2.2); later.push({ at: time + 0.5, f: () => { burst(at, 140, 2.2, 5); p.cheer = time; } }); }
    }
    prevParked = new Set(Object.keys(s.parked));
    if (anim && (cue.kind === "together" || cue.kind === "won")) later.push({ at: time + 1.9, f: () => burst(v(T.x, cue.kind === "won" ? 7 : 13, T.z), 700, cue.kind === "won" ? 6 : 9, 0, true) }); // 1人版は窓が狭いので、低いところから降らせる
  }

  /* カメラ。場面ごとに1つの画を決めて、そこへゆっくり寄せる。縦長の画面では、主役が収まるまで引く */
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 160), HFOV = THREE.MathUtils.degToRad(64);
  let scale = 1;
  // HalfFloat と MSAA を一緒に使うと、真っ黒になる GPU がある（AMD の Direct3D 11 で確認）。光のにじみを残すため、MSAA をやめる（床の映り込みも同じ）
  const composerTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const composer = new EffectComposer(renderer, composerTarget), bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.45, 0.4, 1.2);
  // 強い映り込みが HalfFloat の上限を超えると、光のにじみがそれを画面じゅうに広げて真っ黒になる。にじませる前に、壊れた値を消して上限をかける
  const sane = new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform sampler2D tDiffuse; varying vec2 vUv; void main() { vec4 c = texture2D(tDiffuse, vUv); if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0, 0.0, 0.0, 1.0); gl_FragColor = vec4(clamp(c.rgb, 0.0, 24.0), c.a); }",
  });
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(sane); composer.addPass(bloom); composer.addPass(new OutputPass());
  function size() {
    const w = host.clientWidth || 1, h = host.clientHeight || 1, a = w / h;
    renderer.setPixelRatio(ratio()); renderer.setSize(w, h, false); composer.setPixelRatio(ratio()); composer.setSize(w, h);
    mirror?.getRenderTarget().setSize(Math.round(w * ratio() * 0.5), Math.round(h * ratio() * 0.5));
    const vf = Math.min(2 * Math.atan(Math.tan(HFOV / 2) / a), THREE.MathUtils.degToRad(72)), hf = 2 * Math.atan(Math.tan(vf / 2) * a);
    camera.fov = THREE.MathUtils.radToDeg(vf); camera.aspect = a; camera.updateProjectionMatrix(); scale = Math.tan(HFOV / 2) / Math.tan(hf / 2);
  }
  useMirror(hq);
  const ro = new ResizeObserver(size); ro.observe(host); size();

  const orbit = (r: number, h: number, a: number, at: number) => ({ pos: v(T.x + Math.sin(a) * r, h, T.z + Math.cos(a) * r), at: v(T.x, at, T.z) });
  function bayShot(id: string | undefined, t: number) {
    const b = id ? bayOf.get(id) : undefined; if (!b) return null;
    const pos = T.clone().addScaledVector(b.d, R_BAY - 6.4 + t * 0.12).addScaledVector(b.side, 1.5).setY(1.55);
    return { pos, at: b.at.clone().addScaledVector(b.d, 0.8).setY(1.15), fit: 1 };
  }
  function shot(t: number): { pos: V3; at: V3; fit: number } {
    t = Math.min(t, 14); // 押すまで進まない場面（抽選）で、カメラが車に突っ込まないように
    const c = cue, sgn = c.hero && [...c.hero].reduce((s, ch) => s + ch.charCodeAt(0), 0) % 2 ? 1 : -1;
    switch (c.kind) {
      case "intro": { const e = ease(Math.min(1, t / 3.4)); return { pos: v(0, lerp(10, 2.2, e), lerp(16, 10.5, e)), at: v(0, lerp(3, 6.8, e), SCREEN_Z), fit: 0.4 }; }
      case "round": return { pos: v(0, 2.1, 8 - t * 0.3), at: v(0, 5.4, SCREEN_Z), fit: 0.4 };
      case "nominate": return { ...orbit(6.6, 1.9, sgn * (0.6 + t * 0.09), -0.1), fit: 0.75 };
      case "speech": return { ...orbit(5.8, 2.1, 0.3 + t * 0.05, -1.1), fit: 0.8 };
      case "together": return { ...orbit(9.5, 3.8, -0.35 + t * 0.07, -0.2), fit: 0.7 };
      case "lottery": { const b = bayOf.get(c.who[0] ?? ""); if (!b) break; return { pos: T.clone().addScaledVector(b.d, 0.6 + t * 0.15).setY(1.7), at: T.clone().addScaledVector(b.d, R_APRON + 1).setY(0.95), fit: 1 }; }
      case "opened": case "pass": { const s = bayShot(c.who[0], t); if (s) return s; break; }
      case "signs": { if (c.who.length === 1) { const s = bayShot(c.who[0], t); if (s) return s; } return { pos: v(0, 7.2, 12.5 - t * 0.35), at: v(0, 0.4, -8), fit: 0.55 }; }
    }
    return { pos: v(0, 2.2, 10.5), at: v(0, 4, -10), fit: 0.4 };
  }
  const camPos = v(0, 10, 16), camAt = v(0, 3, SCREEN_Z), want = new THREE.Vector3(), wantAt = new THREE.Vector3();
  // 指でまわりを見回せる。離して4秒たつと、決まった画へ戻る
  let yawOff = 0, pitchOff = 0, touched = -1e9, drag: { x: number; y: number } | null = null;
  const el = renderer.domElement;
  const down = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); };
  const move = (e: PointerEvent) => {
    if (!drag) return;
    yawOff = clamp(yawOff - (e.clientX - drag.x) * 0.005, -1, 1); pitchOff = clamp(pitchOff + (e.clientY - drag.y) * 0.004, -0.45, 0.45);
    drag = { x: e.clientX, y: e.clientY }; touched = performance.now();
  };
  const up = () => { drag = null; touched = performance.now(); };
  const hook = (t: HTMLElement, on: boolean) => {
    const f = on ? t.addEventListener.bind(t) : t.removeEventListener.bind(t);
    f("pointerdown", down as EventListener); f("pointermove", move as EventListener); f("pointerup", up); f("pointercancel", up);
  };
  let grabbed: HTMLElement | null = null;
  hook(el, true);
  /* 窓の場面の画。大型画面と回転台の車が両方、窓に収まるまで引く（向きごとに、要所の点が窓の内側に入る距離を二分探索で探す） */
  const KEY = [v(T.x - TT_R, TT_H, T.z), v(T.x + TT_R, TT_H, T.z), v(T.x, TT_H, T.z + TT_R), v(T.x, 2, T.z), v(-6, 2.9, SCREEN_Z), v(6, 2.9, SCREEN_Z), v(0, 14.3, SCREEN_Z), v(-6.5, 13.4, SCREEN_Z), v(6.5, 13.4, SCREEN_Z)];
  const NEAR = [v(T.x - TT_R, TT_H, T.z), v(T.x + TT_R, TT_H, T.z), v(T.x, TT_H, T.z + TT_R), v(T.x, TT_H, T.z - TT_R), v(T.x, 2, T.z)];
  const AT = v(0, 4.4, -12.5), AT_NEAR = v(T.x, 0.9, T.z), fw = new THREE.Vector3(), rt = new THREE.Vector3(), upv = new THREE.Vector3(), q3 = new THREE.Vector3(), dir3 = new THREE.Vector3();
  function fitDist(dir: V3, tw: number, th: number, at: V3, keys: V3[]) {
    fw.copy(dir).negate(); rt.crossVectors(fw, UP).normalize(); upv.crossVectors(rt, fw);
    const ok = (d: number) => keys.every((p) => { q3.copy(p).sub(at).addScaledVector(dir, -d); const z = q3.dot(fw); return z > 0.5 && Math.abs(q3.dot(rt) / z) <= tw && Math.abs(q3.dot(upv) / z) <= th; });
    let lo = 4, hi = 34; if (ok(lo)) return lo;
    for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (ok(m)) hi = m; else lo = m; }
    return hi;
  }

  /* 毎フレーム */
  let paused = false, suspended = false, offset = false, raf = 0, last = performance.now(), frames = 0, slow = 0;
  const minGap = opts.maxFps ? 1000 / opts.maxFps - 2 : 0;
  const look3 = new THREE.Vector3(), side3 = new THREE.Vector3(), before = new THREE.Vector3();
  function tick(now: number) {
    raf = requestAnimationFrame(tick);
    if (minGap && now - last < minGap) return;
    const dt = Math.min(0.25, (now - last) / 1000); // 遅い端末でも、場面の時間内に車が着くように
    last = now; time += dt; if (!paused && !calm) shotT += dt;
    while (later.length && later[0]!.at <= time) later.shift()!.f();
    // 車
    for (const m of [...mobs.values()]) {
      const mv = m.move;
      if (mv) {
        if (mv.wait > 0) { mv.wait -= dt; continue; }
        before.copy(m.g.position).setY(0); mv.t = Math.min(1, mv.t + dt / mv.dur); const e = ease(mv.t);
        m.g.position.lerpVectors(mv.p0, mv.p1, e);
        const far = mv.p0.distanceTo(mv.p1) > 0.5, a = clamp(mv.t / 0.22, 0, 1), b = clamp((mv.t - 0.78) / 0.22, 0, 1);
        m.yaw = !far ? turn(mv.y0, mv.y1, e) : b > 0 ? turn(mv.h, mv.y1, ease(b)) : turn(mv.y0, mv.h, ease(a));
        const roll = (before.distanceTo(pv.copy(m.g.position).setY(0)) / m.wheel) * (mv.back ? 1 : -1);
        for (const w of m.wheels) w.rotation.y += roll;
        if (mv.t >= 1) { m.move = null; if (mv.leave) { drop(m); continue; } }
      } else if (m.id === hero && !calm) m.yaw += dt * 0.32; // 回転台の上で回る
      const dT = Math.hypot(m.g.position.x - T.x, m.g.position.z - T.z);
      m.g.position.y = TT_H * clamp((TT_R + 0.5 - dT) / 0.7, 0, 1); m.g.rotation.y = m.yaw;
    }
    const heroOn = !!hero && mobs.get(hero)?.move === null;
    if (heroOn && !calm) ttTop.rotation.y += dt * 0.32;
    ringGlow = lerp(ringGlow, heroOn ? 1.6 : 0.7, 1 - Math.exp(-dt * 2)); ringMat.color.set(CYAN).multiplyScalar(ringGlow * 1.3); ttMat.emissiveIntensity = 0.25 + ringGlow * 0.35;
    // 光
    const party = cue.kind === "intro" || cue.kind === "round" || cue.kind === "together" || cue.kind === "opened" || cue.kind === "won";
    // 窓の場面（1人版）は車に寄って見るので、光の筋を弱め、光のにじみ（ブルーム）を切る。にじみが窓いっぱいに靄をかけ、車が見えにくくなる
    const near = cue.kind === "lineup" || cue.kind === "won";
    for (const b of heroBeams) b.goal = heroOn ? (near ? 0.07 : 0.4) : 0.1 * (near ? 0.5 : 1);
    if (bloom.enabled) bloom.strength = lerp(bloom.strength, near ? 0 : 0.45, 1 - Math.exp(-dt * 3));
    sweep.forEach((b, i) => {
      b.goal = party ? (near ? 0.1 : 0.3) : near ? 0.03 : 0.05;
      if (!calm) { b.to.set(Math.sin(time * 0.45 + i * 1.7) * 9, 0, -6 + Math.cos(time * 0.38 + i * 2.3) * 7); aim(b); }
    });
    for (const b of beams) { b.level = lerp(b.level, b.goal, 1 - Math.exp(-dt * 3)); b.mat.uniforms.strength!.value = b.level; }
    key.intensity = lerp(key.intensity, heroOn ? (near ? 480 : 700) : 400, 1 - Math.exp(-dt * 2));
    flash = Math.max(0, flash - dt * 1.8); scrMat.color.setScalar(0.88 + flash * 0.7);
    // 人
    for (const p of people) {
      const c = time - p.cheer, jump = c < 1.8 && !calm ? Math.abs(Math.sin(c * 8)) * 0.42 * (1 - c / 1.8) : 0;
      p.g.position.y = p.base.y + jump + (calm ? 0 : Math.sin(time * 1.6 + p.i) * 0.015);
      if (p.mark) { p.mark.rotation.y = time * 2; p.mark.position.y = MARK_Y + (calm ? 0 : Math.sin(time * 3) * 0.06); }
    }
    confetti(dt, time); xmasTick?.(dt, near, time);
    // カメラ
    const win = cue.kind === "lineup" || cue.kind === "won" ? opts.window?.() ?? null : null;
    if (win) {
      // 窓の幅に回転台（約7m）が、窓の高さに車（約3m）が収まる距離から、ゆっくり左右に揺れて見る。窓の真ん中に回転台が来るよう、画面をずらす
      const r = win.getBoundingClientRect(), W = host.clientWidth || 1, H = host.clientHeight || 1;
      const vf = THREE.MathUtils.degToRad(camera.fov), hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
      // 正面やや上から、ゆっくり左右に揺れて見る。指で動かすと、まわりを回る
      const a = (calm ? 0 : Math.sin(time * 0.12) * 0.16) + yawOff * 2.4, e = clamp(0.1 + pitchOff * 1.3, 0.02, 0.85);
      dir3.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
      const tw = Math.tan(hf / 2) * (r.width / W) * 0.94, th = Math.tan(vf / 2) * (r.height / H) * 0.94;
      let at = AT, d = fitDist(dir3, tw, th, AT, KEY);
      if (d > 27) { at = AT_NEAR; d = fitDist(dir3.set(Math.sin(a) * Math.cos(e + 0.12), Math.sin(e + 0.12), Math.cos(a) * Math.cos(e + 0.12)), tw, th, AT_NEAR, NEAR); } // 窓が小さく、壁まで下がっても大型画面が収まらないときは、車だけを映す
      wantAt.copy(at); want.copy(at).addScaledVector(dir3, d); want.set(clamp(want.x, -21.5, 21.5), clamp(want.y, 0.6, 15), clamp(want.z, -22, 19));
      camera.setViewOffset(W, H, W / 2 - (r.left + r.width / 2), H / 2 - (r.top + r.height / 2), W, H); offset = true;
    } else {
      if (offset) { camera.clearViewOffset(); offset = false; }
      const s = shot(shotT), k = (1 + (scale - 1) * s.fit) * (camera.aspect > 1.2 && s.fit > 0.7 ? 1.3 : 1); // 横長の画面では字幕に隠れないよう少し引く
      want.copy(s.pos).sub(s.at).multiplyScalar(k).add(s.at); wantAt.copy(s.at);
      want.set(clamp(want.x, -21.5, 21.5), clamp(want.y, 0.6, 15), clamp(want.z, -22, 17.5));
    }
    if (snap) { camPos.copy(want); camAt.copy(wantAt); snap = false; }
    else { const f = 1 - Math.exp(-dt * 1.7); camPos.lerp(want, f); camAt.lerp(wantAt, f); }
    if (!drag && now - touched > 4000) { const f = Math.exp(-dt * 1.5); yawOff *= f; pitchOff *= f; }
    const lookYaw = win ? 0 : yawOff, lookPitch = win ? 0 : pitchOff; // 窓の場面では、指の動きはカメラを回すほうに使う
    look3.copy(camAt).sub(camPos).applyAxisAngle(UP, lookYaw); side3.crossVectors(look3, UP).normalize(); look3.applyAxisAngle(side3, -lookPitch);
    camera.position.copy(camPos); camera.lookAt(look3.add(camPos));
    if (bloom.enabled) composer.render(dt); else renderer.render(scene, camera);
    // 重い端末では、映り込み→解像度→光のにじみの順に落とす
    if (!force && ++frames > 30 && frames < 600) {
      slow = slow * 0.95 + (dt > 1 / 26 ? 0.05 : 0);
      if (slow > 0.6) { slow = 0; frames = 30; if (mirror) { useMirror(false); renderer.shadowMap.enabled = false; key.castShadow = false; } else if (hq) { hq = false; size(); } else bloom.enabled = false; }
    }
  }
  const vis = () => { cancelAnimationFrame(raf); if (!document.hidden && !suspended) { last = performance.now(); raf = requestAnimationFrame(tick); } };
  document.addEventListener("visibilitychange", vis); vis();

  return {
    apply,
    pause(on) { paused = on; }, // カメラのゆっくりした動きだけ止める。走っている車は止めない
    suspend(on) { suspended = on; vis(); },
    grab(t) { if (grabbed) hook(grabbed, false); grabbed = t; if (t) hook(t, true); }, // 描くのをやめる（上に結果の画面を重ねているあいだなど）
    dispose() {
      cancelAnimationFrame(raf); document.removeEventListener("visibilitychange", vis); ro.disconnect();
      hook(el, false); if (grabbed) hook(grabbed, false);
      for (const m of [...mobs.values()]) drop(m);
      useMirror(false);
      scene.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
      for (const d of kit.disposables) d.dispose();
      beamGeo.dispose(); env.dispose(); carEnv.dispose(); pmrem.dispose(); bloom.dispose(); sane.dispose(); composer.dispose(); composerTarget.dispose();
      renderer.dispose(); renderer.forceContextLoss(); el.remove();
    },
  };
}
