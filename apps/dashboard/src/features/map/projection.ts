// Orthographic camera and the DOM hit targets share an exact projection, so
// text, keyboard focus, zooming and WebGL all work in one coordinate space.
export const frame = { width: 2100, height: 1260 };
export const yaw = (14 * Math.PI) / 180;
export const pitch = (45 * Math.PI) / 180;
export const origin = { x: 900, y: 714, z: 13 };
const c = Math.cos(yaw),
  s = Math.sin(yaw),
  t = Math.sin(pitch),
  u = Math.cos(pitch);
export function project(x: number, y: number, z = 0) {
  const dx = x - origin.x,
    dy = y - origin.y;
  return {
    x: frame.width / 2 + c * dx - s * dy,
    y: frame.height / 2 + t * (s * dx + c * dy) - u * (z - origin.z),
  };
}
export const basis = `matrix(${c} ${t * s} ${-s} ${t * c} 0 0)`;
export const floorTransform = `translate(${project(0, 0).x} ${project(0, 0).y}) ${basis}`;
