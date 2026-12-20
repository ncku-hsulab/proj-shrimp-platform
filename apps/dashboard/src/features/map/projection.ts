// The SVG, focus targets and WebGL camera share the same survey plane.
// Tilt ranges from the flat drawing (0) to the isometric view (1).
export const origin = { x: 900, y: 714, z: 13 };
export const drawing = { width: 1800, height: 1268 };

export function projection(tilt: number) {
  const yaw = (tilt * 14 * Math.PI) / 180;
  const pitch = ((2 - tilt) * Math.PI) / 4;
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const t = Math.sin(pitch),
    u = tilt === 0 ? 0 : Math.cos(pitch);
  // The rotated footprint is tallest midway through the orbit.
  const width = drawing.width + 300 * tilt;
  const height = drawing.height - 8 * tilt + 102 * Math.sin(Math.PI * tilt);
  const left = origin.x - width / 2;
  const top = origin.y - height / 2;
  const basis = `matrix(${c} ${t * s} ${-s} ${t * c} 0 0)`;
  function project(x: number, y: number, z = 0) {
    const dx = x - origin.x,
      dy = y - origin.y;
    return {
      x: origin.x + c * dx - s * dy,
      y: origin.y + t * (s * dx + c * dy) - u * (z - origin.z),
    };
  }
  function world(fx: number, fy: number, z = origin.z) {
    const x = (fx - 0.5) * width;
    const y = ((fy - 0.5) * height + u * (z - origin.z)) / t;
    return { x: origin.x + c * x + s * y, y: origin.y - s * x + c * y };
  }
  const floor = project(0, 0);
  return {
    tilt,
    yaw,
    pitch,
    width,
    height,
    top,
    left,
    project,
    world,
    basis,
    floorTransform: `translate(${floor.x} ${floor.y}) ${basis}`,
    viewBox: `${left} ${top} ${width} ${height}`,
  };
}

export type Projection = ReturnType<typeof projection>;
export const plan = projection(0);
export const relief = projection(1);
