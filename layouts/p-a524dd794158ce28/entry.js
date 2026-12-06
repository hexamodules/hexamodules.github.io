import * as THREE from 'three';
import {MATTRESS_COLORS} from '../mattress-state.js?v=20261010-five-colors';
// All private assets inherit the entry import version from app.js.
const assetVersion=new URL(import.meta.url).searchParams.get('v');
function assetURL(path){const url=new URL(path,import.meta.url);if(assetVersion)url.searchParams.set('v',assetVersion);return url;}
async function modelFile(path,kind){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
 try{const response=await fetch(assetURL(path),{signal:controller.signal});if(!response.ok)throw Error('Hexa Nook 4-Seater: model download failed ('+response.status+')');return await response[kind]();}
 finally{clearTimeout(timer);}
}
async function resolveCountertopVisuals(getCountertopVisuals,renderer){
 let visuals=await getCountertopVisuals?.();
 // Also tolerate an older caller/factory with only the apply() placeholder.
 if(!visuals?.material){
  const {createCountertopVisuals}=await import('../countertops.js?v=20261205a');
  visuals=await createCountertopVisuals({renderer});
 }
 if(!visuals?.material)throw Error('Hexa Nook 4-Seater: 天板の材質を初期化できませんでした。');
 return visuals;
}
export const displayName='Hexa Nook 4-Seater';
export const normalize=s=>({...s,vehicle:'dx',front:'none',bed:'none',cab:'none',finish:'black',ac:'none',bedMattress:false,frontMattress:false});
export function initial(s){const q=new URLSearchParams(location.search);return normalize({...s,...(!q.has('floor')?{floor:'teak'}:{}),...(!q.has('wall')?{wall:'white',panel:'auto'}:{}),...(!q.has('ceiling')?{ceiling:'white-ash'}:{})});}
export async function create({scene,renderer,visualMaterials,getCountertopVisuals,getState,getLanguage,invalidate,onPose}){
 const countertopVisuals=await resolveCountertopVisuals(getCountertopVisuals,renderer);
 const css=document.createElement('link');css.rel='stylesheet';css.href=assetURL('preview.css');document.head.append(css);
 const data=await modelFile('scene.json','json');if(data.units!=='mm'||data.version!==1)throw Error('Hexa Nook 4-Seater: incompatible model');
 const buffer=await modelFile(data.binary,'arrayBuffer');if(buffer.byteLength!==data.bytes)throw Error('Hexa Nook 4-Seater: incomplete model');
 const group=new THREE.Group();group.name='Hexa Nook 4-Seater';scene.add(group);
 const cushions=[];
 // Reuse the studio's fixed ALBERO material, including its texture settings.
 // It is outside the selectable plywood/cushion material collections.
 if(data.materials.some(m=>m.kind==='countertop')){
  // Image decoding must never block furniture creation. A late image is discarded.
  let expired=false,timer;
  try{
   const image=new THREE.TextureLoader().loadAsync(assetURL('../assets/countertop-albero-surface.jpg').href).then(texture=>{if(expired){texture.dispose();return null;}return texture;});
   const loaded=await Promise.race([image,new Promise((_,reject)=>{timer=setTimeout(()=>{expired=true;reject(Error('Countertop image timed out'));},8000);})]);
   if(loaded){countertopVisuals.material.map.image=loaded.image;countertopVisuals.material.map.needsUpdate=true;loaded.dispose();}
  }catch(error){countertopVisuals.material.map=null;countertopVisuals.material.color.set('#b89b72');countertopVisuals.material.needsUpdate=true;console.warn('Hexa Nook 4-Seater: countertop image unavailable; showing furniture with fallback material',error);}
  finally{clearTimeout(timer);}
 }
 // Bed slats: the studio's birch face grain; the cut sides get the ply-edge stripes from visualMaterials.mesh().
 let birchGrain=null;
 if(data.materials.some(m=>m.kind==='birch')){
  let timer;
  try{birchGrain=await Promise.race([new THREE.TextureLoader().loadAsync(assetURL('../assets/wood-grain.jpg').href),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Birch image timed out')),8000);})]);birchGrain.wrapS=birchGrain.wrapT=THREE.RepeatWrapping;birchGrain.colorSpace=THREE.SRGBColorSpace;birchGrain.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());}
  catch(error){birchGrain=null;console.warn('Hexa Nook 4-Seater: birch image unavailable; plain colour',error);}
  finally{clearTimeout(timer);}
 }
 const mats=data.materials.map(info=>{
  if(info.kind==='countertop')return countertopVisuals.material;
  if(info.kind==='birch'){
   const m=new THREE.MeshStandardMaterial({color:birchGrain?'#ffffff':new THREE.Color().setRGB(...info.color.map(c=>c/255),THREE.SRGBColorSpace),map:birchGrain,roughness:.68,side:THREE.DoubleSide});m.name='birch plywood';
   visualMaterials.material(m,{woodKind:true,edge:false,metal:false,isVehicle:false,switchable:false,key:'private'});return m;
  }
  const m=new THREE.MeshStandardMaterial({color:new THREE.Color().setRGB(...info.color.map(c=>c/255),THREE.SRGBColorSpace),roughness:.76,side:THREE.DoubleSide});
  m.name=info.kind;
  visualMaterials.material(m,{woodKind:info.kind==='edge',edge:info.kind==='edge',metal:info.kind==='metal',isVehicle:false,switchable:info.kind==='hexa',key:'private'});
  if(info.kind==='hexa')visualMaterials.finish(m,false,null);
  if(info.kind==='cushion'){m.roughness=.96;m.envMapIntensity=.08;m.transparent=true;m.opacity=.68;m.depthWrite=false;cushions.push(m);}
  return m;
 });
 const isStorageDoor=b=>b.name==='22_前仕切り_扉_左右32'||/^前仕切り_扉_(218-9220_[123]_[123]|C2-32-15_bezel)$/.test(b.name);
 const nodes=data.bodies.map(b=>{
  const node=new THREE.Group();node.name=b.name;node.userData.source=b;node.matrixAutoUpdate=false;
  for(const p of b.parts){
   const g=new THREE.BufferGeometry();
   for(const [key,size] of [['position',3],['normal',3],['uv',2]])g.setAttribute(key,new THREE.BufferAttribute(new Float32Array(buffer,p[key][0],p[key][1]),size));
   g.setIndex(new THREE.BufferAttribute(new Uint32Array(buffer,p.index[0],p.index[1]),1));g.computeBoundingSphere();
   const m=new THREE.Mesh(g,mats[p.material]);m.castShadow=true;m.receiveShadow=true;if(data.materials[p.material].kind!=='countertop')visualMaterials.mesh(m,b.bounds);node.add(m);
  }
  group.add(node);return node;
 });
 // Batch unchanged bodies by material to keep mobile draw calls low.
 const staticMeshes=new Map();let staticBodies=0;
 data.bodies.forEach((b,i)=>{
  if(isStorageDoor(b))return;
  if(!Object.values(b.poses).every(p=>p.show&&p.matrix.every((v,k)=>Math.abs(v-(k%5===0?1:0))<1e-6)))return;
  staticBodies++;const node=nodes[i];node.userData.batched=true;
  for(const mesh of [...node.children]){if(!staticMeshes.has(mesh.material))staticMeshes.set(mesh.material,[]);staticMeshes.get(mesh.material).push(mesh.geometry);node.remove(mesh);}
 });
 for(const [material,geometries] of staticMeshes){
  const merged=new THREE.BufferGeometry(),count=geometries.reduce((n,g)=>n+g.attributes.position.count,0);
  for(const [key,size] of [['position',3],['normal',3],['uv',2],['plySurface',3]]){
   const values=new Float32Array(count*size);let offset=0;
   for(const g of geometries){if(g.attributes[key])values.set(g.attributes[key].array,offset);offset+=g.attributes.position.count*size;}
   merged.setAttribute(key,new THREE.BufferAttribute(values,size));
  }
  const indices=new Uint32Array(geometries.reduce((n,g)=>n+g.index.count,0));let offset=0,vertices=0;
  for(const g of geometries){for(const value of g.index.array)indices[offset++]=value+vertices;vertices+=g.attributes.position.count;g.dispose();}
  merged.setIndex(new THREE.BufferAttribute(indices,1));merged.computeBoundingSphere();
  const mesh=new THREE.Mesh(merged,material);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);
 }
 group.userData={bodyCount:data.bodies.length,staticBodies};
 let selected=['1','2','3','4'].includes(new URLSearchParams(location.search).get('pose'))?new URLSearchParams(location.search).get('pose'):'2';
 let transition=null;let roof=new URLSearchParams(location.search).get('roof')==='high'?'H':'L';
 const panel=document.createElement('details');panel.id='m-special-controls';panel.open=true;panel.dataset.moduleI18n='';
 panel.innerHTML='<summary>Hexa Nook 4-Seater</summary><div class="m-special-body"><p class="m-special-finish"></p><div class="m-special-poses" role="group"></div><div class="roof-controls" role="group" aria-label="ルーフ"><button type="button" data-roof="L">ロールーフ</button><button type="button" data-roof="H">ハイルーフ</button></div><fieldset class="mattress-colors"><legend></legend><div class="mattress-color-list"></div></fieldset><p class="m-special-status" role="status" aria-live="polite"></p></div>';
 document.querySelector('.stage').append(panel);
 const names={ja:['収納','ラウンジ','ベッド','乗車'],en:['Storage','Lounge','Bed','Travel']};
 const poseButtons=[];
 for(const i of [4,2,3,1]){const b=document.createElement('button');b.type='button';b.dataset.privatePose=String(i);b.onclick=()=>select(String(i));panel.querySelector('.m-special-poses').append(b);poseButtons.push(b);}
 // Uses the same color IDs, swatch assets and delegated change handler as studio mattresses.
 panel.querySelector('.mattress-color-list').innerHTML=MATTRESS_COLORS.map(c=>`<label class="mattress-color"><input type="radio" name="m-special-color" data-mattress-color="bed" value="${c.id}"><img src="${c.image}" width="56" height="56" alt=""><span data-color-label="${c.id}"></span></label>`).join('');
 // High-roof preview (narrow high roof, from photos): the roof rises from the window line
 // (y 1310) with a large radius to a ceiling 270 mm higher. Vertical mapping f(): below the
 // window line unchanged; the shoulder band is stretched; above the old roof top, +270.
 // The open tailgate and its parts move rigidly with the roof edge. Wall boards keep their
 // 100 mm pitch: copies continue the top board's lean up to the ceiling edge.
 const RAISE=270,Y0=1310,ROOF_TOP=1383,CEIL_TOP=1358;
 const fy=(y,top,r=RAISE)=>y<=Y0?y:y<=top?Y0+(y-Y0)*(top+r-Y0)/(top-Y0):y+r;
 // Over the cab the high roof does not jump up: it rises gently from the windshield header
 // and reaches full height around the B-pillar (narrow high-roof photos, SHO 12/5).
 const Z_FULL=2700,Z_FRONT=3720;
 const frontRaise=z=>{if(z<=Z_FULL)return RAISE;if(z>=Z_FRONT)return 0;const t=(z-Z_FULL)/(Z_FRONT-Z_FULL);return RAISE*(1-t*t*(3-2*t));};
 const wp=new THREE.Vector3(),inv=new THREE.Matrix4(),box=new THREE.Box3();
 function remap(o,top,rearZ){
  const pos=o.geometry?.attributes?.position;if(!pos)return;
  box.copy(o.geometry.boundingBox||(o.geometry.computeBoundingBox(),o.geometry.boundingBox)).applyMatrix4(o.matrixWorld);if(box.max.y<=Y0)return;
  o.geometry=o.geometry.clone();const a=o.geometry.attributes.position;inv.copy(o.matrixWorld).invert();
  for(let i=0;i<a.count;i++){wp.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld);let moved=false;if(wp.y>Y0){wp.y=top===ROOF_TOP?fy(wp.y,top,frontRaise(wp.z)):fy(wp.y,top);moved=true}if(rearZ!==undefined&&wp.z<rearZ){wp.z=rearZ;moved=true}if(moved){wp.applyMatrix4(inv);a.setXYZ(i,wp.x,wp.y,wp.z)}}
  a.needsUpdate=true;o.geometry.computeVertexNormals?.call;o.geometry.computeBoundingBox();o.geometry.computeBoundingSphere();
 }
 function lift(obj,dy){const parent=obj.parent;parent.updateMatrixWorld(true);const d=new THREE.Vector3(0,dy,0),q=new THREE.Quaternion();parent.getWorldQuaternion(q);d.applyQuaternion(q.invert());const sc=new THREE.Vector3();parent.getWorldScale(sc);d.divide(sc);obj.position.add(d);obj.updateMatrixWorld(true);obj.userData.hrPos=obj.position.clone();}
 // Ceiling boards continue straight down the roof's slope to the top of the side wall
 // (no stepped wall boards): copies of the outermost board, same face, same pitch.
 const WALL_TOP=1317,CENTER_X=-25,WALL_INNER_X=-703;
 function slopeBoards(top){
  top.updateMatrixWorld(true);
  const kids=top.children.map(k=>({k,b:new THREE.Box3().setFromObject(k)})).filter(x=>!x.b.isEmpty()).sort((p,q)=>p.b.min.x-q.b.min.x);
  if(kids.length<3)return;
  const inv=new THREE.Matrix4().copy(top.matrixWorld).invert();
  for(const side of [-1,1]){
   const edge=side<0?kids[0]:kids[kids.length-1],w=edge.b.max.x-edge.b.min.x,c=edge.b.getCenter(new THREE.Vector3());
   const p0=new THREE.Vector2(side<0?edge.b.min.x:edge.b.max.x,edge.b.min.y);
   const p1=new THREE.Vector2(side<0?WALL_INNER_X:2*CENTER_X-WALL_INNER_X,WALL_TOP);
   const len=p0.distanceTo(p1),count=Math.max(1,Math.round(len/w)),step=len/count;
   const dir=p1.clone().sub(p0).normalize(),angle=side<0?Math.atan2(-dir.y,-dir.x):Math.atan2(dir.y,dir.x);
   for(let i=0;i<count;i++){
    const t=(i+.5)*step,at=p0.clone().addScaledVector(dir,t);
    const m=new THREE.Matrix4().makeTranslation(at.x,at.y,0)
     .multiply(new THREE.Matrix4().makeRotationZ(angle))
     .multiply(new THREE.Matrix4().makeScale(step/w,1,1))
     .multiply(new THREE.Matrix4().makeTranslation(-c.x,-(edge.b.max.y+edge.b.min.y)/2,0))
     .multiply(edge.k.matrixWorld);
    const copy=edge.k.clone(true);copy.matrixAutoUpdate=false;copy.matrix.copy(inv).multiply(m);top.add(copy);copy.updateMatrixWorld(true);
   }
  }
 }
 let ceilingSpan=null,ceilingSection=null;
 const INSET=32;
 // Half section of the raised body (r = distance from centre line, y), inset to the inside surface.
 function roofSection(veh,wallTop,wallR){
  const q=new THREE.Vector3(),byY=new Map(),byR=new Map();veh.updateMatrixWorld(true);
  veh.traverse(o=>{if(!o.isMesh)return;const a=o.geometry.attributes.position;for(let i=0;i<a.count;i++){q.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld);if(q.z<450||q.z>2350||q.y<wallTop-30)continue;const r=Math.abs(q.x-CENTER_X),ky=Math.round(q.y/10),kr=Math.round(r/10);byY.set(ky,Math.max(byY.get(ky)||0,r));byR.set(kr,Math.max(byR.get(kr)||0,q.y));}});
  const pts=[];const topY=Math.max(...byR.values());
  for(let kr=0;kr*10<=Math.max(...byY.values());kr++){const y=byR.get(kr);if(y!==undefined&&y>topY-120)pts.push(new THREE.Vector2(kr*10,y));}
  const last=pts[pts.length-1];
  for(let ky=Math.round(last.y/10)-1;ky*10>=wallTop;ky--){const r=byY.get(ky);if(r!==undefined&&r>last.x-5)pts.push(new THREE.Vector2(r,ky*10));}
  // smooth, then offset inward along the normal
  const sm=pts.map((p,i)=>{const a=pts[Math.max(0,i-3)],b=pts[Math.min(pts.length-1,i+3)];return new THREE.Vector2((a.x+p.x+b.x)/3,(a.y+p.y+b.y)/3)});
  const inner=sm.map((p,i)=>{const a=sm[Math.max(0,i-1)],b=sm[Math.min(sm.length-1,i+1)],t=b.clone().sub(a).normalize(),nrm=new THREE.Vector2(t.y,-t.x);return p.clone().addScaledVector(nrm,-INSET)});
  inner[0].x=0;const end=new THREE.Vector2(wallR,wallTop);
  // the body bulges outside the wall line: past the wall line the ceiling drops straight down to the wall top
  for(const p of inner)if(p.x>wallR)p.x=wallR;
  // keep the curve monotonic outward/downward and end exactly on the wall top
  const out=[inner[0]];for(const p of inner.slice(1)){const l=out[out.length-1];if(p.y<=l.y+1&&p.x>=l.x-1&&p.y>wallTop&&p.distanceTo(l)>2)out.push(p)}out.push(end);
  // Flat ceiling, then one clean radius down to the wall line, then straight down to the wall top (SHO 12/5).
  const RR=200,y0=Math.min(...out.filter(p=>p.x<=wallR-RR).map(p=>p.y));
  const fin=[new THREE.Vector2(0,y0),new THREE.Vector2(wallR-RR,y0)];
  for(let i=1;i<=12;i++){const a=Math.PI/2*i/12;fin.push(new THREE.Vector2(wallR-RR+RR*Math.sin(a),y0-RR+RR*Math.cos(a)))}
  if(y0-RR>wallTop+1)fin.push(new THREE.Vector2(wallR,wallTop));
  const s=[0];for(let i=1;i<fin.length;i++)s.push(s[i-1]+fin[i].distanceTo(fin[i-1]));
  return {pts:fin,s,length:s[s.length-1]};
 }
 function sectionAt(sec,d){const {pts,s}=sec;let i=1;while(i<s.length-1&&s[i]<d)i++;const t=(d-s[i-1])/Math.max(1e-6,s[i]-s[i-1]);const p=pts[i-1].clone().lerp(pts[i],Math.min(1,Math.max(0,t)));const lo=sectionPoint(sec,d-15),hi=sectionPoint(sec,d+15);return {p,tan:hi.sub(lo).normalize()}}
 function sectionPoint(sec,d){const {pts,s}=sec;d=Math.min(sec.length,Math.max(0,d));let i=1;while(i<s.length-1&&s[i]<d)i++;const t=(d-s[i-1])/Math.max(1e-6,s[i]-s[i-1]);return pts[i-1].clone().lerp(pts[i],Math.min(1,Math.max(0,t)))}
 function sectionY(sec,r){const {pts}=sec;for(let i=1;i<pts.length;i++)if(pts[i].x>=r){const t=(r-pts[i-1].x)/Math.max(1e-6,pts[i].x-pts[i-1].x);return pts[i-1].y+(pts[i].y-pts[i-1].y)*t}return pts[pts.length-1].y}
 function layCeiling(top,sec,rearZ){
  const kids=top.children.map(k=>({k,b:new THREE.Box3().setFromObject(k)})).filter(x=>!x.b.isEmpty());
  const tmpl=kids.reduce((p,q)=>Math.abs(q.b.getCenter(new THREE.Vector3()).x-CENTER_X)<Math.abs(p.b.getCenter(new THREE.Vector3()).x-CENTER_X)?q:p);
  // template: centre board, flattened to a straight plank and trimmed at the rear
  tmpl.k.traverse(o=>{if(!o.isMesh)return;o.geometry=o.geometry.clone();const a=o.geometry.attributes.position;for(let i=0;i<a.count;i++){wp.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld);if(wp.z<rearZ)wp.z=rearZ;wp.applyMatrix4(inv.copy(o.matrixWorld).invert());a.setXYZ(i,wp.x,wp.y,wp.z)}a.needsUpdate=true;o.geometry.computeBoundingBox();o.geometry.computeBoundingSphere();});
  top.updateMatrixWorld(true);const tb=new THREE.Box3().setFromObject(tmpl.k),w=tb.max.x-tb.min.x,c=tb.getCenter(new THREE.Vector3()),thick=tb.max.y-tb.min.y;
  const n=Math.max(1,Math.round(sec.length/w-.5)),step=sec.length/(n+.5);
  const parentInv=new THREE.Matrix4().copy(top.matrixWorld).invert(),base=tmpl.k.matrixWorld.clone();
  for(const {k} of kids){k.visible=false;k.userData.hrHide=true;}
  for(const side of [-1,1])for(let i=0;i<=n;i++){
   if(side>0&&i===0)continue;
   const {p,tan}=sectionAt(sec,i*step);
   // door (kitchen) side: only the flat part; the part curving down is left out so the furniture stays visible (SHO 12/5)
   if(side>0&&Math.abs(tan.y)>.35*Math.abs(tan.x))break;
   const ang=side<0?Math.atan2(-tan.y,tan.x):Math.atan2(tan.y,tan.x);
   const x=CENTER_X+side*p.x,y=p.y-thick/2;
   const m=new THREE.Matrix4().makeTranslation(x,y,0).multiply(new THREE.Matrix4().makeRotationZ(ang)).multiply(new THREE.Matrix4().makeScale(step/w,1,1)).multiply(new THREE.Matrix4().makeTranslation(-c.x,-(tb.min.y+tb.max.y)/2,0)).multiply(base);
   const copy=tmpl.k.clone(true);copy.traverse(o=>{delete o.userData.hrHide;delete o.userData.hrPos});copy.userData.hrCopy=true;copy.visible=true;copy.matrixAutoUpdate=false;copy.matrix.copy(parentInv).multiply(m);top.add(copy);copy.updateMatrixWorld(true);
  }
 }
 // The studio rebuilds its groups on every change (resetNodes: children visible again, positions
 // back to zero). Re-apply what the high roof changed, so nothing shows twice at the old height.
 function reapplyRoof(){
  for(const top of scene.children){if(!top.userData.highRoof)continue;top.traverse(o=>{
   if(o.userData.hrHide&&o.visible)o.visible=false;
   if(o.userData.hrPos&&!o.position.equals(o.userData.hrPos)){o.position.copy(o.userData.hrPos);o.updateMatrixWorld(true);}
  });}
 }
 const originals=new Map();
 function remember(top){if(originals.has(top))return;const rows=[];top.traverse(o=>rows.push({o,geometry:o.geometry,position:o.position.clone(),visible:o.visible,matrix:o.matrix.clone(),auto:o.matrixAutoUpdate}));originals.set(top,rows);}
 function restoreRoof(){
  for(const [top,rows] of originals){
   const copies=[];top.traverse(o=>{if(o.userData.hrCopy)copies.push(o)});for(const o of copies)o.removeFromParent();
   for(const x of rows){const o=x.o;if(o.geometry!==x.geometry&&o.geometry){o.geometry.dispose();o.geometry=x.geometry;}o.position.copy(x.position);o.matrix.copy(x.matrix);o.matrixAutoUpdate=x.auto;if(o.userData.hrHide)o.visible=x.visible;delete o.userData.hrHide;delete o.userData.hrPos;delete o.userData.highRoof;}
   top.updateMatrixWorld(true);
  }originals.clear();ceilingSpan=null;ceilingSection=null;
 }
 function raiseRoof(){
  reapplyRoof();
  // order matters: vehicle, then ceiling (needs the raised body), then lights (need the ceiling)
  const rank=t=>t.name==='vehicle'?0:/^interior-ceiling/.test(t.name||'')?1:/^ceiling-lights/.test(t.name||'')?2:3;
  for(const top of [...scene.children].sort((a,b)=>rank(a)-rank(b))){
   const n=top.name||'';if(top===group||top.userData.highRoof)continue;remember(top);
   if(n==='vehicle'){top.userData.highRoof=true;top.updateMatrixWorld(true);top.traverse(o=>{if(o.isMesh||o.isLine)remap(o,ROOF_TOP)});}
   else if(/^(vehicle-tailgate|tailgate-lights)/.test(n)){top.userData.highRoof=true;lift(top,RAISE);}
   else if(n==='interior-color-panels'){top.userData.highRoof=true;top.updateMatrixWorld(true);for(const k of top.children){box.setFromObject(k);if(box.min.y>Y0)lift(k,RAISE);}}
   else if(/^interior-ceiling/.test(n)){
    // Ceiling follows the body's inner line (SHO 12/5): boards laid along the roof section,
    // the outermost ones curving down with the body's radius to the top of the side wall.
    // Rear end = rear end of the wall's top board.
    const wall=scene.children.find(c=>/^interior-wall/.test(c.name||'')),veh=scene.children.find(c=>c.name==='vehicle');
    if(!wall||!veh||!veh.userData.highRoof)continue;
    wall.updateMatrixWorld(true);const tops=wall.children.map(k=>new THREE.Box3().setFromObject(k)).filter(b=>!b.isEmpty()).sort((p,q)=>q.max.y-p.max.y);
    const rearZ=tops[0].min.z,wallTop=tops[0].max.y,wallX=tops[0].max.x;
    top.userData.highRoof=true;top.updateMatrixWorld(true);
    const originalSection=roofSection(veh,wallTop,Math.abs(wallX-CENTER_X));const lean=.249;const section=wallJoinSection(originalSection,wallX,wallTop,lean);
    layCeiling(top,section,rearZ);ceilingSpan=new THREE.Box3().setFromObject(top);ceilingSection=section;}
   else if(/^ceiling-lights/.test(n)){
    // Lights: onto the raised ceiling, and re-centred front-to-back on the trimmed ceiling.
    if(!ceilingSpan)continue;top.userData.highRoof=true;top.updateMatrixWorld(true);
    const all=new THREE.Box3().setFromObject(top),dz=(ceilingSpan.min.z+ceilingSpan.max.z)/2-(all.min.z+all.max.z)/2;
    for(const k of top.children){box.setFromObject(k);if(box.isEmpty())continue;const kc=box.getCenter(new THREE.Vector3());lift(k,sectionY(ceilingSection,Math.abs(kc.x-CENTER_X))-8-box.min.y);const d=new THREE.Vector3(0,0,dz),q=new THREE.Quaternion();top.getWorldQuaternion(q);d.applyQuaternion(q.invert());k.position.add(d);k.updateMatrixWorld(true);k.userData.hrPos=k.position.clone();}}
   else if(/^interior-wall/.test(n)){if(!ceilingSection)continue;top.userData.highRoof=true;extendWall(top);}
  }
 }
 function wallJoinSection(sec,wallX,wallY,lean){
  let lo=0,hi=270;for(let i=0;i<40;i++){const dy=(lo+hi)/2,r=Math.abs(wallX+lean*dy-CENTER_X);if(wallY+dy<sectionY(sec,r))lo=dy;else hi=dy;}
  const dy=(lo+hi)/2,r=Math.abs(wallX+lean*dy-CENTER_X),p=new THREE.Vector2(r,wallY+dy);const pts=sec.pts.filter(q=>q.x<r);pts.push(p);const distances=[0];for(let i=1;i<pts.length;i++)distances.push(distances[i-1]+pts[i].distanceTo(pts[i-1]));return {pts,s:distances,length:distances.at(-1),join:{y:p.y,x:wallX+lean*dy,lean,originalY:wallY}};
 }
 function extendWall(top){
  if(!ceilingSection?.join)return;top.updateMatrixWorld(true);const rows=top.children.filter(k=>!k.userData.hrCopy).map(k=>({k,b:new THREE.Box3().setFromObject(k)})).filter(x=>!x.b.isEmpty()).sort((a,b)=>b.b.max.y-a.b.max.y);if(!rows.length)return;
  const edge=rows[0],join=ceilingSection.join,origin=edge.b.max.y;const step=edge.b.max.y-edge.b.min.y;
  for(let i=1;origin+(i-1)*step<join.y-.01;i++){
   const copy=edge.k.clone(true);copy.name='ハイルーフ_追加壁板_'+i;copy.traverse(o=>{delete o.userData.hrHide;delete o.userData.hrPos;});copy.userData.hrCopy=true;copy.userData.hrWallCopy=true;copy.visible=true;top.add(copy);copy.updateMatrixWorld(true);
   copy.traverse(o=>{if(!o.isMesh)return;o.geometry=o.geometry.clone();const a=o.geometry.attributes.position;const inv=new THREE.Matrix4().copy(o.matrixWorld).invert();for(let k=0;k<a.count;k++){wp.fromBufferAttribute(a,k).applyMatrix4(o.matrixWorld);wp.y+=step*i;wp.x+=join.lean*step*i;if(wp.y>join.y){wp.x-=join.lean*(wp.y-join.y);wp.y=join.y;}wp.applyMatrix4(inv);a.setXYZ(k,wp.x,wp.y,wp.z);}a.needsUpdate=true;o.geometry.computeVertexNormals();o.geometry.computeBoundingBox();o.geometry.computeBoundingSphere();});
  }
 }

 function update(s=getState()){
  if(roof==='H')raiseRoof();else restoreRoof();
  applyPose(selected);
  for(const b of panel.querySelectorAll('[data-roof]'))b.setAttribute('aria-pressed',String(b.dataset.roof===roof));
  const url=new URL(location.href);url.searchParams.set('roof',roof==='H'?'high':'low');history.replaceState(null,'',url);
  const en=getLanguage()==='en';if(document.title!=='Hexa Nook 4-Seater — Layout Studio')document.title='Hexa Nook 4-Seater — Layout Studio';
  panel.querySelector('.m-special-finish').textContent=en?'Hexa plywood · '+(roof==='H'?'High roof':'Low roof'):'Hexa合板 · '+(roof==='H'?'ハイルーフ':'ロールーフ');
  panel.querySelector('legend').textContent=en?'Cushion colour':'クッションの色';
  panel.querySelector('.m-special-poses').setAttribute('aria-label',en?'Layout':'状態');
  poseButtons.forEach((b,i)=>{b.textContent=names[en?'en':'ja'][Number(b.dataset.privatePose)-1];b.disabled=!!transition;b.setAttribute('aria-pressed',String(b.dataset.privatePose===selected));});
  for(const c of MATTRESS_COLORS){panel.querySelector(`[data-color-label="${c.id}"]`).textContent=en?c.en:c.ja;panel.querySelector(`input[value="${c.id}"]`).checked=s.bedMattressColor===c.id;}
  const color=MATTRESS_COLORS.find(c=>c.id===s.bedMattressColor)||MATTRESS_COLORS[1];for(const m of cushions)m.color.set(color.hex);
  const title=document.querySelector('#layout-name');if(title)title.textContent='Hexa Nook 4-Seater';
  const rows=document.querySelectorAll('.pin-summary li');
  if(rows.length>=8){rows[0].querySelector('strong').textContent=en?'Furniture':'家具';rows[0].querySelector('span').textContent='Hexa Nook 4-Seater';rows[7].querySelector('span').textContent=en?color.en:color.ja;}
  const choice=document.querySelector('[data-choice="bed"]');if(choice)choice.textContent='Hexa Nook 4-Seater';
  panel.querySelector('.m-special-status').textContent=transition?(en?'Moving…':'動作中…'):names[en?'en':'ja'][Number(selected)-1];
  invalidate();
 }
 function applyPose(s){data.bodies.forEach((b,i)=>{nodes[i].visible=b.poses[s+roof].show&&!(s==='1'&&isStorageDoor(b))&&!(roof==='H'&&b.name==='吊り戸棚_前_キッチン上支え側板');nodes[i].matrix.fromArray(b.poses[s+roof].matrix);nodes[i].matrixWorldNeedsUpdate=true;});invalidate();}
 function select(next){if(next===selected)return;selected=next;applyPose(next);onPose();update();}
 function tick(){}
 for(const b of panel.querySelectorAll('[data-roof]'))b.onclick=()=>{roof=b.dataset.roof;update();};
 // Keep the shared interior controls; remove public-order actions for this preview.
 document.addEventListener('click',event=>{
  if(event.target.closest('#review-enquiry,#review-enquiry-top,#replay-opening,#start-studio,#share-layout,#reset-view')){event.preventDefault();event.stopImmediatePropagation();}
 },true);
 // The translation renderer rewrites html.lang after DOM edits; observing it
 // would feed this update back into the translation observer indefinitely.
 window.addEventListener('studio-locale-change',()=>update());
 window.__nook4={setPose:select,setRoof:v=>{roof=v;update()},scene,group,nodes,getState,measure(){
 scene.updateMatrixWorld(true);const box=o=>{const b=new THREE.Box3().setFromObject(o);return b.isEmpty()?null:[b.min.toArray(),b.max.toArray()]};const ceiling=scene.children.filter(o=>/^interior-ceiling/.test(o.name)&&o.visible);let copies=0,oldVisible=0;for(const t of ceiling){for(const k of t.children){if(k.userData.hrCopy&&k.visible)copies++;if(k.userData.hrHide&&k.visible)oldVisible++;}}
 const upper=nodes.filter(n=>n.visible&&n.userData.source.roofAction!=='none').map(n=>({name:n.name,action:n.userData.source.roofAction,bounds:box(n)}));return {pose:selected,roof,ceilingCopies:copies,duplicateOldCeiling:oldVisible,wallCopies:scene.children.filter(o=>/^interior-wall/.test(o.name)&&o.visible).flatMap(t=>t.children.filter(k=>k.userData.hrWallCopy&&k.visible).map(box)),ceiling:ceiling.map(box),lights:scene.children.filter(o=>/^ceiling-lights/.test(o.name)&&o.visible).flatMap(t=>t.children.map(box).filter(Boolean)),upper};}};
 applyPose(selected);update();
 return {get pose(){return selected},tick,update};
}
