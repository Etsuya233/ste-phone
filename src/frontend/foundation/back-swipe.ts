// Distances are in logical phone pixels and velocity is signed, in px/ms.
// A deliberate reversal cancels even a long drag.
export function shouldReturn(distance: number, width: number, velocity: number) {
  return velocity > -0.4 && (distance >= width * 0.38 || (distance >= 32 && velocity >= 0.55));
}
