import * as T from 'three'

// Bake the exporter transforms once. Forward is -Z. Weapon origins are the grip
// and the tip of the loose arrow, so the same assets work in world and hand space.
export function prepareRanged(id, source, weapons) {
  const group = (weapons[id] = new T.Group())
  if (id === 'bow') weapons.arrow = new T.Group()
  source.updateMatrixWorld(true)
  source.traverse((o) => {
    if (!o.isMesh) return
    const arrow = o.name.startsWith('arrow005_')
    if (id === 'bow' && !arrow && !o.name.startsWith('bow_')) return
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld)
    if (arrow) {
      g.translate(-0.006, -0.014, -0.01).rotateX(Math.PI / 2)
    } else if (id === 'shotgun') {
      // The export points up and slightly left along +X. Level the bore at the trigger.
      g.translate(0.7, -1.15, 0.765)
        .rotateZ(-0.135)
        .rotateY(-0.05)
        .rotateY(Math.PI / 2)
        .scale(0.36, 0.36, 0.36)
    } else {
      g.translate(0.144, -0.603, 0).rotateY(Math.PI / 2)
      // The original string has rings of vertices running between the metal tips.
      const p = g.attributes.position,
        drawn = p.clone()
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i),
          z = p.getZ(i),
          x = p.getX(i)
        const dy = Math.abs(y),
          limb = Math.min(1, dy / 0.482) ** 2
        const string = z > 0.122 && Math.abs(x) < 0.004 && dy < 0.48
        const pull = string ? 1 - dy / 0.482 : 0
        if (pull) p.setXYZ(i, x + 0.025 * pull, y + 0.043 * pull, z)
        drawn.setXYZ(
          i,
          x + 0.025 * pull,
          y * (1 - 0.09 * limb) + 0.043 * pull,
          z + 0.105 * limb + 0.448 * pull,
        )
      }
      g.morphAttributes.position = [drawn]
    }
    const mesh = new T.Mesh(g, o.material)
    mesh.name = o.name.startsWith('Grip_Lp') ? 'pump' : o.name
    ;(arrow ? weapons.arrow : group).add(mesh)
  })
}

export function flexBow(group, draw) {
  for (const part of group.children) if (part.morphTargetInfluences) part.morphTargetInfluences[0] = draw
}

export function fallbackPump() {
  const g = new T.Group()
  for (const [y, z, w, h, d, color, name] of [
    [0, 0.17, 0.059, 0.109, 0.39, 0x503525, 'stock'],
    [0.052, -0.104, 0.061, 0.089, 0.25, 0x303235, 'receiver'],
    [0.078, -0.45, 0.034, 0.035, 0.56, 0x373937, 'barrel'],
    [0.038, -0.39, 0.032, 0.032, 0.43, 0x242526, 'tube'],
    [0.04, -0.375, 0.073, 0.069, 0.221, 0x603c27, 'pump'],
  ]) {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshStandardMaterial({ color, roughness: 0.58 }))
    m.position.set(0, y, z)
    m.name = name
    g.add(m)
  }
  return g
}
