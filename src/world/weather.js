import * as T from 'three'
import { windowLight } from './sunbeams.js'
import { skies, materials } from '../core/assets.js'
import { state } from '../core/state.js'
import { mix, random, smooth, VIEW_DISTANCE } from '../core/config.js'
const V = T.Vector3
function skyMaterial() {
  const fallback = new T.DataTexture(new Uint8Array([80, 100, 130, 255]), 1, 1)
  fallback.needsUpdate = true
  return new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: {
      haze: { value: new T.Color() },
      day: { value: skies[0] || fallback },
      dark: { value: skies[1] || fallback },
      sun: { value: new V() },
      night: { value: 0 },
      moon: { value: new V() },
      warm: { value: 0 },
      rose: { value: 0 },
      time: { value: 0 },
    },
    vertexShader: `varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w;}`,
    fragmentShader: `varying vec3 dir;uniform float time,night,warm,rose;uniform vec3 sun,moon,haze;uniform sampler2D day,dark;
 float hash(vec2 p){vec3 a=fract(p.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
 float noise(vec2 p){
 vec2 a=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(a),hash(a+vec2(1,0)),f.x),mix(hash(a+vec2(0,1)),hash(a+1.),f.x),f.y);
 }
 float fbm(vec2 p){
 float t=0.,amp=.56;
 for(int i=0;i<5;i++){t+=amp*noise(p);p=mat2(1.64,1.24,-1.24,1.64)*p;amp*=.51;}
 return t;
 }
 void main(){
 vec3 d=normalize(dir);
 if(d.y<=.015){gl_FragColor=vec4(haze,1.);return;}
 vec2 uv=vec2(atan(d.z,d.x)*.159155+.5,asin(d.y)*.31831+.5);
 float a=max(0.,d.y);
 vec3 photo=mix(min(texture2D(day,uv).rgb,vec3(2.)),texture2D(dark,uv).rgb*vec3(.08,.15,.24),night);
 float r=length(d-sun),mr=length(d-moon);
 vec3 amber=mix(vec3(1.65,.32,.065),vec3(1.48,.55,.36),rose);
 vec3 horizon=mix(vec3(.82,.87,.88),mix(vec3(.75,.15,.12),amber,exp(-r*.83)),warm);
 vec3 zenith=mix(vec3(.064,.19,.33),mix(vec3(.091,.061,.19),vec3(.12,.075,.26),rose),warm);
 vec3 sky=mix(mix(horizon,vec3(.046,.086,.16),night),mix(zenith,vec3(.004,.012,.044),night),smoothstep(0.,.55,a));
 sky=mix(sky,photo,smoothstep(.055,.36,a)*(.18-.1*warm));
 vec2 grid=uv*vec2(1320.,660.);
 float star=hash(floor(grid));
 sky+=vec3(.55,.69,1.)*step(.996,star)*(1.-smoothstep(.03,.43,length(fract(grid)-.5)))*night*smoothstep(.09,.38,a)*(.8+.2*sin(time*1.25+star*4130.));
 float f=fbm(d.xz/(.14+a)*vec2(1.9,4.8)+vec2(time*.006,2.4));
 vec3 copper=mix(vec3(2.2,.58,.13),vec3(2.2,.96,.66),rose);
 vec3 cloud=mix(mix(vec3(.78,.81,.83),copper,warm),mix(vec3(.25,.29,.33),vec3(.18,.09,.149),warm),smoothstep(.38,.69,f));
 cloud=mix(cloud,vec3(.021,.033,.063)+vec3(.039,.06,.095)*exp(-mr*4.),night);
 sky=mix(sky,cloud,smoothstep(.34,.64,f)*.76*smoothstep(.01,.17,a));
 vec3 glow=mix(vec3(1.,.87,.66),copper,warm);
 sky+=glow*(.036/(r+.029)+.55*exp(-r*5.)+warm*exp(-r*1.9-abs(a-.08)*11.))*(1.-night);
 sky+=vec3(14.,12.,8.)*(1.-smoothstep(.024,.026,r))*(1.-night);
 sky+=vec3(.64,.83,1.)*night*(.02/(mr+.055)+.26*exp(-mr*3.)+3.*(1.-smoothstep(.018,.019,mr)));
 gl_FragColor=vec4(sky,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 gl_FragColor.rgb=mix(haze,gl_FragColor.rgb,smoothstep(.015,.24,normalize(dir).y));
 }`,
  })
}
function particles(scene, fires) {
  const rng = random(255)
  return fires.map((p) => {
    const g = new T.BufferGeometry(),
      a = new Float32Array(120 * 3)
    for (let i = 0; i < a.length; i++) a[i] = rng()
    g.setAttribute('position', new T.BufferAttribute(a, 3))
    const m = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { time: { value: 0 } },
      vertexShader: `uniform float time;varying float t;
 void main(){t=fract(position.y+time*(.38+.5*position.z));float s=position.x*6.283+t*4.;
 float h=t*t*(position.z>.84?2.1:.83);
 vec3 p=vec3(cos(s)*(.26-t*.21)+h*.22,h,sin(s)*(.24-t*.17));
 vec4 v=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;gl_PointSize=max(1.,(position.z>.84?14.:135.)*(1.-t*.94)/-v.z);}`,
      fragmentShader: `varying float t;void main(){float a=1.-smoothstep(.01,.5,distance(gl_PointCoord,vec2(.5)));gl_FragColor=vec4(1.,.29*(1.-t),.018,a*(1.-t));}`,
    })
    const sparks = new T.Points(g, m)
    sparks.position.set(p.x, p.y + 0.1, p.z)
    scene.add(sparks)
    return { m, p }
  })
}
function birds(scene) {
  const g = new T.BufferGeometry(),
    a = []
  const rng = random(24)
  for (let i = 0; i < 28; i++) {
    const x = rng() * 45 - 18,
      y = rng() * 9 + 29,
      z = -rng() * 28 - 42
    for (const s of [-1, 1])
      a.push(x, y, z, x + s * 0.57, y + 0.24, z + 0.03, x + s * 0.21, y + 0.18, z + 0.23)
  }
  g.setAttribute('position', new T.Float32BufferAttribute(a, 3))
  const mesh = new T.Mesh(g, new T.MeshBasicMaterial({ side: T.DoubleSide, color: 0x201b19 }))
  scene.add(mesh)
  return mesh
}
export function weather({ renderer, camera, scene }, b) {
  const sky = new T.Mesh(new T.SphereGeometry(1690, 60, 28), skyMaterial())
  sky.renderOrder = 100
  scene.add(sky)
  const pm = new T.PMREMGenerator(renderer)
  const env = skies.map((t) => (t ? pm.fromEquirectangular(t).texture : null))
  pm.dispose()
  const sun = new T.DirectionalLight(),
    ambient = new T.HemisphereLight(0xffebcf, 0x918b82, 1)
  scene.userData.sun = sun
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 46, bottom: -46, near: 1, far: 222 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.032
  sun.shadow.bias = -0.00023
  scene.add(sun, sun.target, ambient)
  const torch = new T.SpotLight(0xffefd2, 0, 46, 0.39, 0.59, 1.5)
  torch.position.set(0.17, -0.16, -0.1)
  torch.target.position.set(0, 0, -8)
  camera.add(torch, torch.target)
  const beam = new T.Mesh(
    new T.ConeGeometry(2.95, 8, 28, 1, true),
    new T.MeshBasicMaterial({
      color: 0xffdfaa,
      blending: T.AdditiveBlending,
      transparent: true,
      opacity: 0.006,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  )
  beam.rotation.x = Math.PI / 2
  beam.position.set(0.17, -0.16, -4.1)
  camera.add(beam)
  const fires = particles(scene, b.fires),
    flock = birds(scene),
    mast = new T.PointLight(0xffe0ac, 0, 21)
  const warmBulbs = [new T.PointLight(0xffd6a1, 0, 6.6), new T.PointLight(0xffdeb7, 0, 6.6)]
  scene.add(mast, ...warmBulbs)
  scene.fog = new T.FogExp2(0xe5b680, 0.0034)
  const direction = new V(),
    horizontal = new V(),
    vertical = new V(),
    up = new V(0, 1, 0),
    anchor = new V()
  const axes = [horizontal, vertical]
  const fire = new T.PointLight(0xff681d, 0, 10)
  scene.add(fire)
  const shafts = windowLight(scene, b)
  const u = sky.material.uniforms
  const color = new T.Color(),
    tmp = new T.Color()
  function shade(a, gold, dark, w, n) {
    return color.set(a).lerp(tmp.set(gold), w).lerp(tmp.set(dark), n)
  }
  const originalFiltering = new WeakMap()
  let nextShadow = -1,
    previousHour = -1
  renderer.shadowMap.autoUpdate = false
  return (dt, p) => {
    const high = state.quality === 'high',
      ultra = state.quality === 'ultraLow',
      low = ultra || state.quality === 'low'
    const size = high ? 3072 : ultra ? 512 : low ? 1024 : 2048
    if (size !== sun.shadow.mapSize.x) {
      sun.shadow.map?.dispose()
      sun.shadow.map = null
      sun.shadow.mapSize.set(size, size)
      renderer.shadowMap.needsUpdate = true
      const filtering = Math.min(renderer.capabilities.getMaxAnisotropy(), high ? 8 : ultra ? 1 : low ? 2 : 4)
      for (const mat of Object.values(materials)) {
        for (const map of [mat.map, mat.normalMap, mat.roughnessMap]) {
          if (map?.wrapS !== T.RepeatWrapping) continue
          if (!originalFiltering.has(map)) originalFiltering.set(map, map.anisotropy)
          const value = high || low ? filtering : originalFiltering.get(map)
          if (map.anisotropy === value) continue
          map.anisotropy = value
          map.needsUpdate = true
        }
      }
    }
    const h = state.gameTimeHours,
      t = state.elapsed
    const n = 1 - smooth((h - 5.25) / 1.48) + smooth((h - 18.85) / 1.68)
    const warm =
      smooth((h - 17.25) / 1.47) * (1 - smooth((h - 19.12) / 1.23)) +
      smooth((h - 5.23) / 0.94) * (1 - smooth(h - 6.25))
    const dawn = 1 - smooth((h - 7) / 8)
    const power = 1 - smooth((h - 5.58) / 0.98) + smooth((h - 18.22) / 0.94)
    const angle = ((h - 6.5) * Math.PI) / 12
    const s = u.sun.value
      .set(Math.cos(angle), 0.89 * Math.sin(angle) + 0.366, -0.46 - 0.18 * Math.sin(angle))
      .normalize()
    const m = u.moon.value.set(-Math.cos(angle), 0.21 - 0.86 * Math.sin(angle), -0.5).normalize()
    direction.copy(s).lerp(m, n)
    direction.y = Math.max(0.085, direction.y)
    direction.normalize()
    // Stabilize the projection in light space. Looking around never moves the shadow camera.
    horizontal.crossVectors(up, direction).normalize()
    vertical.crossVectors(direction, horizontal)
    const snap = 92 / size
    anchor.copy(camera.position)
    for (const axis of axes) {
      const a = axis.dot(anchor)
      anchor.addScaledVector(axis, Math.round(a / snap) * snap - a)
    }
    if (
      t >= nextShadow ||
      sun.target.position.distanceToSquared(anchor) > 0.26 ||
      Math.abs(h - previousHour) > 0.04 ||
      t < nextShadow - 0.12
    ) {
      sun.position.copy(anchor).addScaledVector(direction, 109)
      sun.target.position.copy(anchor)
      renderer.shadowMap.needsUpdate = true
      nextShadow = t + (ultra ? 0.115 : 0.088)
      previousHour = h
    }
    sun.intensity = mix(3.55 - 0.61 * warm, 1.18, n) * (1 - 0.74 * Math.sin(Math.PI * n))
    sun.color.copy(shade(0xffedd4, dawn > 0.5 ? 0xffd9b0 : 0xffaa58, 0x8dbbff, warm, n))
    ambient.intensity = mix(2 - 0.22 * warm, 0.83, n) * (high ? 1.035 : 1)
    ambient.color.copy(shade(0xd8e6ff, 0xffe4ec, 0x709de4, warm, n))
    ambient.groundColor.copy(shade(0xc6bba8, 0xc89a86, 0x435776, warm, n))
    renderer.toneMappingExposure = mix(1.05 + 0.06 * warm, 0.78, n)
    scene.fog.color.copy(shade(0xb3bec5, dawn > 0.5 ? 0xeab9a3 : 0xe59764, 0x273956, warm, n))
    scene.fog.density =
      mix(0.016 + 0.001 * warm + 0.001 * warm * dawn, 0.0195, n) *
      (VIEW_DISTANCE / camera.far) *
      (ultra ? 0.89 : 1)
    u.haze.value.copy(scene.fog.color).convertLinearToSRGB()

    scene.environment = env[n > 0.5 ? 1 : 0] || env[0] || env[1] || null
    scene.environmentIntensity = mix(0.28, 0.085, n) * Math.abs(n * 2 - 1)
    sky.position.copy(camera.position)
    u.time.value = t
    u.night.value = n
    u.warm.value = warm
    u.rose.value = dawn
    torch.position.x = p.hang ? 0.26 : 0.17
    torch.intensity = p.light ? 128 : 0
    beam.visible = p.light
    torch.target.position.x = Math.sin(t * 2) * 0.1
    flock.position.x = Math.sin(t * 0.077) * 22
    flock.position.y = Math.sin(t * 0.41) * 1.8
    let near = 1e6
    for (const f of fires) {
      f.m.uniforms.time.value = t
      const d = camera.position.distanceToSquared(f.p)
      if (d < near) {
        near = d
        fire.position.copy(f.p)
        fire.position.y += 0.6
      }
    }
    fire.intensity =
      near < 700 ? (4 + power * 17) * (1 + 0.115 * Math.sin(t * 18) + 0.067 * Math.cos(t * 31)) : 0
    const pulse =
      power * (0.96 + 0.04 * Math.sin(t * 30) - 0.23 * Math.pow(Math.max(0, Math.sin(t * 5.62)), 46))
    materials.bulb.color.setScalar(0.89 + pulse * 0.91)
    let closest = 28 ** 2
    mast.intensity = 0
    let first = null,
      second = null,
      da = 55,
      db = 55
    for (const a of b.lamps) {
      const d = camera.position.distanceToSquared(a)
      if (a.interior) {
        if (camera.position.y < a.y - 3.05 || camera.position.y > a.y + 0.48) continue
        if (d < da) {
          second = first
          db = da
          first = a
          da = d
        } else if (d < db) {
          second = a
          db = d
        }
        continue
      }
      if (d >= closest) continue
      closest = d
      mast.position.copy(a)
      mast.intensity = (a.power || 56) * pulse
    }
    let fill = 0
    for (let i = 0; i < 2; i++) {
      const lamp = i ? second : first,
        light = warmBulbs[i]
      const fade = lamp ? 1 - smooth(((i ? db : da) - 19) / 36) : 0
      if (lamp) light.position.copy(lamp)
      light.intensity = fade * (lamp?.power || 0) * (0.76 + 0.24 * n)
      fill = Math.max(fill, fade)
    }
    ambient.intensity += fill * (0.22 + 0.25 * n)
    shafts(camera.position, s, t, sun.color, (1 - n) * (0.56 + 0.44 * warm))
    return Math.sqrt(near)
  }
}
