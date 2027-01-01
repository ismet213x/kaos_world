import * as T from 'three'
import { clamp } from '../core/config.js'
import { makeWrist } from './wrist.js'
import { beastPose } from './beast.js'

let geometry, pistolGrip
export async function prepareHands(source) {
  const { buildHand } = await import('./handGeometry.js')
  geometry ??= buildHand(source)
  pistolGrip ??= buildHand(source, true)
}
const skinColor = new T.Color(0x9e705a),
  red = new T.Color(0x882728)
export function korHand(arm, mt) {
  if (!geometry) return
  const mesh = (arm.kor = new T.Mesh(geometry, mt.skin))
  mesh.scale.x = arm.s
  arm.hand.add(mesh)
  makeWrist(arm, mt.vein)
}
export function poseKor(arm, c, gripping, weight, mt) {
  const s = arm.s
  const spread = c.p.beast && !gripping ? beastPose(arm, c) : 0
  const holding = !gripping && (c.slot === 2 || (c.slot === 0 && s > 0))
  const factor = (c.slot === 4 ? 1.09 : holding ? 1.045 : 0.94) + weight * 0.34
  const ledgeGrip = gripping ? arm.ledgeGrip : 0
  arm.hand.scale.setScalar(factor + (1 - factor) * ledgeGrip)
  if (!arm.kor) return
  arm.kor.geometry = c.slot === 3 && !gripping && s > 0 ? pistolGrip : geometry
  mt.skin.color.copy(skinColor).lerp(red, weight)
  mt.skin.roughness = 0.83 - weight * 0.14
  mt.vein.color.copy(mt.skin.color)
  mt.vein.roughness = mt.skin.roughness
  const open = clamp(
    Math.max(
      spread,
      gripping ? clamp(0.4 - arm.digits[1].rotation.y * s) : 0,
      arm.digits[1].rotation.y * s * 0.71,
    ),
  )
  const fist = c.slot === 4 && !gripping
  let curl = (fist ? 6 : 3) * (1 - open)
  if (!gripping && c.slot < 4) {
    const free = c.slot === 0 && s < 0
    // Kor's grip morph is pose 3. Higher poses are for empty fists: the
    // finger tips cross the handle and emerge on the far side at 4.6.
    curl = (free ? 5.28 : c.slot === 1 ? 4.15 : c.slot === 3 ? 4.71 : c.slot === 0 ? 3.94 : 4.14) * (1 - open)
  }
  if (!gripping && c.bow && s > 0) {
    // Hook the string, then open the drawing fingers as the arrow leaves.
    const release = clamp(c.cool / 0.46)
    curl = (4.65 + 0.53 * c.drawAmount) * (1 - 0.69 * release)
  } else if (!gripping && c.shotgun) curl = (s > 0 ? 4.54 : 3.79) * (1 - open)
  else if (!gripping && c.bow) curl = 4.28 * (1 - open)
  const morph = arm.kor.morphTargetInfluences
  for (let i = 0; i < morph.length; i++) morph[i] = Math.max(0, 1 - Math.abs(i + 1 - curl))
  if (ledgeGrip) {
    for (let i = 0; i < 6; i++) morph[i] *= 1 - ledgeGrip
    morph[6] = ledgeGrip
  }
  if (weight && !gripping && c.slot === 4) {
    arm.hand.position.x += s * weight * 0.012 * (1 - (c.attack?.drive || 0))
    arm.hand.position.z -= 0.025 * weight
  }
}
