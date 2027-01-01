// Scroll positions and velocities use logical pixels and milliseconds. All
// motion shares the engine frame loop so a glide never schedules a second paint.
export function createScrollPhysics(frames, limit) {
  const horizon = 90, decay = 215, minSpeed = 0.18;
  let glide = null;

  function stop() {
    if (!glide) return null;
    const {frame, target} = glide;
    glide = null;
    frames.cancel(frame);
    return target;
  }

  function advance(now) {
    const state = glide;
    if (!state) return;
    const {target, key, last, direction, position} = state;
    // A replaced sheet, programmatic scroll or a long background pause owns
    // the position now. Don't deliver a delayed fling into the new scene.
    if (!target.isConnected || target.layoutHidden || target[key] !== position ||
        target.tree.flowRevision !== state.flow || now - last > 160) {
      stop();
      return;
    }
    const dt = Math.max(0, now - last);
    const factor = Math.exp(-dt / decay);
    const max = limit(target, key === 'scrollLeft');
    const offset = Math.max(0, Math.min(max, position + direction * decay * (1 - factor)));
    if (position !== offset) target[key] = offset;
    state.direction *= factor;
    state.last = now;
    state.position = offset;
    if (offset <= 0 || offset >= max || Math.abs(state.direction) < 0.025) glide = null;
    else state.frame = frames.request(advance);
  }

  function record(pan, before, now) {
    const key = pan.axis === 'x' ? 'scrollLeft' : 'scrollTop';
    const position = pan.target[key];
    const samples = pan.samples;
    const previous = samples[samples.length-1];
    const delta = position - before;
    if (delta === 0 || now - previous.at > horizon) {
      pan.samples = [{at: now, position}];
      return;
    }
    if (pan.sign && Math.sign(delta) !== pan.sign) samples.splice(0, samples.length - 1);
    pan.sign = Math.sign(delta);
    if (now === previous.at) previous.position = position;
    else samples.push({at: now, position});
    while (samples.length > 1 && samples[0].at < now - horizon) samples.shift();
  }

  function release(pan) {
    const now = frames.now();
    const {target, samples} = pan;
    const last = samples[samples.length-1];
    if (now - last.at > 55 || !target.isConnected) return;
    const dt = now - samples[0].at;
    if (dt < 8) return;
    const speed = (last.position - samples[0].position) / dt;
    if (Math.abs(speed) < minSpeed) return;
    const key = pan.axis === 'x' ? 'scrollLeft' : 'scrollTop';
    const position = target[key];
    if (position !== last.position || (speed < 0 ? position <= 0 : position >= limit(target, key === 'scrollLeft'))) return;
    glide = {
      target, key, position, last: now, flow: target.tree.flowRevision,
      direction: Math.max(-3, Math.min(3, speed)), frame: frames.request(advance),
    };
  }

  return {record, release, stop};
}
