// Keep the parameter order of tools/ocr/train.py (PyTorch NCHW cross-correlation).
// Workspaces are private to one scanner worker, reused between cells.
export function createClassifier(weights: Float32Array) {
  let offset = 0;
  const take = (n: number) => weights.subarray(offset, (offset += n));
  function convolution(inputs: number, outputs: number, side: number, pool: boolean) {
    const w = take(outputs * inputs * 9);
    const bias = take(outputs);
    const stride = side + 2;
    const padded = new Float32Array(stride * stride * inputs);
    const plane = new Float32Array(side * side);
    const planeOut = pool ? plane.length / 4 : plane.length;
    const out = new Float32Array(outputs * planeOut);
    return (input: Float32Array) => {
      for (let c = 0; c < inputs; c++) {
        for (let r = 0; r < side; r++) {
          const start = c * plane.length + r * side;
          padded.set(input.subarray(start, start + side), (c * stride + r + 1) * stride + 1);
        }
      }
      for (let o = 0; o < outputs; o++) {
        plane.fill(bias[o]);
        for (let c = 0; c < inputs; c++) {
          const k = (o * inputs + c) * 9;
          let p = c * stride * stride;
          for (let j = 0; j < plane.length; j += side, p += 2) {
            for (let i = j; i < j + side; i++, p++) {
              const q = p + stride,
                r = q + stride;
              plane[i] +=
                padded[p] * w[k] +
                padded[p + 1] * w[k + 1] +
                padded[p + 2] * w[k + 2] +
                padded[q] * w[k + 3] +
                padded[q + 1] * w[k + 4] +
                padded[q + 2] * w[k + 5] +
                padded[r] * w[k + 6] +
                padded[r + 1] * w[k + 7] +
                padded[r + 2] * w[k + 8];
            }
          }
        }
        let pixel = o * planeOut;
        if (pool) {
          for (let y = 0; y < plane.length; y += 2 * side) {
            for (let x = y; x < y + side; x += 2)
              out[pixel++] = Math.max(
                0,
                plane[x],
                plane[x + 1],
                plane[x + side],
                plane[x + side + 1],
              );
          }
        } else for (let i = 0; i < plane.length; i++) out[pixel++] = Math.max(0, plane[i]);
      }
      return out;
    };
  }
  function linear(inputs: number, outputs: number, relu: boolean) {
    const w = take(inputs * outputs);
    const bias = take(outputs);
    const out = new Float32Array(outputs);
    return (input: Float32Array) => {
      for (let i = 0; i < outputs; i++) {
        let sum = bias[i];
        for (let j = 0; j < inputs; j++) sum += input[j] * w[i * inputs + j];
        out[i] = relu ? Math.max(0, sum) : sum;
      }
      return out;
    };
  }
  const first = convolution(1, 12, 28, true);
  const second = convolution(12, 20, 14, true);
  const third = convolution(20, 24, 7, false);
  const hidden = linear(24 * 7 * 7, 40, true);
  const output = linear(40, 10, false);
  if (offset !== weights.length || !weights.every(Number.isFinite))
    throw new Error("數字模型不完整，請重新載入");
  return (pixels: Float32Array) => {
    if (pixels.length !== 28 * 28) throw new Error("數字格影像尺寸不符");
    const scores = output(hidden(third(second(first(pixels)))));
    const max = Math.max(...scores);
    const digit = scores.indexOf(max);
    // A softened margin for triage, never an estimate of field accuracy.
    const confidence = 1 / scores.reduce((sum, value) => sum + Math.exp((value - max) / 1.5), 0);
    return { digit, confidence };
  };
}
