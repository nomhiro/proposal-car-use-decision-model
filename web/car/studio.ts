// 車の塗装やガラスに映り込ませる、撮影スタジオ風の背景。暗い壁、天井の大きな面光源、左右の細長い光、明るい床。
// 車は前が -x、横が z。壁に光の帯があるので、側面には長い横線のハイライトが走る。
import * as THREE from "three";

export function studioEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  // 壁：上から下へ、明るい空 → 暗い地平線 → 床の灰色
  const c = document.createElement("canvas"); c.width = 4; c.height = 256;
  const x = c.getContext("2d")!, g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#7a8494"); g.addColorStop(0.3, "#4a5260"); g.addColorStop(0.46, "#9aa3b0"); g.addColorStop(0.5, "#c5ccd6"); g.addColorStop(0.53, "#3d434d"); g.addColorStop(0.62, "#161a20"); g.addColorStop(0.8, "#2a2e35"); g.addColorStop(1, "#4a4f58");
  x.fillStyle = g; x.fillRect(0, 0, 4, 256);
  const wallTex = new THREE.CanvasTexture(c); wallTex.colorSpace = THREE.SRGBColorSpace;
  const wall = new THREE.Mesh(new THREE.SphereGeometry(30, 32, 16), new THREE.MeshBasicMaterial({ map: wallTex, side: THREE.BackSide }));
  scene.add(wall);
  const box = (w: number, h: number, p: [number, number, number], i: number, tint = 0xffffff) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(i), side: THREE.DoubleSide }));
    m.position.set(...p); m.lookAt(0, 0, 0); scene.add(m);
  };
  box(16, 7, [0, 11, 0], 3.2);                    // 天井の大きな面光源
  box(15, 2.6, [0, 3.2, 12], 2.4);                // 横（+z）の長い帯
  box(15, 2.6, [0, 3.2, -12], 2.0, 0xdfe9ff);     // 横（-z）の長い帯
  box(7, 3.4, [-13, 3.4, 0], 1.7, 0xfff3e0);      // 前
  box(7, 3.4, [13, 3.4, 0], 1.5);                 // 後ろ
  box(2, 6, [-9, 4, 9], 2.6); box(2, 6, [9, 4, -9], 2.6); // 斜めの縦帯（角の光）
  const pm = new THREE.PMREMGenerator(renderer), tex = pm.fromScene(scene, 0.03).texture;
  pm.dispose(); wall.geometry.dispose(); (wall.material as THREE.Material).dispose(); wallTex.dispose();
  scene.traverse((o) => { if (o instanceof THREE.Mesh && o !== wall) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
  return tex;
}
