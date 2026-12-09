// Unit-mass spring, advanced in four substeps per frame.
export function stepSpring(position, velocity, target, k, damping, dt) {
  for (let n = 0; n < 4; n++) {
    velocity += (-k * (position - target) - damping * velocity) * dt / 4;
    position += velocity * dt / 4;
  }
  return [position, velocity];
}
