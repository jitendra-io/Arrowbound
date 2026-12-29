import {registerHooks} from 'node:module';
import {writeFileSync} from 'node:fs';
import * as T from 'three';
import assert from 'node:assert/strict';
registerHooks({
 resolve(id,ctx,next){
  return next(id==='./three.module.js'?'three':id==='./reflector.js'?'three/addons/objects/Reflector.js':id,ctx);
 },
 load(url,ctx,next){
  const mod=next(url,ctx);
  if(url.endsWith('/scene.js')) mod.source+='\nexport {makeOpponent, poseArms, sidestep};';
  return mod;
 }
});
const {makeOpponent,poseArms,sidestep}=await import('./public/scene.js');
const world=new T.Scene();
const models=[makeOpponent(world),makeOpponent(world)];
const parts=new Map();
for(const [i,a] of models.entries()){
 for(const id of [1-i,i]){
  a.setCharacter(id);
  assert.equal(a.head.children.filter(o=>o.visible).length,1);
  poseArms(a,1,new T.Vector3(-.4,3,1),new T.Vector3(.3,3.5,.4));
  poseArms(a,1,null,null,1);
 }
 for(let frame=0;frame<=96;frame++){
  const t=frame/24;
  a.rival.position.x=(i?1:-1)*1.71+.38*Math.sin(t*Math.PI)**3;
  a.armor.position.y=a.armor.rotation.z=0;
  sidestep(a,1/24,1);
  poseArms(a,t,null,null,Math.max(0,1-Math.abs(t-2.5)*5));
  world.updateMatrixWorld();
  a.rival.traverseVisible(o=>{
   if(!o.isMesh)return;
   assert(o.matrixWorld.elements.every(Number.isFinite));
   if(!parts.has(o)){
    const g=o.geometry;
    parts.set(o,{i,v:Array.from(g.attributes.position.array),f:g.index?Array.from(g.index.array):null,c:g.attributes.color?Array.from(g.attributes.color.array):o.material.color.toArray(),frames:[]});
   }
   if(frame%3===0) parts.get(o).frames.push(o.matrixWorld.toArray());
  });
 }
}
assert(parts.size>40);
console.log(parts.size,'meshes, both roles passed');
writeFileSync('duel-preview.json',JSON.stringify([...parts.values()]));
