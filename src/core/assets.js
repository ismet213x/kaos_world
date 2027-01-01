import * as T from 'three'
import { prepareScan } from '../combat/weaponScans.js'
import { fallbackPump, prepareRanged } from '../combat/rangedModels.js'
import { files, glbLoader } from './glb.js'
import { prepareSkin } from '../ai/skins.js'
import { furnitureMaterials } from '../world/finishes.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js'
const root = (import.meta.env?.BASE_URL ?? './') + 'assets/'
const names = {
  grass: 'grass_ground',
  rock: 'rocks_ground_06',
  road: 'asphalt_02',
  cement: 'concrete_floor_01',
  wall: 'grey_plaster_02',
  brick: 'red_bricks_04',
  wood: 'wood_planks',
  metal: 'rusty_metal_04',
}
export const models = {
  ...files,
  ladder: 'ladder_sectioned_01',
  fire: 'barrel_stove',
  bin: 'metal_trash_can',
  box: 'plastic_container',
  barrier: 'concrete_road_barrier_02',
  tyre: 'old_tyre',
  log: 'dead_tree_trunk',
  pick: 'picke_dirty_01',
}
export function modelPath(id) {
  if (files[id]) return root + 'models/' + files[id] + '.glb'
  const n = models[id]
  return root + 'models/' + n + '_1k/' + n + '_1k.gltf'
}
export const materials = {},
  meshes = {},
  skies = []
