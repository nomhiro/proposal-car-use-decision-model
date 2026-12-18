// 灯火やグリルの「中身」の模様。canvas に描いて、薄い面にして車体へ貼る。実車のロゴや意匠は写さない。
import * as THREE from "three";
import { canvas } from "./util";

export interface Decals { head: THREE.Material; round: THREE.Material; tail: THREE.Material; tailTall: THREE.Material; grille: THREE.Material; intake: THREE.Material; tailLens: THREE.Material }

export function makeDecals(keep: <M extends { dispose(): void }>(m: M) => M, env?: THREE.Texture): Decals {
  const tex = (c: HTMLCanvasElement) => { const t = keep(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const basic = (c: HTMLCanvasElement, gain: number) => keep(new THREE.MeshBasicMaterial({ map: tex(c), side: THREE.DoubleSide, alphaTest: 0.35, color: new THREE.Color(gain, gain, gain) }));
  const shape = (x: CanvasRenderingContext2D, w: number, h: number, r: number, inset = 3) => { x.beginPath(); x.roundRect(inset, inset, w - inset * 2, h - inset * 2, r); };

  // ヘッドライト：暗い中身、明るい昼間点灯の線、2つの投光器、外の端の橙
  const head = (() => {
    const [c, x] = canvas(320, 100); shape(x, 320, 100, 44);
    const g = x.createLinearGradient(0, 0, 0, 100); g.addColorStop(0, "#1b2431"); g.addColorStop(1, "#06090d"); x.fillStyle = g; x.fill();
    x.lineWidth = 4; x.strokeStyle = "#aab3bf"; x.stroke();
    x.save(); shape(x, 320, 100, 44, 6); x.clip();
    // 昼間点灯の線（上の縁にそって）
    x.strokeStyle = "#ffffff"; x.lineWidth = 9; x.lineCap = "round"; x.beginPath(); x.moveTo(34, 30); x.quadraticCurveTo(160, 16, 290, 30); x.stroke();
    x.strokeStyle = "rgba(190,215,255,.55)"; x.lineWidth = 17; x.beginPath(); x.moveTo(34, 30); x.quadraticCurveTo(160, 16, 290, 30); x.stroke();
    const unit = (cx: number, cy: number, r: number) => {
      x.fillStyle = "#313944"; x.beginPath(); x.arc(cx, cy, r + 5, 0, 7); x.fill();
      const rg = x.createRadialGradient(cx - r * 0.25, cy - r * 0.25, 1, cx, cy, r); rg.addColorStop(0, "#ffffff"); rg.addColorStop(0.35, "#d6e6ff"); rg.addColorStop(0.8, "#5d7597"); rg.addColorStop(1, "#1a2433");
      x.fillStyle = rg; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill();
      x.strokeStyle = "rgba(255,255,255,.5)"; x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, r * 0.55, 0, 7); x.stroke();
    };
    unit(112, 64, 22); unit(182, 64, 17);
    x.fillStyle = "#ff9a1a"; x.beginPath(); x.roundRect(238, 56, 52, 14, 7); x.fill();
    x.restore(); return basic(c, 1.0);
  })();
  // 丸いヘッドライト：反射板の輪と電球
  const round = (() => {
    const [c, x] = canvas(128, 128);
    x.fillStyle = "#0c1116"; x.beginPath(); x.arc(64, 64, 62, 0, 7); x.fill();
    const rg = x.createRadialGradient(64, 64, 4, 64, 64, 58); rg.addColorStop(0, "#ffffff"); rg.addColorStop(0.18, "#fff6dc"); rg.addColorStop(0.4, "#8a8f98"); rg.addColorStop(0.7, "#3b424c"); rg.addColorStop(1, "#14181e");
    x.fillStyle = rg; x.beginPath(); x.arc(64, 64, 56, 0, 7); x.fill();
    x.strokeStyle = "rgba(255,255,255,.45)"; x.lineWidth = 2; for (const r of [24, 38, 50]) { x.beginPath(); x.arc(64, 64, r, 0, 7); x.stroke(); }
    x.strokeStyle = "rgba(0,0,0,.35)"; for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; x.beginPath(); x.moveTo(64 + Math.cos(a) * 14, 64 + Math.sin(a) * 14); x.lineTo(64 + Math.cos(a) * 56, 64 + Math.sin(a) * 56); x.stroke(); }
    return basic(c, 1.0);
  })();
  // テールランプ（横長）：赤い灯の線を重ね、橙のウインカーと白い後退灯
  const tail = (() => {
    const [c, x] = canvas(256, 96); shape(x, 256, 96, 40);
    const g = x.createLinearGradient(0, 0, 0, 96); g.addColorStop(0, "#5a0510"); g.addColorStop(1, "#1d0206"); x.fillStyle = g; x.fill();
    x.lineWidth = 3; x.strokeStyle = "#3a0a10"; x.stroke();
    x.save(); shape(x, 256, 96, 40, 5); x.clip();
    for (let i = 0; i < 3; i++) { x.fillStyle = i === 0 ? "#ff3042" : "#e0182c"; x.fillRect(20, 18 + i * 16, 196, 8); }
    x.fillStyle = "#ffb02e"; x.fillRect(20, 68, 86, 9); x.fillStyle = "#f4f6fa"; x.fillRect(118, 68, 70, 9);
    x.fillStyle = "rgba(255,70,90,.4)"; x.beginPath(); x.arc(226, 48, 16, 0, 7); x.fill();
    x.restore(); return basic(c, 1.3);
  })();
  // テールランプ（縦長、バンやミニバン）
  const tailTall = (() => {
    const [c, x] = canvas(96, 256); shape(x, 96, 256, 30);
    const g = x.createLinearGradient(0, 0, 96, 0); g.addColorStop(0, "#5a0510"); g.addColorStop(1, "#1d0206"); x.fillStyle = g; x.fill();
    x.lineWidth = 3; x.strokeStyle = "#3a0a10"; x.stroke();
    x.save(); shape(x, 96, 256, 30, 5); x.clip();
    x.fillStyle = "#ff2c40"; x.fillRect(22, 22, 20, 150); x.fillStyle = "#e0182c"; x.fillRect(52, 22, 20, 150);
    x.fillStyle = "#ffb02e"; x.fillRect(22, 184, 50, 20); x.fillStyle = "#f4f6fa"; x.fillRect(22, 214, 50, 18);
    x.restore(); return basic(c, 1.3);
  })();
  // グリル：細かい網目（ななめの格子）
  const grille = (() => {
    const [c, x] = canvas(256, 64); x.fillStyle = "#07090b"; x.fillRect(0, 0, 256, 64);
    x.strokeStyle = "#69727d"; x.lineWidth = 1.6; for (let i = -64; i < 256 + 64; i += 9) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 64, 64); x.moveTo(i + 64, 0); x.lineTo(i, 64); x.stroke(); }
    const e = x.createLinearGradient(0, 0, 0, 64); e.addColorStop(0, "rgba(0,0,0,.55)"); e.addColorStop(0.2, "rgba(0,0,0,0)"); e.addColorStop(0.8, "rgba(0,0,0,0)"); e.addColorStop(1, "rgba(0,0,0,.6)"); x.fillStyle = e; x.fillRect(0, 0, 256, 64);
    return keep(new THREE.MeshBasicMaterial({ map: tex(c), side: THREE.DoubleSide }));
  })();
  // バンパー下の吸気口：横のルーバー
  const intake = (() => {
    const [c, x] = canvas(256, 48); x.fillStyle = "#050608"; x.fillRect(0, 0, 256, 48);
    for (let i = 0; i < 5; i++) { x.fillStyle = "#2a2f36"; x.fillRect(6, 5 + i * 8.6, 244, 3.4); x.fillStyle = "#4a515a"; x.fillRect(6, 5 + i * 8.6, 244, 1.2); }
    return keep(new THREE.MeshBasicMaterial({ map: tex(c), side: THREE.DoubleSide }));
  })();
  const tailLens = keep(new THREE.MeshPhysicalMaterial({ color: 0x2a0004, emissive: 0x5a0008, emissiveIntensity: 0.5, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03, ...(env ? { envMap: env } : {}) }));
  return { head, round, tail, tailTall, grille, intake, tailLens };
}
