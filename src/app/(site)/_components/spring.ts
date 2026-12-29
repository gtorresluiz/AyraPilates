/**
 * Critically damped spring (no overshoot), the motion of a reformer carriage
 * returning (design-direction: movimento). x(t) = 1 - (1 + wt) e^(-wt).
 * Returned as a CSS linear() easing for WAAPI, with a cubic fallback.
 */
export function carriageEasing(samples = 40, omega = 9): string {
  const supported =
    typeof CSS !== 'undefined' && CSS.supports('transition-timing-function', 'linear(0, 1)')
  if (!supported) return 'cubic-bezier(0.22, 0.9, 0.24, 1)'
  // Normalize so the curve reaches ~1 at t = 1.
  const end = 1 - (1 + omega) * Math.exp(-omega)
  const pts: string[] = []
  for (let i = 0; i <= samples; i++) {
    const t = i / samples
    const x = (1 - (1 + omega * t) * Math.exp(-omega * t)) / end
    pts.push(x.toFixed(4))
  }
  return `linear(${pts.join(', ')})`
}
