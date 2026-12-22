import * as THREE from 'three';

/**
 * Recursively free GPU resources owned by an Object3D tree.
 * Materials, geometries, and canvas textures are all released.
 */
export function disposeObject3D(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    const mat = (mesh as unknown as { material?: THREE.Material | THREE.Material[] }).material;
    if (Array.isArray(mat)) {
      for (const m of mat) materials.add(m);
    } else if (mat) {
      materials.add(mat);
    }
  });

  for (const m of materials) {
    for (const value of Object.values(m)) {
      if (value instanceof THREE.Texture) textures.add(value);
    }
  }

  for (const t of textures) t.dispose();
  for (const m of materials) m.dispose();
  for (const g of geometries) g.dispose();
}

/** Remove an Object3D from its parent and dispose all owned GPU resources. */
export function removeAndDispose(obj: THREE.Object3D | null | undefined): void {
  if (!obj) return;
  obj.parent?.remove(obj);
  disposeObject3D(obj);
}
