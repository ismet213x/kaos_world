import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
export const files = {
  chair: 'armchair',
  cabinet: 'cupboard',
  crate: 'medieval_chest',
  sink: 'sink_with_faucet',
  tv: 'television_11',
  sofa: 'toska_armchair__sofa',
  human: 'zombie',
  civilian: 'zombie_walk_test',
  spitter: 'zombie_monster_walk',
  reaper: 'zombie_monster_slasher_necromorph',
}
// Preserve diffuse textures from the two older Sketchfab exports.
export function glbLoader(manager) {
  const key = 'KHR_materials_pbrSpecularGlossiness'
  return new GLTFLoader(manager).register((parser) => ({
    name: key,
    beforeRoot() {
      for (const m of parser.json.materials || []) {
        const p = m.extensions?.[key]
        if (p)
          m.pbrMetallicRoughness = {
            baseColorTexture: p.diffuseTexture,
            baseColorFactor: p.diffuseFactor,
            roughnessFactor: 0.85,
            metallicFactor: 0,
          }
      }
    },
  }))
}
