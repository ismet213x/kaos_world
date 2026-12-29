import { part, joint } from './shapes.js'
import { random } from '../core/config.js'
import { V } from '../combat/queries.js'
import { createMotion } from './motion.js'
export { pose } from './motion.js'
// These groups are contact volumes and pose controls, never the visible body.
export function makeRig(seed, type, police = false) {
  const rand = random(seed),
    runner = type === 'runner',
    blood = type === 'blood',
    spitter = type === 'spitter',
    vest = police && rand() < 0.48
  const root = joint(null, 0, 0, 0, 'root'),
    bones = {}
  function bone(parent, name, x, y, z = 0) {
    return (bones[name] = joint(parent, x, y, z, name))
  }
  const shade = part(root, 'shade', 0x14151b, 0, 0.022, 0, 0.83, 0.62, 1)
  shade.rotation.x = -Math.PI / 2
  const glint = part(root, 'flash', 0xffbf63, 0, 0.235, 0, 0.054, 0.054, 0.054)
  glint.visible = false
  const pelvis = bone(root, 'pelvis', 0, 0.905),
    spine = bone(pelvis, 'lowerSpine', 0, 0.075),
    chest = bone(spine, 'chest', 0, 0.226)
  const neck = bone(chest, 'neck', 0, 0.233, 0.026),
    head = bone(neck, 'head', 0, 0.078, 0.04),
    jaw = bone(head, 'jaw', 0, 0.014, 0.046)
  const size = blood
    ? 1.48
    : type === 'reaper'
      ? 1.12
      : spitter
        ? 1.06
        : runner
          ? 1.065 + rand() * 0.043
          : 1.025 + rand() * 0.052
  root.scale.set(size * (runner ? 0.94 : spitter ? 1.12 : 0.96 + rand() * 0.08), size, size)
  bones.upperSpine = chest
  bones.lowerJaw = jaw
  const skin = 0x958676,
    shirt = police ? 0x273956 : 0x524d48,
    pant = 0x414244,
    shoe = 0x27241f
  const front = blood ? 0.205 : spitter ? 0.21 : 0.14
  part(pelvis, 'trouser', pant, 0, -0.012, 0, 0.345, 0.21, 0.26, 'gut')
  part(spine, 'waist', shirt, 0, 0.088, 0, 0.35, 0.328, front * 2, 'gut')
  part(chest, 'chest', shirt, 0, 0.087, 0, blood ? 0.51 : spitter ? 0.54 : 0.43, 0.39, front * 2, 'torso')
  part(neck, 'neck', skin, 0, 0.024, 0, 0.17, 0.17, 0.16, 'head')
  part(
    head,
    'skull',
    skin,
    0,
    0.102,
    0,
    blood ? 0.241 : spitter ? 0.47 : 0.202,
    blood ? 0.296 : spitter ? 0.435 : 0.255,
    blood ? 0.285 : spitter ? 0.49 : 0.23,
    'head',
  )
  const eyes = [],
    mouth = joint(jaw, 0, spitter ? -0.11 : -0.014, spitter ? 0.24 : 0.059)
  let cap = null,
    sac = null,
    pouch = null
  if (police) {
    cap = bone(head, 'cap', 0, 0.183, -0.015)
    cap.rotation.set(-0.069, 0.12, -0.135)
    part(cap, 'sleeve', 0x293545, 0, 0.004, 0, 0.224, 0.106, 0.232, 'head')
    part(cap, 'tube', 0x20212a, 0, -0.038, 0.003, 0.211, 0.026, 0.238, 'head')
    part(cap, 'boot', 0x232731, 0, -0.05, 0.117, 0.182, 0.017, 0.132, 'head').rotation.x = 0.12
    part(cap, 'cloth', 0x94825a, 0, -0.005, 0.111, 0.033, 0.043, 0.009)
    part(cap, 'pin', 0x15171b, 0.053, -0.047, 0.13, 0.003, 0.066, 0.005).rotation.x = 1.39
    part(chest, 'cloth', 0x97845d, 0.09, 0.131, front - 0.006, 0.047, 0.057, 0.019, 'torso').rotation.y = 0.42
    part(chest, 'cloth', 0x343e4c, -0.09, 0.108, front - 0.006, 0.087, 0.076, 0.019, 'torso').rotation.y =
      -0.42
  }
  if (spitter) {
    sac = bone(neck, 'throatSac', 0, -0.092, 0.239)
    pouch = part(sac, 'sac', 0xadb46a, 0, -0.01, 0, 0.149, 0.132, 0.105, 'sac')
  }
  const sides = []
  for (const s of [1, -1]) {
    const side = s > 0 ? 'left' : 'right',
      arm = side + 'Arm',
      leg = side + 'Leg'
    const shoulder = bone(chest, side + 'Shoulder', s * 0.18, 0.167, 0.001)
    const upper = bone(shoulder, side + 'UpperArm', s * 0.039, 0, 0.01)
    const fore = bone(upper, side + 'Forearm', 0, -0.293),
      hand = bone(fore, side + 'Hand', 0, -0.271)
    const thigh = bone(pelvis, side + 'Thigh', s * 0.092, -0.044)
    const shin = bone(thigh, side + 'Shin', 0, -0.387),
      foot = bone(shin, side + 'Foot', 0, -0.398)
    const thick = blood ? 1.48 : spitter ? (s < 0 ? 1.66 : 1.15) : type === 'reaper' ? 0.8 : 1
    part(upper, 'muscle', shirt, 0, -0.124, 0, 0.145 * thick, 0.385, 0.145 * thick, arm)
    part(fore, 'forearm', skin, 0, -0.12, 0, 0.106 * thick, 0.33, 0.118 * thick, arm)
    part(
      hand,
      'palm',
      skin,
      0,
      type === 'reaper' ? -0.172 : -0.082,
      0.004,
      0.078 * thick,
      type === 'reaper' ? 0.39 : spitter ? 0.28 : 0.185,
      0.094 * thick,
      arm,
    )
    const fingers = []
    for (let j = 0; j < 4; j++) {
      const digit = bone(hand, side + 'Finger' + j, 0, -0.082, (j - 1.42) * 0.019)
      fingers.push(digit)
    }
    const thumb = bone(hand, side + 'Thumb', -0.008 * s, -0.037, 0.035)
    part(thigh, 'trouser', pant, 0, -0.176, 0, 0.164, 0.485, 0.19, leg)
    part(shin, 'shin', pant, 0, -0.177, 0, 0.132, 0.465, 0.161, leg)
    part(foot, 'boot', shoe, 0, 0.012, 0.052, 0.125, 0.148, 0.268, leg)
    const sole = part(foot, 'sole', 0x242321, 0, -0.061, 0.054, 0.13, 0.029, 0.274, leg)
    sides.push({ sole, s, arm, leg, shoulder, upper, fore, hand, thumb, fingers, thigh, shin, foot })
  }
  root.traverse((o) => {
    if (
      o.shape &&
      o !== shade &&
      o !== glint &&
      o !== pouch &&
      !o.parent?.name?.startsWith('cap') &&
      !(police && o.shape === 'cloth')
    )
      o.contactOnly = true
  })
  const model = police || runner || type === 'walker' ? 'human' : type
  // Keep the shoulder girdle close to each export's upper spine.
  if (blood) {
    chest.position.y = 0.214
    neck.position.set(0, 0.202, 0.066)
    head.position.set(0, 0.066, 0.104)
    jaw.position.set(0, -0.043, 0.048)
    for (const l of sides) {
      l.shoulder.position.set(l.s * 0.222, l.s > 0 ? 0.193 : 0.155, -0.018)
      l.thigh.position.x = l.s * 0.12
      l.fore.position.y = l.s > 0 ? -0.279 : -0.324
      l.hand.position.y = l.s > 0 ? -0.294 : -0.343
    }
  } else if (model === 'reaper') {
    chest.position.y = 0.26
    neck.position.set(0, 0.166, 0)
    head.position.set(0, 0.092, 0.024)
    for (const l of sides) l.shoulder.position.set(l.s * 0.15, 0.103, -0.01)
  } else if (model === 'spitter') {
    for (const l of sides) l.shoulder.position.set(l.s * 0.207, 0.172, -0.039)
  }
  const motion = createMotion(seed, bones, sides)
  return {
    root,
    bones,
    glint,
    shade,
    eyes,
    vest,
    sac,
    pouch,
    cap,
    model,
    size,
    skin,
    shirt,
    police,
    sides,
    motion,
    mouth,
  }
}
export const limbRoot = {
  leftArm: 'leftUpperArm',
  rightArm: 'rightUpperArm',
  leftLeg: 'leftThigh',
  rightLeg: 'rightThigh',
  head: 'neck',
}
export function impulse(a, zone, vector, power) {
  const key = limbRoot[zone] || { gut: 'lowerSpine', torso: 'chest', sac: 'neck' }[zone]
  const v = vector.clone().applyAxisAngle(new V(0, 1, 0), -a.yaw)
  const limb = zone.endsWith('Arm') || zone.endsWith('Leg')
  function drive(name, amount, sign) {
    const spring = (a.springs[name] ??= { x: new V(), v: new V() })
    spring.v.x += (sign * v.z - v.y * 0.32) * amount
    spring.v.z -= sign * v.x * amount
    spring.v.y += (v.x * 0.37 + (zone.startsWith('left') ? -1 : 1) * v.z * 0.19) * amount
  }
  drive(key, Math.min(16, power * (limb ? 1.36 : 1)), limb ? -1 : 1)
  if (limb) {
    const side = zone.startsWith('left') ? 'left' : 'right'
    drive(side + (zone.endsWith('Arm') ? 'Forearm' : 'Shin'), Math.min(7, power * 0.52), -1)
  } else if (zone === 'gut' || zone === 'torso') {
    drive(zone === 'gut' ? 'chest' : 'lowerSpine', Math.min(6, power * 0.44), 1)
  }
}