const manager = new T.LoadingManager()
manager.setURLModifier((s) => s.replace('metal_trash_can_rust_', 'metal_trash_can_'))
const loader = glbLoader(manager)
async function attempt(url, load) {
  try {
    return await load(url)
  } catch (error) {
    console.warn('Varlık yüklenemedi, yedek görünüm kullanılıyor', url, error)
    return null
  }
}
// Exported as a pair, including a single shared leg mesh. Split the triangles
// before computing bounds, so each seat has its own origin and footprint.
function splitSeats(group) {
  const seats = [new T.Group(), new T.Group()],
    point = new T.Vector3()
  group.traverse((o) => {
    if (!o.isMesh) return
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld),
      indices = [[], []]
    const idx = geo.index
    for (let i = 0; i < idx.count; i += 3) {
      const j = idx.getX(i)
      point.fromBufferAttribute(geo.attributes.position, j)
      indices[+(point.x < -480)].push(j, idx.getX(i + 1), idx.getX(i + 2))
    }
    for (let j = 0; j < 2; j++)
      if (indices[j].length) {
        const packed = geo.clone().setIndex(indices[j]).toNonIndexed()
        seats[j].add(new T.Mesh(packed, o.material))
      }
  })
  storeMesh('sofa', seats[0])
  storeMesh('lounge', seats[1])
}
const requests = new Map()
export function loadModel(id) {
  if (!requests.has(id)) requests.set(id, readModel(id))
  return requests.get(id)
}
async function readModel(id) {
  const result = await attempt(modelPath(id), (url) => loader.loadAsync(url))
  if (!result) return
  const group = result.scene
  if (id === 'driver' || id === 'shieldBoss') return group
  if (['human', 'severed', 'blood', 'reaper', 'spitter'].includes(id))
    return attempt(modelPath(id), () => prepareSkin(id, result))
  if (id === 'bin')
    group.traverse((o) => {
      if (!o.isMesh) return
      o.material = o.material.clone()
      o.material.color.setRGB(0.49, 0.75, 0.74)
      o.material.roughness = 0.92
    })
  // The armchair's unlit, high-frequency upholstery ships without mip filtering.
  if (id === 'chair')
    group.traverse((o) => {
      const map = o.material?.map
      if (!map) return
      map.generateMipmaps = true
      map.minFilter = T.LinearMipmapLinearFilter
      map.needsUpdate = true
    })
  if (id === 'crate') group.rotation.y = Math.PI
  if (id === 'sofa') {
    group.updateMatrixWorld(true)
    return splitSeats(group)
  }
  return storeMesh(id, group)
}
function storeMesh(id, group) {
  if (id === 'bin') for (const o of [...group.children]) if (o.name.includes('rust')) o.removeFromParent()
  if (id === 'tyre') group.rotation.x = Math.PI / 2
  group.updateMatrixWorld(true)
  // cupboard.glb is authored with its right door already swung open.
  // Bake the closed pose before normalizing, retaining the hinge for interaction.
  const door = id === 'cabinet' && group.getObjectByName('porte_lambert1_0')
  let hinge
  if (door) {
    const bounds = new T.Box3().setFromObject(door, true)
    hinge = bounds.getCenter(new T.Vector3())
    hinge.z = bounds.min.z
    const turn = new T.Matrix4().makeTranslation(hinge)
      .multiply(new T.Matrix4().makeRotationY(-Math.PI / 2))
      .multiply(new T.Matrix4().makeTranslation(-hinge.x, -hinge.y, -hinge.z))
    door.geometry = door.geometry.clone().applyMatrix4(
      door.matrixWorld.clone().invert().multiply(turn).multiply(door.matrixWorld),
    )
  }
  const b = new T.Box3().setFromObject(group, true),
    s = b.getSize(new T.Vector3()),
    c = b.getCenter(new T.Vector3())
  const transform = new T.Matrix4()
    .makeScale(1 / s.x, 1 / s.y, 1 / s.z)
    .multiply(new T.Matrix4().makeTranslation(-c.x, -b.min.y, -c.z))
  meshes[id] = []
  group.traverse((o) => {
    if (o.isMesh)
      meshes[id].push({
        geometry: o.geometry.clone().applyMatrix4(transform.clone().multiply(o.matrixWorld)),
        material: o.material,
        hinge: o === door ? hinge.clone().applyMatrix4(transform) : null,
      })
  })
  if (files[id] && !door) {
    const parts = new Map()
    for (const p of meshes[id]) {
      const m = p.material
      if (id === 'sink' && !parts.has(m)) {
        m.roughness = 0.58
        m.color.multiplyScalar(0.75)
      }
      if (!parts.has(m)) parts.set(m, [])
      parts.get(m).push(p.geometry)
    }
    meshes[id] = Array.from(parts, ([material, gs]) => ({
      geometry: gs.length === 1 ? gs[0] : mergeGeometries(gs),
      material,
    }))
  }
  return meshes[id]
}
// Box instances keep metre-based grain even on very long walls.
function boxUV(shader) {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <roughnessmap_fragment>',
    `#include <roughnessmap_fragment>
 roughnessFactor=.7+roughnessFactor*.29;`,
  )
  shader.vertexShader = shader.vertexShader.replace(
    '#include <uv_vertex>',
    `
 #include <uv_vertex>
 #ifdef USE_INSTANCING
 vec3 p = position*vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
 vec2 u = abs(normal.x)>.5?p.zy:abs(normal.z)>.5?p.xy:p.xz;
 #ifdef FINE_PLANKS
 u/=vec2(1.94,1.46);
 #else
 u/=2.7;
 #endif
 #ifdef USE_MAP
 vMapUv=u;
 #endif
 #ifdef USE_NORMALMAP
 vNormalMapUv=u;
 #endif
 #ifdef USE_ROUGHNESSMAP
 vRoughnessMapUv=u;
 #endif
 #endif`,
  )
}
export const weapons = {}
async function loadWeapon(id) {
  const result = await attempt(modelPath(id), (url) => loader.loadAsync(url))
  if (!result) {
    if (id === 'shotgun') weapons.shotgun = fallbackPump()
    return
  }
  const group = result.scene
  if (id === 'bow') return prepareRanged(id, group, weapons)
  weapons[id] = id === 'pick' ? group : prepareScan(id, group)
}
export async function loadAssets(progress) {
  const tasks = [],
    tex = new T.TextureLoader()
  for (const [id, n] of Object.entries(names)) {
    const opts = {
      roughness: 0.96,
      metalness: id === 'metal' ? 0.36 : 0,
      normalScale: new T.Vector2(0.65, 0.65),
    }
    for (const [key, suffix] of Object.entries({ map: 'diff', normalMap: 'nor_gl', roughnessMap: 'rough' })) {
      const url = root + 'textures/' + n + '_1k/textures/' + n + '_' + suffix + '_1k.jpg'
      tasks.push(
        attempt(url, (u) => tex.loadAsync(u)).then((t) => {
          if (!t) return
          t.wrapS = t.wrapT = T.RepeatWrapping
          t.anisotropy = 4
          t.colorSpace = key === 'map' ? T.SRGBColorSpace : T.NoColorSpace
          opts[key] = t
        }),
      )
    }
    materials[id] = opts
  }
  for (const id of Object.keys(models))
    tasks.push(
      ['machete', 'pick', 'mace', 'pistol', 'bow', 'shotgun'].includes(id) ? loadWeapon(id) : loadModel(id),
    )
  ;['quarry_03', 'dikhololo_night'].forEach((n, i) =>
    tasks.push(
      attempt(root + 'hdri/' + n + '_1k.hdr', (url) => new RGBELoader().loadAsync(url)).then((t) => {
        skies[i] = t
      }),
    ),
  )
  let done = 0
  await Promise.all(tasks.map((t) => t.then(() => progress(++done / tasks.length))))
  for (const id in materials) {
    const m = new T.MeshStandardMaterial(materials[id])
    if (id === 'wood') m.defines = { FINE_PLANKS: 1 }
    m.onBeforeCompile = boxUV
    materials[id] = m
  }
  Object.assign(materials, furnitureMaterials())
  materials.plain = new T.MeshStandardMaterial({ roughness: 0.93 })
  materials.bulb = new T.MeshBasicMaterial({ toneMapped: false })
  materials.glow = new T.MeshBasicMaterial({ toneMapped: false })
}
