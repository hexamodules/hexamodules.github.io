import * as THREE from 'three';
import {MATTRESS_COLORS} from '../mattress-state.js?v=20261010-five-colors';
// All private assets inherit the entry import version from app.js.
const assetVersion=new URL(import.meta.url).searchParams.get('v');
function assetURL(path){const url=new URL(path,import.meta.url);if(assetVersion)url.searchParams.set('v',assetVersion);return url;}
async function modelFile(path,kind){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
 try{const response=await fetch(assetURL(path),{signal:controller.signal});if(!response.ok)throw Error('Hexa Nook: model download failed ('+response.status+')');return await response[kind]();}
 finally{clearTimeout(timer);}
}
async function resolveCountertopVisuals(getCountertopVisuals,renderer){
 let visuals=await getCountertopVisuals?.();
 // Also tolerate an older caller/factory with only the apply() placeholder.
 if(!visuals?.material){
  const {createCountertopVisuals}=await import('../countertops.js?v=20261204f');
  visuals=await createCountertopVisuals({renderer});
 }
 if(!visuals?.material)throw Error('Hexa Nook: 天板の材質を初期化できませんでした。');
 return visuals;
}
export const displayName='Hexa Nook';
export const normalize=s=>({...s,vehicle:'dx',front:'none',bed:'none',cab:'none',finish:'black',ac:'none',bedMattress:false,frontMattress:false});
export function initial(s){const q=new URLSearchParams(location.search);return normalize({...s,...(!q.has('floor')?{floor:'teak'}:{}),...(!q.has('wall')?{wall:'white',panel:'auto'}:{}),...(!q.has('ceiling')?{ceiling:'white-ash'}:{})});}
export async function create({scene,renderer,visualMaterials,getCountertopVisuals,getState,getLanguage,invalidate,onPose}){
 const countertopVisuals=await resolveCountertopVisuals(getCountertopVisuals,renderer);
 const css=document.createElement('link');css.rel='stylesheet';css.href=assetURL('preview.css');document.head.append(css);
 const data=await modelFile('scene.json','json');if(data.units!=='mm'||data.version!==1)throw Error('Hexa Nook: incompatible model');
 const buffer=await modelFile(data.binary,'arrayBuffer');if(buffer.byteLength!==data.bytes)throw Error('Hexa Nook: incomplete model');
 const group=new THREE.Group();group.name='Hexa Nook';scene.add(group);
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
  }catch(error){countertopVisuals.material.map=null;countertopVisuals.material.color.set('#b89b72');countertopVisuals.material.needsUpdate=true;console.warn('Hexa Nook: countertop image unavailable; showing furniture with fallback material',error);}
  finally{clearTimeout(timer);}
 }
 // Bed slats: the studio's birch face grain; the cut sides get the ply-edge stripes from visualMaterials.mesh().
 let birchGrain=null;
 if(data.materials.some(m=>m.kind==='birch')){
  let timer;
  try{birchGrain=await Promise.race([new THREE.TextureLoader().loadAsync(assetURL('../assets/wood-grain.jpg').href),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Birch image timed out')),8000);})]);birchGrain.wrapS=birchGrain.wrapT=THREE.RepeatWrapping;birchGrain.colorSpace=THREE.SRGBColorSpace;birchGrain.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());}
  catch(error){birchGrain=null;console.warn('Hexa Nook: birch image unavailable; plain colour',error);}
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
 const nodes=data.bodies.map(b=>{
  const node=new THREE.Group();node.name=String(b.id);node.matrixAutoUpdate=false;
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
 let selected=['1','2','3'].includes(new URLSearchParams(location.search).get('pose'))?new URLSearchParams(location.search).get('pose'):'2';
 let transition=null;
 const panel=document.createElement('details');panel.id='m-special-controls';panel.open=true;panel.dataset.moduleI18n='';
 panel.innerHTML='<summary>Hexa Nook</summary><div class="m-special-body"><p class="m-special-finish"></p><div class="m-special-poses" role="group"></div><fieldset class="mattress-colors"><legend></legend><div class="mattress-color-list"></div></fieldset><p class="m-special-status" role="status" aria-live="polite"></p></div>';
 document.querySelector('.stage').append(panel);
 const names={ja:['収納','ラウンジ','ベッド'],en:['Storage','Lounge','Bed']};
 const poseButtons=[];
 for(let i=1;i<=3;i++){const b=document.createElement('button');b.type='button';b.dataset.privatePose=String(i);b.onclick=()=>select(String(i));panel.querySelector('.m-special-poses').append(b);poseButtons.push(b);}
 // Uses the same color IDs, swatch assets and delegated change handler as studio mattresses.
 panel.querySelector('.mattress-color-list').innerHTML=MATTRESS_COLORS.map(c=>`<label class="mattress-color"><input type="radio" name="m-special-color" data-mattress-color="bed" value="${c.id}"><img src="${c.image}" width="56" height="56" alt=""><span data-color-label="${c.id}"></span></label>`).join('');
 function update(s=getState()){
  const en=getLanguage()==='en';if(document.title!=='Hexa Nook — Layout Studio')document.title='Hexa Nook — Layout Studio';
  panel.querySelector('.m-special-finish').textContent=en?'Hexa plywood':'Hexa合板';
  panel.querySelector('legend').textContent=en?'Cushion colour':'クッションの色';
  panel.querySelector('.m-special-poses').setAttribute('aria-label',en?'Layout':'状態');
  poseButtons.forEach((b,i)=>{b.textContent=names[en?'en':'ja'][i];b.disabled=!!transition;b.setAttribute('aria-pressed',String(b.dataset.privatePose===selected));});
  for(const c of MATTRESS_COLORS){panel.querySelector(`[data-color-label="${c.id}"]`).textContent=en?c.en:c.ja;panel.querySelector(`input[value="${c.id}"]`).checked=s.bedMattressColor===c.id;}
  const color=MATTRESS_COLORS.find(c=>c.id===s.bedMattressColor)||MATTRESS_COLORS[1];for(const m of cushions)m.color.set(color.hex);
  const title=document.querySelector('#layout-name');if(title)title.textContent='Hexa Nook';
  const rows=document.querySelectorAll('.pin-summary li');
  if(rows.length>=8){rows[0].querySelector('strong').textContent=en?'Furniture':'家具';rows[0].querySelector('span').textContent='Hexa Nook';rows[7].querySelector('span').textContent=en?color.en:color.ja;}
  const choice=document.querySelector('[data-choice="bed"]');if(choice)choice.textContent='Hexa Nook';
  panel.querySelector('.m-special-status').textContent=transition?(en?'Moving…':'動作中…'):names[en?'en':'ja'][Number(selected)-1];
  invalidate();
 }
 function applyPose(s){data.bodies.forEach((b,i)=>{nodes[i].visible=b.poses[s].show;nodes[i].matrix.fromArray(b.poses[s].matrix);nodes[i].matrixWorldNeedsUpdate=true;});invalidate();}
 function select(next){
  if(next===selected||transition)return;
  const from=selected;selected=next;
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){applyPose(next);update();onPose();return;}
  transition={from,to:next,start:performance.now()};update();
 }
 const identity=new THREE.Quaternion(),q=new THREE.Quaternion(),p=new THREE.Vector3(),delta=new THREE.Matrix4(),start=new THREE.Matrix4(),translation=new THREE.Vector3();
 function tick(now){
  if(!transition)return;
  const {from,to,start:began}=transition,t=Math.min(1,(now-began)/700),w=t*t*t*(t*(t*6-15)+10);
  data.bodies.forEach((b,i)=>{
   const node=nodes[i];node.visible=b.poses[from].show&&b.poses[to].show;
   if(!node.visible)return;
   const motion=b.transitions[from+to];p.fromArray(motion.pivot);q.fromArray(motion.q);q.slerpQuaternions(identity,q,w);
   translation.copy(p).sub(p.clone().applyQuaternion(q)).addScaledVector(new THREE.Vector3(...motion.drift),w);
   delta.compose(translation,q,new THREE.Vector3(1,1,1));start.fromArray(b.poses[from].matrix);node.matrix.multiplyMatrices(delta,start);node.matrixWorldNeedsUpdate=true;
  });
  invalidate();
  if(t===1){transition=null;applyPose(to);update();onPose();}
 }
 // Keep the shared interior controls; remove public-order actions for this preview.
 document.addEventListener('click',event=>{
  if(event.target.closest('#review-enquiry,#review-enquiry-top,#replay-opening,#start-studio,#share-layout,#reset-view')){event.preventDefault();event.stopImmediatePropagation();}
 },true);
 // The translation renderer rewrites html.lang after DOM edits; observing it
 // would feed this update back into the translation observer indefinitely.
 window.addEventListener('studio-locale-change',()=>update());
 applyPose(selected);update();
 return {get pose(){return selected},tick,update};
}
