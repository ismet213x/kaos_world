export function loop(simulate, draw, sample) {
  let previous = performance.now(),
    acc = 0
  const step = 1 / 120
  function frame(now) {
    const elapsed = Math.max(0, (now - previous) / 1000)
    const dt = Math.min(elapsed, 0.05)
    sample(elapsed)
    previous = now
    acc += dt
    while (acc >= step) {
      simulate(step)
      acc -= step
    }
    draw(dt, acc / step)
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
