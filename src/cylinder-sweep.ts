import type { Vec3 } from "./model";

function clip(polygon: Vec3[], axis: number, limit: number, sign: number) {
  const result: Vec3[] = [];
  let a = polygon[polygon.length - 1];
  for (const b of polygon) {
    const inside = sign * (b[axis] - limit) >= 0;
    if ((sign * (a[axis] - limit) >= 0) !== inside) {
      const t = (limit - a[axis]) / (b[axis] - a[axis]);
      result.push([a[0]+t*(b[0]-a[0]), a[1]+t*(b[1]-a[1]), a[2]+t*(b[2]-a[2])]);
    }
    if (inside) result.push(b);
    a = b;
  }
  return result;
}

// In the plane normal to the can axis, each swept segment is a rectangle
// capped by two disks. Clip each triangle to the axial interval before projection.
export function crossesCylinder(mesh: { pos: Float64Array; idx: Uint32Array }, start: Vec3, end: Vec3,
  width: number, diameter: number, tolerance: number): boolean {
  const half = width/2 - tolerance, radius = diameter/2 - tolerance;
  if (half <= 0 || radius <= 0 || start[1] !== end[1]) throw new Error("Invalid cylinder sweep");
  const dx = end[0]-start[0], dz = end[2]-start[2], length = Math.hypot(dx, dz);
  const cos = length ? dx/length : 1, sin = length ? dz/length : 0;
  const { pos, idx } = mesh;
  const point = (n: number): Vec3 => {
    const i = 3*n, x = pos[i]-start[0], z = pos[i+2]-start[2];
    return [x*cos + z*sin, pos[i+1]-start[1], z*cos - x*sin];
  };
  for (let i = 0; i < idx.length; i += 3) {
    const triangle = [point(idx[i]), point(idx[i+1]), point(idx[i+2])];
    if (triangle.every(p => p[1] <= -half) || triangle.every(p => p[1] >= half)
      || triangle.every(p => p[2] >= radius) || triangle.every(p => p[2] <= -radius)
      || triangle.every(p => p[0] <= -radius) || triangle.every(p => p[0] >= length+radius)) continue;
    const face = clip(clip(triangle, 1, -half, 1), 1, half, -1);
    const middle = clip(clip(face, 0, 0, 1), 0, length, -1);
    if (middle.some(p => p[2] > -radius) && middle.some(p => p[2] < radius)) return true;
    // A cap centre inside the polygon was already caught by the middle test.
    for (const centre of [0, length]) {
      let a = face[face.length-1];
      for (const b of face) {
        const x = a[0]-centre, z = a[2], u = b[0]-a[0], v = b[2]-a[2];
        const t = Math.max(0, Math.min(1, -(x*u+z*v)/(u*u+v*v || 1)));
        if (Math.hypot(x+t*u,z+t*v) < radius) return true;
        a = b;
      }
    }
  }
  return false;
}
