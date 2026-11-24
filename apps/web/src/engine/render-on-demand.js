export function renderOnDemand(controls, draw) {
  let pending = false;
  function invalidate() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(time => {
      pending = false;
      controls.update();
      if (draw(time)) invalidate();
    });
  }
  controls.addEventListener('change', invalidate);
  return invalidate;
}
