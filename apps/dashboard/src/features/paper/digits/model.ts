import modelUrl from "./mnist-v1.bin?url";
import { createClassifier } from "./network";

export async function loadModel() {
  const response = await fetch(modelUrl);
  if (!response.ok) throw new Error("無法載入數字辨識模型，請稍後重試");
  return createClassifier(new Float32Array(await response.arrayBuffer()));
}
