// three.js renderer driven directly by MuJoCo's compiled model (mesh_vert/mesh_face) and
// per-step geom poses, so what you see is exactly what the physics engine simulates.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { creasedGeometry } from './creased.js';

const JAW_PIVOT = [0, 0, 0.0075]; // mouth servo axis in the jaw STL frame (m), axis = +x

export class Viewer {
  constructor(container, engine) {
    this.container = container; this.engine = engine;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(2, window.devicePixelRatio));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    container.appendChild(r.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xdfe6ee);
    this.scene.fog = new THREE.Fog(0xdfe6ee, 3, 9);
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.005, 50);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(0.55, -0.55, 0.32);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.target.set(0, 0, 0.08);
    this.controls.enableDamping = true; this.controls.dampingFactor = 0.12;
    this.controls.minDistance = 0.08; this.controls.maxDistance = 6;
    const hemi = new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.1); hemi.position.set(0, 0, 1); this.scene.add(hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(1.2, -0.8, 2.0); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -0.6; sc.right = 0.6; sc.top = 0.6; sc.bottom = -0.6; sc.near = 0.1; sc.far = 6;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.002;
    this.scene.add(sun); this.scene.add(sun.target);
    this.root = new THREE.Group(); this.scene.add(this.root);
    this.overlay = new THREE.Group(); this.scene.add(this.overlay);
    this.follow = true; this.showCollision = false; this.showCom = true; this.showContacts = true; this.showTrail = true; this.showTof = false;
    this.trail = []; this.trailLine = null;
    this.pip = { enabled: false, camera: new THREE.PerspectiveCamera(62, 16 / 9, 0.005, 20) };
    this.pip.camera.up.set(0, 0, 1);
    this.raycaster = new THREE.Raycaster();
    this.drag = null;
    this.buildOverlays();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.installDrag();
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  buildOverlays() {
    const mk = (c, r) => new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), new THREE.MeshBasicMaterial({ color: c, depthTest: false, transparent: true, opacity: 0.9 }));
    this.comMarker = mk(0xff2d55, 0.006); this.comMarker.renderOrder = 10; this.overlay.add(this.comMarker);
    this.comLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineDashedMaterial({ color: 0xff2d55, dashSize: 0.006, gapSize: 0.004, depthTest: false }));
    this.overlay.add(this.comLine);
    this.supportPoly = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x0a84ff, depthTest: false }));
    this.overlay.add(this.supportPoly);
    this.cmdArrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.1, 0x34c759, 0.025, 0.015);
    this.overlay.add(this.cmdArrow);
    this.velArrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.1, 0xff9f0a, 0.025, 0.015);
    this.overlay.add(this.velArrow);
    this.forceArrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.1, 0xff3b30, 0.03, 0.02);
    this.forceArrow.visible = false; this.overlay.add(this.forceArrow);
    this.contactGroup = new THREE.Group(); this.overlay.add(this.contactGroup);
    this.tofGroup = new THREE.Group(); this.overlay.add(this.tofGroup);
  }

  /** (Re)build meshes from the current MuJoCo model */
  build() {
    const m = this.engine.model;
    this.root.clear();
    this.geoms = [];
    const meshCache = new Map();
    for (let g = 0; g < m.ngeom; g++) {
      const group = m.geom_group[g];
      const type = m.geom_type[g];
      const isCol = group === 3;
      let geo = null;
      const size = [m.geom_size[g * 3], m.geom_size[g * 3 + 1], m.geom_size[g * 3 + 2]];
      if (type === 0) { // plane
        geo = new THREE.PlaneGeometry(40, 40);
      } else if (type === 1) { // hfield
        geo = this.hfieldGeometry(m.geom_dataid[g]);
      } else if (type === 2) geo = new THREE.SphereGeometry(size[0], 32, 20);
      else if (type === 3) { geo = new THREE.CapsuleGeometry(size[0], size[1] * 2, 8, 16); geo.rotateX(Math.PI / 2); }
      else if (type === 5) { geo = new THREE.CylinderGeometry(size[0], size[0], size[1] * 2, 32); geo.rotateX(Math.PI / 2); }
      else if (type === 6) geo = new THREE.BoxGeometry(size[0] * 2, size[1] * 2, size[2] * 2);
      else if (type === 7) {
        const mid = m.geom_dataid[g];
        const key = isCol ? 'c' + mid : 'v' + mid;
        if (!meshCache.has(key)) meshCache.set(key, isCol ? this.meshGeometry(mid) : (this.hiResGeometry(mid) || this.meshGeometry(mid)));
        geo = meshCache.get(key);
      }
      if (!geo) continue;
      let rgba;
      const mat = m.geom_matid[g];
      if (mat >= 0) rgba = [m.mat_rgba[mat * 4], m.mat_rgba[mat * 4 + 1], m.mat_rgba[mat * 4 + 2], m.mat_rgba[mat * 4 + 3]];
      else rgba = [m.geom_rgba[g * 4], m.geom_rgba[g * 4 + 1], m.geom_rgba[g * 4 + 2], m.geom_rgba[g * 4 + 3]];
      let material;
      if (type === 0) {
        material = new THREE.MeshStandardMaterial({ map: this.checkerTexture(rgba), roughness: 0.85, metalness: 0 });
      } else if (isCol) {
        material = new THREE.MeshBasicMaterial({ color: 0x00c7be, wireframe: true, transparent: true, opacity: 0.35 });
      } else {
        const c = new THREE.Color(rgba[0], rgba[1], rgba[2]);
        material = new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.05, transparent: rgba[3] < 1, opacity: rgba[3] });
        if (m.mat_reflectance && mat >= 0 && m.mat_reflectance[mat] > 0.2) { material.roughness = 0.15; material.metalness = 0.1; }
      }
      const mesh = new THREE.Mesh(geo, material);
      mesh.castShadow = type !== 0 && !isCol; mesh.receiveShadow = true;
      mesh.userData = { geom: g, body: m.geom_bodyid[g], isCol };
      mesh.matrixAutoUpdate = false;
      mesh.visible = isCol ? this.showCollision : true;
      if (type === 0) mesh.userData.plane = true;
      if (type === 7 && !isCol) this.markJaw(mesh, m.geom_dataid[g]);
      this.root.add(mesh);
      this.geoms.push(mesh);
    }
    this.trail = [];
    this.update(true);
  }

  checkerTexture(rgba) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 256;
    const ctx = cv.getContext('2d');
    const ice = rgba[2] > 0.9 && rgba[0] < 0.8;
    ctx.fillStyle = ice ? '#cfe6f7' : '#d4d9de'; ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = ice ? '#bcdcf3' : '#c3c9cf'; ctx.fillRect(0, 0, 128, 128); ctx.fillRect(128, 128, 128, 128);
    ctx.strokeStyle = ice ? '#a4cbe8' : '#9aa3ad'; ctx.lineWidth = 2; ctx.strokeRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(80, 80); // 0.25 m squares on 40 m plane... 0.5m tile
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return t;
  }

  meshGeometry(mid) {
    const m = this.engine.model;
    const va = m.mesh_vertadr[mid], vn = m.mesh_vertnum[mid];
    const fa = m.mesh_faceadr[mid], fn = m.mesh_facenum[mid];
    const pos = new Float32Array(fn * 9);
    for (let f = 0; f < fn; f++) for (let k = 0; k < 3; k++) {
      const v = va + m.mesh_face[(fa + f) * 3 + k];
      pos[f * 9 + k * 3] = m.mesh_vert[v * 3]; pos[f * 9 + k * 3 + 1] = m.mesh_vert[v * 3 + 1]; pos[f * 9 + k * 3 + 2] = m.mesh_vert[v * 3 + 2];
    }
    let geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    try { geo = toCreasedNormals(geo, Math.PI / 6); } catch (e) { geo.computeVertexNormals(); }
    void vn;
    return geo;
  }

  meshName(mid) {
    const mj = this.engine.mj, t = mj.mjtObj.mjOBJ_MESH;
    return mj.mj_id2name(this.engine.model, t?.value ?? t, mid);
  }

  /** The beak's lower half (jaw + its soft pad) hangs on the 15th servo, which the walking MJCF
   *  does not model (no joint). Visual only: rotate those meshes about the mouth servo axis, which
   *  in the STL frame is the x axis through (y 0, z 7.5 mm) (the servo sits at body (3, 25.5, -18) mm).
   *  Precompute M = stl->geom-local map so the rotation can be built in the STL frame. */
  markJaw(mesh, mid) {
    const name = this.meshName(mid);
    if (name !== 'jaw' && name !== 'jaw_soft') return;
    const m = this.engine.model;
    const R = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion(m.mesh_quat[mid * 4 + 1], m.mesh_quat[mid * 4 + 2], m.mesh_quat[mid * 4 + 3], m.mesh_quat[mid * 4])).transpose();
    const M = R.multiply(new THREE.Matrix4().makeTranslation(-m.mesh_pos[mid * 3], -m.mesh_pos[mid * 3 + 1], -m.mesh_pos[mid * 3 + 2]));
    mesh.userData.jaw = { M, Minv: M.clone().invert() };
  }

  /** Original-resolution visual mesh (physics keeps the decimated one), placed in MuJoCo's mesh frame:
   *  MuJoCo stores mesh vertices as R(mesh_quat)^T (v - mesh_pos), so apply the same map to the hi-res vertices. */
  hiResGeometry(mid) {
    const name = this.meshName(mid), src = this.hiRes?.get(name);
    if (!src) return null;
    const m = this.engine.model;
    // same mesh -> same mesh_pos/quat in every variant, so the processed geometry can be reused across reloads
    const ck = name + ':' + Array.from(m.mesh_pos.subarray(mid * 3, mid * 3 + 3)).join(',');
    this.hiCache ??= new Map();
    if (this.hiCache.has(ck)) return this.hiCache.get(ck);
    const p = [m.mesh_pos[mid * 3], m.mesh_pos[mid * 3 + 1], m.mesh_pos[mid * 3 + 2]];
    const R = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion(m.mesh_quat[mid * 4 + 1], m.mesh_quat[mid * 4 + 2], m.mesh_quat[mid * 4 + 3], m.mesh_quat[mid * 4])).transpose();
    const M = R.multiply(new THREE.Matrix4().makeTranslation(-p[0], -p[1], -p[2]));
    const { v, f } = src;
    const geo = creasedGeometry(v, f, Math.PI / 6);
    geo.applyMatrix4(M); // rotation + translation: normals follow the rotation
    this.hiCache.set(ck, geo);
    return geo;
  }

  /** fetch the original-resolution meshes in the background, then swap them into the scene */
  async loadHiRes(fetchJson, names) {
    const dec = (b64, T) => { const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return new T(u8.buffer); };
    const map = new Map();
    await Promise.all(names.map(async (n) => {
      try { const j = await fetchJson(n); map.set(n.replace(/\.stl$/, ''), { v: dec(j.vertices, Float32Array), f: dec(j.faces, Uint32Array) }); } catch (e) { console.warn('hi-res mesh', n, e); }
    }));
    this.hiRes = map;
    this.swapHiRes();
    return map.size;
  }

  swapHiRes() {
    if (!this.geoms || !this.hiRes) return;
    const m = this.engine.model, cache = new Map();
    for (const mesh of this.geoms) {
      const g = mesh.userData.geom;
      if (m.geom_type[g] !== 7 || mesh.userData.isCol) continue;
      const mid = m.geom_dataid[g];
      if (!cache.has(mid)) cache.set(mid, this.hiResGeometry(mid));
      const geo = cache.get(mid);
      if (geo && mesh.geometry !== geo) mesh.geometry = geo;
    }
  }

  hfieldGeometry(hid) {
    const m = this.engine.model;
    const nr = m.hfield_nrow[hid], nc = m.hfield_ncol[hid];
    const sx = m.hfield_size[hid * 4], sy = m.hfield_size[hid * 4 + 1], sz = m.hfield_size[hid * 4 + 2];
    const adr = m.hfield_adr[hid];
    const geo = new THREE.PlaneGeometry(2 * sx, 2 * sy, nc - 1, nr - 1);
    const p = geo.attributes.position;
    for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
      const i = r * nc + c;
      // PlaneGeometry rows go top (+y) to bottom; MuJoCo row 0 is -y
      const row = nr - 1 - r;
      p.setZ(i, m.hfield_data[adr + row * nc + c] * sz);
    }
    geo.computeVertexNormals();
    return geo;
  }

  setCollisionVisible(v) { this.showCollision = v; for (const g of this.geoms || []) if (g.userData.isCol) g.visible = v; }

  /** mouth servo angle (rad, -5° closed-and-pressing .. 30° open); set by the app each frame.
   *  Shown with a short lag like the servo, and never below 0 (the -5° press does not move the mesh). */
  jawLocal(j) {
    const a = Math.max(0, this.mouthShown), pv = JAW_PIVOT;
    if (j.angle !== a) {
      j.angle = a;
      const Rp = new THREE.Matrix4().makeTranslation(pv[0], pv[1], pv[2])
        .multiply(new THREE.Matrix4().makeRotationX(a))
        .multiply(new THREE.Matrix4().makeTranslation(-pv[0], -pv[1], -pv[2]));
      j.L = j.M.clone().multiply(Rp).multiply(j.Minv);
    }
    return j.L;
  }

  update(force = false) {
    const tgt = this.mouth ?? 0;
    this.mouthShown = this.mouthShown === undefined ? tgt : this.mouthShown + (tgt - this.mouthShown) * 0.35;
    const d = this.engine.data;
    if (!d || !this.geoms) return;
    const mtx = new THREE.Matrix4();
    for (const mesh of this.geoms) {
      const g = mesh.userData.geom;
      const p = d.geom_xpos, R = d.geom_xmat;
      mtx.set(
        R[g * 9], R[g * 9 + 1], R[g * 9 + 2], p[g * 3],
        R[g * 9 + 3], R[g * 9 + 4], R[g * 9 + 5], p[g * 3 + 1],
        R[g * 9 + 6], R[g * 9 + 7], R[g * 9 + 8], p[g * 3 + 2],
        0, 0, 0, 1);
      mesh.matrix.copy(mtx);
      if (mesh.userData.jaw) mesh.matrix.multiply(this.jawLocal(mesh.userData.jaw));
      mesh.matrixWorldNeedsUpdate = true;
    }
    const e = this.engine;
    const tp = e.trunkPos();
    // follow camera
    if (this.follow) {
      const tgt = new THREE.Vector3(tp[0], tp[1], Math.max(0.05, tp[2] - 0.03));
      const delta = tgt.clone().sub(this.controls.target);
      this.controls.target.add(delta); this.camera.position.add(delta);
    }
    this.sun.position.set(tp[0] + 1.2, tp[1] - 0.8, 2.0); this.sun.target.position.set(tp[0], tp[1], 0); this.sun.target.updateMatrixWorld();
    // CoM + support polygon
    const tb = e.idx.trunk;
    const com = [d.subtree_com[tb * 3], d.subtree_com[tb * 3 + 1], d.subtree_com[tb * 3 + 2]];
    this.comMarker.position.set(...com); this.comMarker.visible = this.showCom;
    this.comLine.geometry.setFromPoints([new THREE.Vector3(...com), new THREE.Vector3(com[0], com[1], 0.001)]);
    this.comLine.computeLineDistances(); this.comLine.visible = this.showCom;
    this.comProj = com;
    // trail
    if (this.showTrail) {
      const last = this.trail[this.trail.length - 1];
      if (!last || Math.hypot(last.x - tp[0], last.y - tp[1]) > 0.01) {
        this.trail.push(new THREE.Vector3(tp[0], tp[1], 0.002));
        if (this.trail.length > 600) this.trail.shift();
        if (this.trailLine) { this.overlay.remove(this.trailLine); this.trailLine.geometry.dispose(); }
        this.trailLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(this.trail), new THREE.LineBasicMaterial({ color: 0x5856d6, transparent: true, opacity: 0.6 }));
        this.overlay.add(this.trailLine);
      }
    } else if (this.trailLine) { this.trailLine.visible = false; }
    if (this.trailLine) this.trailLine.visible = this.showTrail;
    this.updateContacts();
    void force;
  }

  updateCommandArrows(cmdTwist, quatYaw) {
    const e = this.engine, tp = e.trunkPos();
    const yaw = quatYaw;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const vx = cmdTwist[0], vy = cmdTwist[1];
    const dir = new THREE.Vector3(c * vx - s * vy, s * vx + c * vy, 0);
    const len = dir.length();
    this.cmdArrow.visible = len > 0.01;
    if (len > 0.01) { this.cmdArrow.position.set(tp[0], tp[1], 0.004); this.cmdArrow.setDirection(dir.normalize()); this.cmdArrow.setLength(0.05 + len * 0.5, 0.025, 0.015); }
    const v = e.baseLinVelWorld();
    const vv = new THREE.Vector3(v[0], v[1], 0); const vl = vv.length();
    this.velArrow.visible = vl > 0.01;
    if (vl > 0.01) { this.velArrow.position.set(tp[0], tp[1], 0.006); this.velArrow.setDirection(vv.normalize()); this.velArrow.setLength(0.05 + vl * 0.5, 0.025, 0.015); }
  }

  updateContacts() {
    const e = this.engine, d = e.data, m = e.model;
    this.contactGroup.clear();
    if (!this.showContacts) { this.supportPoly.visible = false; return; }
    const n = d.ncon;
    const pts = [];
    if (n > 0) {
      const cv = d.contact;
      for (let k = 0; k < Math.min(n, 60); k++) {
        const c = cv.get(k);
        const b1 = m.geom_bodyid[c.geom1], b2 = m.geom_bodyid[c.geom2];
        const robot = e.isRobotBody(b1) || e.isRobotBody(b2);
        const ground = b1 === 0 || b2 === 0;
        if (robot && ground) {
          const p = c.pos;
          pts.push([p[0], p[1]]);
          const dot = new THREE.Mesh(new THREE.SphereGeometry(0.003, 8, 6), new THREE.MeshBasicMaterial({ color: 0x0a84ff, depthTest: false }));
          dot.position.set(p[0], p[1], p[2]); dot.renderOrder = 11;
          this.contactGroup.add(dot);
        }
        c.delete?.();
      }
      cv.delete();
    }
    // convex hull of ground contacts = support polygon
    const hull = convexHull(pts);
    if (hull.length >= 2) {
      const v = hull.map(p => new THREE.Vector3(p[0], p[1], 0.0015)); v.push(v[0].clone());
      this.supportPoly.geometry.dispose(); this.supportPoly.geometry = new THREE.BufferGeometry().setFromPoints(v);
      this.supportPoly.visible = true;
    } else this.supportPoly.visible = false;
    this.support = hull;
  }

  drawTof(points) {
    this.tofGroup.clear();
    if (!this.showTof || !points) return;
    const geo = new THREE.BufferGeometry().setFromPoints(points.flatMap(([a, b]) => [new THREE.Vector3(...a), new THREE.Vector3(...b)]));
    this.tofGroup.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xaf52de, transparent: true, opacity: 0.5 })));
  }

  render(pipCanvasCtx) {
    this.controls.update();
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, this.container.clientWidth, this.container.clientHeight);
    this.renderer.render(this.scene, this.camera);
    if (this.pip.enabled) this.renderPip();
    void pipCanvasCtx;
  }

  renderPip() {
    const e = this.engine, d = e.data, s = e.idx.headCam;
    if (s < 0) return;
    const p = [d.site_xpos[s * 3], d.site_xpos[s * 3 + 1], d.site_xpos[s * 3 + 2]];
    const R = d.site_xmat.subarray(s * 9, s * 9 + 9);
    // site frame: x axis = viewing direction (site quat rotates optical axis)
    const fwd = new THREE.Vector3(R[0], R[3], R[6]);
    const up = new THREE.Vector3(R[2], R[5], R[8]).negate();
    const cam = this.pip.camera;
    cam.position.set(...p); cam.up.copy(up); cam.lookAt(cam.position.clone().add(fwd));
    const W = this.container.clientWidth, H = this.container.clientHeight;
    const w = Math.round(W * 0.28), h = Math.round(w * 9 / 16);
    const r = this.renderer;
    r.setScissorTest(true);
    r.setScissor(W - w - 10, 10, w, h); r.setViewport(W - w - 10, 10, w, h);
    this.overlay.visible = false;
    r.render(this.scene, cam);
    this.overlay.visible = true;
    r.setScissorTest(false);
  }

  installDrag() {
    const el = this.renderer.domElement;
    const ndc = (ev) => { const r = el.getBoundingClientRect(); return new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); };
    el.addEventListener('pointerdown', (ev) => {
      if (!ev.shiftKey && !ev.ctrlKey) return;
      this.raycaster.setFromCamera(ndc(ev), this.camera);
      const hits = this.raycaster.intersectObjects(this.geoms.filter(g => !g.userData.plane && g.visible), false);
      const hit = hits.find(h => h.object.userData.body > 0);
      if (!hit) return;
      this.controls.enabled = false;
      const body = hit.object.userData.body;
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(this.camera.getWorldDirection(new THREE.Vector3()).negate(), hit.point);
      this.drag = { body, plane, anchor: hit.point.clone(), target: hit.point.clone() };
      el.setPointerCapture(ev.pointerId);
    });
    el.addEventListener('pointermove', (ev) => {
      if (!this.drag) return;
      this.raycaster.setFromCamera(ndc(ev), this.camera);
      const p = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.drag.plane, p)) this.drag.target.copy(p);
    });
    const end = () => { if (this.drag) { this.drag = null; this.controls.enabled = true; this.engine.dragForce = null; this.forceArrow.visible = false; } };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }

  /** spring force from the dragged point (called every physics frame) */
  applyDrag() {
    if (!this.drag) return;
    const e = this.engine, d = e.data, b = this.drag.body;
    const bp = new THREE.Vector3(d.xipos[b * 3], d.xipos[b * 3 + 1], d.xipos[b * 3 + 2]);
    const f = this.drag.target.clone().sub(bp).multiplyScalar(40);
    if (f.length() > 6) f.setLength(6);
    e.dragForce = { body: b, f: [f.x, f.y, f.z] };
    this.forceArrow.visible = true;
    this.forceArrow.position.copy(bp); this.forceArrow.setDirection(f.clone().normalize()); this.forceArrow.setLength(Math.max(0.03, f.length() * 0.05), 0.02, 0.012);
  }
}

function convexHull(points) {
  if (points.length < 3) return points;
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
  for (const q of p.reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
  upper.pop(); lower.pop();
  return lower.concat(upper);
}
