export interface CompressImageOptions {
  maxSide?: number;
  quality?: number;
  signal?: AbortSignal;
}

export function isValidImageSrc(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

interface WorkerResponse {
  id: number;
  dataUrl?: string;
  error?: string;
}

const COMPRESS_WORKER_SOURCE = `
self.onmessage = async function (event) {
  var data = event.data;
  var id = data.id;
  var file = data.file;
  var maxSide = data.maxSide;
  var quality = data.quality;

  try {
    var bitmap = await createImageBitmap(file);
    var width = Math.max(1, bitmap.width);
    var height = Math.max(1, bitmap.height);
    var scale = Math.min(1, maxSide / Math.max(1, width, height));
    var targetWidth = Math.max(1, Math.round(width * scale));
    var targetHeight = Math.max(1, Math.round(height * scale));

    var canvas = new OffscreenCanvas(targetWidth, targetHeight);
    var ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) {
      bitmap.close();
      throw new Error("OffscreenCanvas 2D context unavailable");
    }

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
    bitmap.close();

    var blob = await canvas.convertToBlob({
      type: "image/jpeg",
      quality: quality,
    });

    var dataUrl;
    if (typeof FileReaderSync !== "undefined") {
      dataUrl = new FileReaderSync().readAsDataURL(blob);
    } else {
      dataUrl = await new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onerror = function () {
          reject(new Error("Blob read failed"));
        };
        reader.onload = function () {
          resolve(typeof reader.result === "string" ? reader.result : "");
        };
        reader.readAsDataURL(blob);
      });
    }

    if (!dataUrl) {
      throw new Error("Empty image data URL");
    }
    self.postMessage({ id: id, dataUrl: dataUrl });
  } catch (err) {
    self.postMessage({
      id: id,
      error: err instanceof Error ? err.message : "Worker compression failed",
    });
  }
};
`;

let sharedWorker: Worker | null = null;
let sharedWorkerFailed = false;
let nextJobId = 1;
const pendingJobs = new Map<
  number,
  { resolve: (url: string) => void; reject: (err: Error) => void }
>();

function resetSharedWorker(reason: string): void {
  if (sharedWorker) {
    sharedWorker.terminate();
    sharedWorker = null;
  }
  sharedWorkerFailed = true;
  for (const job of pendingJobs.values()) {
    job.reject(new Error(reason));
  }
  pendingJobs.clear();
}

function getSharedWorker(): Worker | null {
  if (
    sharedWorkerFailed ||
    typeof window === "undefined" ||
    typeof Worker === "undefined" ||
    typeof OffscreenCanvas === "undefined"
  ) {
    return null;
  }
  if (sharedWorker) return sharedWorker;

  try {
    const scriptBlob = new Blob([COMPRESS_WORKER_SOURCE], {
      type: "text/javascript",
    });
    const workerUrl = URL.createObjectURL(scriptBlob);
    const worker = new Worker(workerUrl);
    URL.revokeObjectURL(workerUrl);

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const { id, dataUrl, error } = event.data;
      const pending = pendingJobs.get(id);
      if (!pending) return;
      pendingJobs.delete(id);
      if (dataUrl) {
        pending.resolve(dataUrl);
      } else {
        pending.reject(new Error(error || "이미지 압축에 실패했습니다."));
      }
    };

    worker.onerror = () => {
      resetSharedWorker("이미지 압축 워커 오류가 발생했습니다.");
    };

    sharedWorker = worker;
    return worker;
  } catch {
    sharedWorkerFailed = true;
    return null;
  }
}

function compressWithWorker(
  file: File,
  maxSide: number,
  quality: number,
  signal?: AbortSignal,
): Promise<string> {
  const worker = getSharedWorker();
  if (!worker) {
    return Promise.reject(new Error("Web Worker unsupported"));
  }

  return new Promise<string>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("Aborted"));
      return;
    }

    const id = nextJobId++;
    const onAbort = () => {
      pendingJobs.delete(id);
      reject(new Error("Aborted"));
    };

    signal?.addEventListener("abort", onAbort, { once: true });
    pendingJobs.set(id, {
      resolve: (url) => {
        signal?.removeEventListener("abort", onAbort);
        resolve(url);
      },
      reject: (err) => {
        signal?.removeEventListener("abort", onAbort);
        reject(err);
      },
    });

    worker.postMessage({ id, file, maxSide, quality });
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("이미지 데이터를 읽을 수 없습니다."));
    reader.onload = () => {
      if (typeof reader.result === "string" && reader.result) {
        resolve(reader.result);
      } else {
        reject(new Error("이미지 데이터가 비어 있습니다."));
      }
    };
    reader.readAsDataURL(blob);
  });
}

function encodeCanvasAsJpegDataUrl(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<string> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          try {
            resolve(canvas.toDataURL("image/jpeg", quality));
          } catch (err) {
            reject(err);
          }
          return;
        }
        void blobToDataUrl(blob).then(resolve, reject);
      },
      "image/jpeg",
      quality,
    );
  });
}

function drawSourceResized(
  source: ImageBitmap | HTMLImageElement,
  srcWidth: number,
  srcHeight: number,
  maxSide: number,
  quality: number,
): Promise<string> {
  const scale = Math.min(1, maxSide / Math.max(1, srcWidth, srcHeight));
  const width = Math.max(1, Math.round(srcWidth * scale));
  const height = Math.max(1, Math.round(srcHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) {
    return Promise.reject(new Error("캔버스 컨텍스트를 생성할 수 없습니다."));
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  return encodeCanvasAsJpegDataUrl(canvas, quality);
}

/**
 * Decodes and downscales an image file into a JPEG data URL.
 * Runs inside an off-main-thread Web Worker (`OffscreenCanvas` + `createImageBitmap`)
 * when available so the main UI thread never freezes while processing large photos.
 */
export async function readFileAsCompressedDataUrl(
  file: File,
  options: CompressImageOptions = {},
): Promise<string> {
  if (file.type && !file.type.startsWith("image/")) {
    throw new Error("이미지 파일만 첨부할 수 있습니다.");
  }

  const maxSide = options.maxSide ?? 960;
  const quality = options.quality ?? 0.82;

  try {
    return await compressWithWorker(file, maxSide, quality, options.signal);
  } catch (err) {
    if (options.signal?.aborted) {
      throw err;
    }
    // Fall back to main-thread decoding if Web Worker / OffscreenCanvas is unavailable
  }

  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      try {
        return await drawSourceResized(
          bitmap,
          bitmap.width,
          bitmap.height,
          maxSide,
          quality,
        );
      } finally {
        bitmap.close();
      }
    } catch {
      // Fall back to ObjectURL + HTMLImageElement below
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("이미지를 불러올 수 없습니다."));
      el.src = objectUrl;
    });
    return await drawSourceResized(img, img.width, img.height, maxSide, quality);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
