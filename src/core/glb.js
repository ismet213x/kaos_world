import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
export const files = {
  shieldBoss: 'Kemik_kalkan',
  driver: 'zombi temalı araba 3d model',
  bow: 'bow_and_arrow',
  shotgun: 'pompalı tüfek 3d model',
  pistol: 'uzun namlulu tabanca 3d model',
  mace: 'post-apocalyptic spiked mace 3d model',
  machete: 'paslı kanlı pala 3d model',
  wreck: 'hurda sokak aracı 3d模型',
  chair: 'armchair',
  cabinet: 'cupboard',
  crate: 'medieval_chest',
  sink: 'sink_with_faucet',
  tv: 'television_11',
  sofa: 'toska_armchair__sofa',
  human: 'zombı_normalvekosan',
  severed: 'kopmuş uzuvlu zombi 3d modeli',
  blood: 'bloodthirsty_zombie_monster',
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
