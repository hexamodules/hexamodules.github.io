// Closed meshes are the default. Matrices restore the measured Fusion use pose.
export const FRONT_MOTION_KEYS=['frontLidOpen','frontTableOpen'];
export const isFrontModuleAsset=key=>/^front-module(?:-rear-(?:20|114|130|140))?$/.test(key);
export function readFrontMotion(q){return {frontLidOpen:q.get('front_lid')==='1',frontTableOpen:q.get('front_table')==='1'}}
export function writeFrontMotion(q,s){
 q.delete('front_lid');q.delete('front_table');
 if(s.front==='front-module'){if(s.frontLidOpen)q.set('front_lid','1');if(s.frontTableOpen)q.set('front_table','1')}
}
export function applyFrontBodyMotion(THREE,node,state){
 const steps=node.userData.pose_steps||[];
 if(!steps.length)return;
 const lid=steps.some(step=>step.label==='storage-close');
 const open=lid?state.frontLidOpen:state.frontTableOpen;
 node.position.set(0,0,0);node.quaternion.identity();node.scale.set(1,1,1);
 if(open){
  const rows=node.userData.closed_to_open_matrix;
  if(!rows||rows.flat().length!==16)throw Error('Missing front-module pose: '+node.name);
  new THREE.Matrix4().set(...rows.flat()).decompose(node.position,node.quaternion,node.scale);
 }
}
