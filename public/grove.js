import * as T from './three.module.js';
import grove from './grove-data.js';

// Blender exports Y-up triangles, a face palette and linked object transforms.
export function addGrove(world, heightAt, clock) {
  const transform = new T.Object3D();
  const tint = new T.Color();
  for (const [name, {v, f, instances}] of Object.entries(grove)) {
    const positions = [], colors = [];
    for (let i = 0; i < f.length; i += 4) {
      tint.setHex(f[i+3]);
      for (let k = 0; k < 3; k++) {
        const j = 3 * f[i+k];
        positions.push(v[j], v[j+1], v[j+2]);
        colors.push(tint.r, tint.g, tint.b);
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions,3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors,3));
    geometry.computeVertexNormals();
    const material = new T.MeshStandardMaterial({ vertexColors:true, side:T.DoubleSide, roughness:.95 });
    if (['Fern','Birds nest','Torch ginger'].includes(name)) {
      material.onBeforeCompile = shader => {
        shader.uniforms.groveTime = clock;
        shader.vertexShader = 'uniform float groveTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          transformed.x += 0.045 * position.y * sin(1.55 * groveTime + instanceMatrix[3].z + position.x);
        `);
      };
    }
    const batch = new T.InstancedMesh(geometry,material,instances.length);
    batch.name = name;
    instances.forEach(([x,y,z,angle,size],i) => {
      const ground = y < 1 && name !== 'Sleeper' ? heightAt(x,z) + .08 : 0;
      // Leave room behind both cameras at maximum duel distance.
      if (name === 'Canopy' && (z === -88 || z === 14)) z += Math.sign(z) * 7;
      transform.position.set(x,y+ground,z);
      transform.rotation.set(0,angle,0);
      transform.scale.setScalar(size);
      transform.updateMatrix();
      batch.setMatrixAt(i,transform.matrix);
      batch.setColorAt(i,tint.setScalar(.76+.28*Math.abs(Math.sin(i*13.47))));
    });
    batch.castShadow = batch.receiveShadow = true;
    world.add(batch);
  }
}

