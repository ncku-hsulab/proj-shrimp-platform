import type { PageScan } from "../schema";
import { scan } from "./scan";

export type Reply = { result: PageScan } | { problem: string };

// One page per dedicated worker. Termination interrupts even synchronous WASM
// and convolution loops without leaving a partially read page in the UI.
const worker = self as unknown as {
  onmessage: (event: MessageEvent<ImageData>) => void;
  postMessage: (response: Reply) => void;
};
worker.onmessage = ({ data }) => {
  void scan(data).then(
    (result) => worker.postMessage({ result }),
    (error: unknown) =>
      worker.postMessage({ problem: error instanceof Error ? error.message : "無法讀取這張紙單" }),
  );
};
