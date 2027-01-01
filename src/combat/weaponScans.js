import * as T from 'three'

// Bake all corrections before attaching the weapon to the hands. The grip
// origin, blade bevel (+Z), mace crown and bores then remain valid for the
// viewmodel, melee contact clones, pickups and reward presentations alike.
export const firearmMounts = {
  pistol: { muzzle: -0.286, bore: 0.075, sight: 0.104 },
  shotgun: { muzzle: -0.697, bore: 0.075, sight: 0.114, fore: -0.448, travel: 0.096 },
}

function blade(g) {
  const shaft = new T.Vector3(-0.76, -0.61, 0.378).normalize()
  const edge = new T.Vector3(0.61, -0.76, 0).projectOnPlane(shaft).normalize()
  const normal = new T.Vector3().crossVectors(shaft, edge)
  g.translate(-0.29, -0.675, 0.145)
    .applyMatrix4(new T.Matrix4().makeBasis(normal, shaft, edge).transpose())
    .scale(0.488, 0.515, 0.48)
}

function separate(g, mat, group, test, pivot, name) {
  // Both scans are single indexed meshes. Keep their UV islands, and
  // separate the moving faces once, before the geometry is shared.
  const moving = [],
    fixed = [],
    ix = g.index.array,
    p = g.attributes.position
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i],
      b = ix[i + 1],
      c = ix[i + 2]
    const x = (p.getX(a) + p.getX(b) + p.getX(c)) / 3
    const y = (p.getY(a) + p.getY(b) + p.getY(c)) / 3
    const z = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3
    const list = test(x, y, z) ? moving : fixed
    list.push(a, b, c)
  }
  const movable = g.clone().setIndex(moving).toNonIndexed()
  movable.translate(-pivot.x, -pivot.y, -pivot.z)
  const part = new T.Mesh(movable, mat)
  part.name = name
  part.position.copy(pivot)
  group.add(part)
  g.setIndex(fixed)
  return part
}

function shaft(parent, radius, length, y, z) {
  const tube = new T.Mesh(
    new T.CylinderGeometry(radius, radius, length, 20),
    new T.MeshStandardMaterial({ color: 0x282623, metalness: 0.62, roughness: 0.46 }),
  )
  tube.position.set(0, y, z)
  tube.rotation.x = Math.PI / 2
  parent.add(tube)
}

export function prepareScan(id, scene) {
  const group = new T.Group()
  scene.updateMatrixWorld(true)
  scene.traverse((o) => {
    if (!o.isMesh) return
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld),
      mat = o.material
    mat.side = T.DoubleSide
    if (id === 'mace') {
      g.translate(0, -0.194, 0).scale(0.675, 0.827, 0.675)
    } else if (id === 'machete') blade(g)
    else if (id === 'shotgun') {
      g.translate(0, -0.15, 0.177).rotateY(Math.PI).scale(1.02, 1.02, 1.02)
      separate(
        g,
        mat,
        group,
        (x, y, z) => z < -0.325 && z > -0.56 && y < 0.067 && (y < 0.049 || Math.abs(x) > 0.018),
        new T.Vector3(),
        'pump',
      )
      shaft(group, 0.019, 0.432, 0.032, -0.444)
    } else {
      g.translate(-0.3, -0.186, 0)
        .rotateY(-Math.PI / 2)
        .scale(0.35, 0.35, 0.35)
      const pivot = new T.Vector3(0, 0.058, -0.054)
      const cylinder = separate(
        g,
        mat,
        group,
        (x, y, z) => z < -0.026 && z > -0.08 && y > 0.037 && y < 0.079 && Math.abs(x) > 0.0095,
        pivot,
        'cylinder',
      )
      // Dark steel core closes the inner wall exposed by a swung-out cylinder.
      shaft(cylinder, 0.0187, 0.05, 0, 0)
      shaft(group, 0.008, 0.059, pivot.y, pivot.z)
    }
    group.add(new T.Mesh(g, mat))
  })
  return group
}
