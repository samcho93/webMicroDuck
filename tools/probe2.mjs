import loadMujoco from '@mujoco/mujoco';
import fs from 'node:fs';
import { Engine } from '../src/sim/engine.js';
const mj = await loadMujoco();
await Engine.loadAssets(mj, async p => new Uint8Array(fs.readFileSync('public/assets/microduck/' + p)));
const e = new Engine(mj); e.load('groundcontact','flat');
const d=e.data, m=e.model;
for (const nm of ['head_camera','tof','mouth_tip','imu']) {
  const s = mj.mj_name2id(m, mj.mjtObj.mjOBJ_SITE.value, nm);
  const R = Array.from(d.site_xmat.slice(s*9,s*9+9)).map(x=>x.toFixed(2));
  console.log(nm, Array.from(d.site_xpos.slice(s*3,s*3+3)).map(x=>x.toFixed(3)), 'cols x:',[R[0],R[3],R[6]],'y:',[R[1],R[4],R[7]],'z:',[R[2],R[5],R[8]]);
}
const cam = mj.mj_name2id(m, mj.mjtObj.mjOBJ_CAMERA.value, 'head_camera');
const C = Array.from(d.cam_xmat.slice(cam*9,cam*9+9)).map(x=>x.toFixed(2));
console.log('camera -z (view):', [-C[2],-C[5],-C[8]], 'cam y (up):',[C[1],C[4],C[7]]);
// mj_ray test
const gid = new mj.IntBuffer(1);
const s = mj.mj_name2id(m, mj.mjtObj.mjOBJ_SITE.value, 'tof');
const p=[d.site_xpos[s*3],d.site_xpos[s*3+1],d.site_xpos[s*3+2]];
const nrm = new mj.DoubleBuffer(3); try { const dist = mj.mj_ray(m,d,p,[0.3,0,-1],[1,1,1,1,1,1],true,e.idx.trunk,gid,nrm); console.log('ray dist', dist, gid.GetView()[0]); } catch(err){ console.log('ray err', err.message); }
const jacp = new mj.DoubleBuffer(3*m.nv), jacr = new mj.DoubleBuffer(3*m.nv);
mj.mj_jacSite(m,d,jacp,jacr,e.idx.leftFootSite); console.log('jac ok', jacp.GetView().length);
console.log('bodies', Array.from({length:m.nbody},(_,i)=>mj.mj_id2name(m,mj.mjtObj.mjOBJ_BODY.value,i)).join(','));
console.log('masses', Array.from(m.body_mass).map(x=>x.toFixed(4)).join(','), 'total', Array.from(m.body_mass).reduce((a,b)=>a+b,0).toFixed(3));
