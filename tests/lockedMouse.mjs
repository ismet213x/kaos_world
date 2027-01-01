// Pointer lock in headless Chrome also delivers physical mouse deltas on
// Windows. Keep the test's fixed targets and synthetic movement samples
// reproducible without changing pointer lock, buttons or the game itself.
export function isolatePointer(page) {
  return page.addInitScript(() => {
    window.addEventListener(
      'mousemove',
      (event) => {
        if (event.isTrusted && document.pointerLockElement) event.stopImmediatePropagation()
      },
      true,
    )
  })
}
