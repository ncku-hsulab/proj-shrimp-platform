import type { OrthographicCamera } from "three";
import { origin, type Projection } from "../projection";

// An explicit basis stays well-defined when looking straight down, where
// the default up vector is parallel to the sight line.
export function aim(camera: OrthographicCamera, { pitch, yaw, width, height }: Projection) {
  camera.left = -width / 2;
  camera.right = width / 2;
  camera.top = height / 2;
  camera.bottom = -height / 2;
  camera.rotation.set(-pitch, yaw, 0, "YXZ");
  camera.position.set(0, 0, 3000).applyQuaternion(camera.quaternion);
  camera.position.y += origin.z;
  camera.updateProjectionMatrix();
}
