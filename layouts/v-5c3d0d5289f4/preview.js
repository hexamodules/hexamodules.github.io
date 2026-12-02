import * as THREE from 'three';
import {OrbitControls} from '../vendor/OrbitControls.js';
import {createVisualMaterials} from '../visual-materials.js';
const host=document.querySelector('#viewport'),status=document.querySelector('#status');
const sceneNames=['Team','Desk work','Storage'];
// The studio entrance/outro easing, with the same 1550 ms opening duration.
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*t*(t*(t*6-15)+10)};
const xyz=([x,y,z])=>new THREE.Vector3(x,z,-y);
async function start(){
 const response=await fetch('scene-studio.json',{cache:'no-cache'});
 if(!response.ok)throw Error('The preview model is being prepared.');
 const data=await response.json();if(data.version!==3||data.units!=='mm')throw Error('The preview model needs updating.');
 const binary=await fetch(data.binary);if(!binary.ok)throw Error('The preview download failed. Please reload.');
 const buffer=await binary.arrayBuffer();if(buffer.byteLength!==data.bytes)throw Error('The preview download is incomplete. Please reload.');
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;host.append(renderer.domElement);
 const scene=new THREE.Scene();scene.background=new THREE.Color('#f1f0e9');
 const camera=new THREE.PerspectiveCamera(39,1,10,30000),controls=new OrbitControls(camera,renderer.domElement);
 controls.enableDamping=true;controls.dampingFactor=.12;controls.minDistance=450;controls.maxDistance=18000;controls.maxPolarAngle=THREE.MathUtils.degToRad(110);
 const visual=createVisualMaterials(renderer,scene);visual.lighting(false);
 scene.add(new THREE.HemisphereLight(0xffffff,0x9a9687,.9));
 const sun=new THREE.DirectionalLight(0xfff7e6,2.1);sun.position.set(-3200,7000,3000);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-4300,right:4300,top:4300,bottom:-4300,near:100,far:14000});sun.shadow.bias=-.0003;sun.shadow.normalBias=1;scene.add(sun);
 const fill=new THREE.DirectionalLight(0xd7e2ec,.6);fill.position.set(3000,2500,-5000);scene.add(fill);
 const loader=new THREE.TextureLoader();
 const [wood,birch,floorTexture]=await Promise.all(['countertop-albero-surface.jpg','wood-grain.jpg','floor-finish-dark-canvas.jpg'].map(x=>loader.loadAsync('../assets/'+x)));
 for(const t of [wood,birch,floorTexture]){t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.MirroredRepeatWrapping;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy())}
 const groups={interior:new THREE.Group(),people:new THREE.Group(),vehicle:new THREE.Group()};Object.values(groups).forEach(g=>scene.add(g));
 const nodes=data.bodies.map(b=>{const node=new THREE.Group();node.userData=b;groups[b.group].add(node);return node});
 let neutralHexa=null;
 for(const part of data.parts){
  const b=data.bodies[part.body],geometry=new THREE.BufferGeometry();
  for(const [key,offset,n] of [['position',0,3],['normal',12,3],['uv',24,2]])geometry.setAttribute(key,new THREE.BufferAttribute(new Float32Array(buffer,part.offset+part.vertices*offset,part.vertices*n),n));
  geometry.computeBoundingSphere();
  const kind=part.kind,mat=new THREE.MeshStandardMaterial({name:kind,color:new THREE.Color(...part.color),roughness:.75,side:THREE.DoubleSide});
  visual.material(mat,{woodKind:['edge','wood'].includes(kind),edge:kind==='edge',metal:kind==='metal',isVehicle:b.group==='vehicle',switchable:kind==='hexa',key:'preview'});
  if(kind==='hexa'){
   visual.finish(mat,false,birch);
   // Keep the studio's exact pitch, relief and ply edges; neutralise its brown pigment locally.
   if(!neutralHexa){const c=document.createElement('canvas');c.width=mat.map.image.width;c.height=mat.map.image.height;const ctx=c.getContext('2d');ctx.drawImage(mat.map.image,0,0);const pixels=ctx.getImageData(0,0,c.width,c.height);for(let i=0;i<pixels.data.length;i+=4){const g=Math.round((pixels.data[i]*.2126+pixels.data[i+1]*.7152+pixels.data[i+2]*.0722)*.72);pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=g}ctx.putImageData(pixels,0,0);neutralHexa=mat.map.clone();neutralHexa.image=c;neutralHexa.needsUpdate=true}mat.map=neutralHexa;
  }
  if(kind==='floor'){mat.map=floorTexture;mat.color.set('#ffffff');mat.roughness=.94;mat.metalness=0;mat.toneMapped=false;mat.emissive.set('#ffffff');mat.emissiveMap=floorTexture;mat.emissiveIntensity=.12;const p=geometry.attributes.position,u=geometry.attributes.uv;for(let i=0;i<p.count;i++)u.setXY(i,-p.getZ(i)/150,p.getX(i)/150)}
  if(kind==='wood'){mat.map=wood;mat.color.set('#ffffff');mat.roughness=.86}
  if(kind==='metal')mat.color.set('#c6cbd0');
  if(kind==='cushion'){mat.color.set('#302b29');mat.roughness=.96;mat.envMapIntensity=.08}
  if(kind==='screen'){mat.polygonOffset=true;mat.polygonOffsetFactor=-2;mat.polygonOffsetUnits=-2;mat.roughness=.8;mat.color.set('#172b46');mat.envMapIntensity=.05}
  if(b.group==='people'){mat.roughness=.9;mat.envMapIntensity=.08;if(part.clothing){const hsl={};mat.color.getHSL(hsl);mat.color.setHSL(hsl.h,hsl.s*.65,hsl.l*.62)}}
  if(b.group==='vehicle'){
   // Studio shell translucency. Passenger cutaway only: far/right wall stays upright.
   mat.transparent=true;mat.opacity=.46;mat.depthWrite=false;
   mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 previewWorld;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\npreviewWorld=(modelMatrix*vec4(position,1.0)).xyz;');
    shader.fragmentShader='varying vec3 previewWorld;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif(previewWorld.x > -1000.0 && (previewWorld.z > -900.0 && previewWorld.y > 650.0)) discard;');
   };mat.customProgramCacheKey=()=> 'private-passenger-cutaway-v3';
  }
  const mesh=new THREE.Mesh(geometry,mat);mesh.castShadow=b.group!=='vehicle';mesh.receiveShadow=b.group!=='vehicle';
  visual.mesh(mesh,b.bounds);nodes[part.body].add(mesh);
 }
 const interiorBox=new THREE.Box3().setFromObject(groups.interior),vehicleBox=new THREE.Box3().setFromObject(groups.vehicle);
 const whole=vehicleBox.clone().union(interiorBox),span=Math.max(whole.max.x-whole.min.x,4000);
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(20000,20000),new THREE.ShadowMaterial({color:0x4a4941,opacity:.18}));floor.rotation.x=-Math.PI/2;floor.position.y=whole.min.y-5;floor.receiveShadow=true;scene.add(floor);
 let dirty=true,selected='Team',people=true,body=true,weights={'Team':1,'Desk work':0,'Storage':0},transition=null,last=performance.now();
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 function pose(){
  for(const node of nodes){
   const b=node.userData,m=b.motion;
   node.visible=b.show.includes(selected);
   // Keep cushions off the lid until the return to closed has finished.
   if(b.show.includes('Team')&&b.show.includes('Desk work')&&!b.show.includes('Storage')&&weights.Storage>.001)node.visible=false;
   node.position.set(0,0,0);node.quaternion.identity();node.scale.set(1,1,1);
   if(m){const t=weights[m.scene];if(m.steps){
     const total=new THREE.Matrix4();
     for(const step of m.steps){
      const pivot=xyz(step.pivot), transform=new THREE.Matrix4();
      if(step.scale)transform.makeScale(...(t>0?[step.scale[0],step.scale[2],step.scale[1]]:[1,1,1]));
      else transform.makeRotationAxis(xyz(step.axis),THREE.MathUtils.degToRad(step.angle)*t);
      transform.premultiply(new THREE.Matrix4().makeTranslation(...pivot.toArray()));
      transform.multiply(new THREE.Matrix4().makeTranslation(...pivot.clone().negate().toArray()));
      total.premultiply(transform);
     }
     total.decompose(node.position,node.quaternion,node.scale);
    }else if(m.translation)node.position.copy(xyz(m.translation)).multiplyScalar(t);
    else{node.quaternion.setFromAxisAngle(xyz(m.axis),THREE.MathUtils.degToRad(m.angle)*t);const pivot=xyz(m.pivot);node.position.copy(pivot).sub(pivot.clone().applyQuaternion(node.quaternion))}}
  }
  groups.people.visible=people&&selected!=='Storage';groups.vehicle.visible=body;dirty=true;
 }
 function setScene(name){
  selected=name;transition={from:{...weights},elapsed:0};
  document.querySelectorAll('[data-scene]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.scene===name)));
  document.querySelector('#people').disabled=name==='Storage';
  if(reduced.matches){weights=Object.fromEntries(sceneNames.map(n=>[n,n===name?1:0]));transition=null}pose();
 }
 function overview(){
  const target=whole.getCenter(new THREE.Vector3());target.y=650;
  const offset=new THREE.Vector3(-span*.55,span*.48,span*.98);
  offset.multiplyScalar(Math.max(1,1.18/camera.aspect));
  camera.up.set(0,1,0);controls.target.copy(target);camera.position.copy(target).add(offset);controls.update();dirty=true;
 }
 function resize(){const {width,height}=host.getBoundingClientRect();if(!width||!height)return;renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();overview()}
 new ResizeObserver(resize).observe(host);resize();
 controls.addEventListener('change',()=>dirty=true);
 renderer.setAnimationLoop(now=>{const dt=Math.min(64,now-last);last=now;if(document.hidden)return;
  if(transition){transition.elapsed+=dt;const t=reduced.matches?1:Math.min(1,transition.elapsed/1550),e=smooth(t);for(const n of sceneNames)weights[n]=THREE.MathUtils.lerp(transition.from[n],n===selected?1:0,e);if(t===1)transition=null;pose()}
  controls.update();if(dirty){renderer.render(scene,camera);dirty=false}
 });
 document.querySelector('#people').onclick=e=>{people=!people;e.currentTarget.setAttribute('aria-pressed',String(people));pose()};
 document.querySelector('#vehicle').onclick=e=>{body=!body;e.currentTarget.setAttribute('aria-pressed',String(body));pose()};
 document.querySelectorAll('[data-scene]').forEach(b=>b.onclick=()=>setScene(b.dataset.scene));
 document.querySelectorAll('button').forEach(b=>b.disabled=false);status.hidden=true;pose();overview();
 renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();status.hidden=false;status.textContent='The 3D view was interrupted. Reload to continue.'});
 // Read-only capture/status bridge for the next local verification pass.
 window.__privatePreview={get state(){return {scene:selected,weights:{...weights},moving:!!transition,people,body,drawCalls:renderer.info.render.calls}},capture(){renderer.render(scene,camera);return renderer.domElement.toDataURL('image/png')}};
}
start().catch(error=>{status.hidden=false;status.textContent=error.message.startsWith('The preview')?error.message:'This 3D view is unavailable. Please reload in a browser with 3D support.';console.error(error)});
