import { clamp } from './config.js'
import { state, toggleTime } from './state.js'
export async function lockMouse(canvas) {
  try {
    await canvas.requestPointerLock({ unadjustedMovement: true })
  } catch (error) {
    if (error.name !== 'NotSupportedError' && error.name !== 'TypeError') throw error
    await canvas.requestPointerLock()
  }
}

// Reject cursor warps before summing, never limit the total distance per display frame.
export class MouseLook {
  dx = 0
  dy = 0
  zoomScale = 1
  enqueue(x, y, time) {
    if (time < this.since || !(x * x + y * y <= 180 * 180)) return
    if (time - this.since < 70 && x * x + y * y > 48 * 48 && !this.dx && !this.dy) {
      this.since = time - 70
      return
    }
    this.dx += x
    this.dy += y
  }
  flush(p) {
    if (this.dx || this.dy) this.rotate(p, this.dx, this.dy)
    this.dx = this.dy = 0
  }
  updateZoom(fov, aiming) {
    // Match screen-space motion near the reticle throughout the zoom transition.
    if (!aiming && this.zoomScale === 1) return
    this.zoomScale = fov >= 73.99 ? 1 : Math.tan((fov * Math.PI) / 360) / Math.tan((74 * Math.PI) / 360)
  }
  reset(time) {
    this.dx = this.dy = 0
    this.since = time
  }
  // Direct aggregate input (e.g. replay). Hardware samples go through enqueue.
  move(player, x, y, time) {
    if (time < this.since || !(x * x + y * y <= 720 ** 2)) return
    if (time - this.since < 70 && x * x + y * y > 48 ** 2) return
    this.rotate(player, x, y)
  }
  rotate(player, x, y) {
    const scale = 0.0021 * state.sensitivity * this.zoomScale
    player.yaw -= x * scale
    const b = player.hang?.bar
    if (b && !b.open && b.canMountTop) {
      const centre = Math.atan2(b.nx, b.nz)
      const delta = player.yaw - centre
      const local = Math.atan2(Math.sin(delta), Math.cos(delta))
      player.yaw += clamp(local, -1.658, 1.658) - local
    }
    player.pitch = clamp(player.pitch - y * scale, -1.51, 1.51)
  }
}
export class Input {
  look = new MouseLook()
  attackRelease = 0
  attackTaps = 0
  held = new Set()
  pressed = new Set()
  down(k) {
    return this.held.has(k)
  }
  take(k) {
    if (k === 'Attack') this.attackTaps = 0
    return this.pressed.delete(k)
  }
  clear() {
    this.look.reset(performance.now())
    this.attackTaps = 0
    this.pressed.clear()
    this.held.clear()
  }
  constructor(player, mode) {
    const playing = () => state.mode === 'play' && document.pointerLockElement
    window.addEventListener('mousedown', (e) => {
      if (!playing()) return
      const k = e.button === 0 ? 'Attack' : e.button === 2 ? 'Block' : null
      if (k) {
        if (k === 'Attack' && !this.held.has(k)) this.attackTaps = Math.min(3, this.attackTaps + 1)
        this.held.add(k)
        this.pressed.add(k)
      }
    })
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0 && this.held.delete('Attack')) this.attackRelease++
      if (e.button === 2) this.held.delete('Block')
    })
    window.addEventListener('contextmenu', (e) => {
      if (playing()) e.preventDefault()
    })
    window.addEventListener(
      'wheel',
      (e) => {
        if (playing() && e.deltaY) {
          e.preventDefault()
          this.pressed.add(e.deltaY > 0 ? 'Next' : 'Prev')
        }
      },
      { passive: false },
    )
    window.addEventListener('keydown', (e) => {
      if (
        (e.code === 'Tab' || e.code === 'KeyI' || (state.mode === 'inventory' && e.code === 'Escape')) &&
        ['play', 'inventory'].includes(state.mode)
      ) {
        e.preventDefault()
        if (!e.repeat) mode(state.mode === 'play' ? 'inventory' : 'resume')
        return
      }
      if (e.repeat) return
      const k = e.code
      if (k === 'Escape' && state.mode === 'map') {
        mode('play')
        return
      }
      if (k === 'KeyM' && ['play', 'map'].includes(state.mode)) {
        mode(state.mode === 'play' ? 'map' : 'play')
        return
      }
      if (state.mode !== 'play') return
      if (k === 'KeyN') {
        toggleTime()
        return
      }
      e.preventDefault()
      this.held.add(k)
      this.pressed.add(k)
    })
    window.addEventListener('keyup', (e) => {
      this.held.delete(e.code)
    })
    document.addEventListener('mousemove', (e) => {
      if (!document.pointerLockElement || state.mode !== 'play') return
      this.look.enqueue(e.movementX, e.movementY, e.timeStamp)
    })
    document.addEventListener('pointerlockchange', () => {
      this.look.reset(performance.now())
      if (!document.pointerLockElement && ['play', 'map'].includes(state.mode)) mode('pause')
    })
    window.addEventListener('blur', () => {
      this.clear()
      if (state.mode === 'play' || state.mode === 'map') mode('pause')
    })
  }
}
