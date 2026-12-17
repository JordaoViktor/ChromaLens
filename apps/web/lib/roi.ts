export const ROI_FRACTION = 0.12;
export const MAX_ROI_PIXELS = 128;

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface CropRect {
  sx: number;
  sy: number;
  size: number;
}

export interface NormalizedPoint {
  x: number;
  y: number;
}

export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function centerSquareCrop(
  sourceWidth: number,
  sourceHeight: number,
  fraction: number = ROI_FRACTION,
): CropRect {
  const minDim = Math.min(sourceWidth, sourceHeight);
  const size = Math.max(1, Math.min(minDim, Math.round(minDim * fraction)));
  return {
    sx: Math.max(0, Math.round((sourceWidth - size) / 2)),
    sy: Math.max(0, Math.round((sourceHeight - size) / 2)),
    size,
  };
}

export function centerSquareCropAt(
  sourceWidth: number,
  sourceHeight: number,
  pointX: number,
  pointY: number,
  fraction: number = ROI_FRACTION,
): CropRect {
  const minDim = Math.min(sourceWidth, sourceHeight);
  const size = Math.max(1, Math.min(minDim, Math.round(minDim * fraction)));
  const sx = Math.min(
    Math.max(0, Math.round(pointX - size / 2)),
    Math.max(0, sourceWidth - size),
  );
  const sy = Math.min(
    Math.max(0, Math.round(pointY - size / 2)),
    Math.max(0, sourceHeight - size),
  );
  return { sx, sy, size };
}

export function clampNormalizedPoint(point: NormalizedPoint): NormalizedPoint {
  return {
    x: Math.min(1, Math.max(0, point.x)),
    y: Math.min(1, Math.max(0, point.y)),
  };
}

export function normalizeClientPoint(
  previewClientRect: { left: number; top: number },
  contentRect: Rect,
  clientX: number,
  clientY: number,
  mediaWidth: number,
  mediaHeight: number,
): NormalizedPoint | null {
  if (mediaWidth <= 0 || mediaHeight <= 0 || contentRect.width <= 0 || contentRect.height <= 0) {
    return null;
  }
  const localX = clientX - previewClientRect.left;
  const localY = clientY - previewClientRect.top;
  if (
    localX < contentRect.left ||
    localX > contentRect.left + contentRect.width ||
    localY < contentRect.top ||
    localY > contentRect.top + contentRect.height
  ) {
    return null;
  }
  return {
    x: (localX - contentRect.left) / contentRect.width,
    y: (localY - contentRect.top) / contentRect.height,
  };
}

export function normalizeRectBetween(
  start: NormalizedPoint,
  end: NormalizedPoint,
): NormalizedRect {
  const a = clampNormalizedPoint(start);
  const b = clampNormalizedPoint(end);
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
}

export function computeNormalizedRectDisplayRect(
  contentRect: Rect,
  rect: NormalizedRect,
): Rect {
  return {
    left: contentRect.left + rect.x * contentRect.width,
    top: contentRect.top + rect.y * contentRect.height,
    width: rect.width * contentRect.width,
    height: rect.height * contentRect.height,
  };
}

export function computeRoiDisplayRectAt(
  contentRect: Rect,
  contentWidth: number,
  contentHeight: number,
  point: NormalizedPoint,
  fraction: number = ROI_FRACTION,
): Rect {
  if (contentRect.width <= 0 || contentRect.height <= 0 || contentWidth <= 0 || contentHeight <= 0) {
    return { left: 0, top: 0, width: 0, height: 0 };
  }
  const crop = centerSquareCropAt(
    contentWidth,
    contentHeight,
    clampNormalizedPoint(point).x * contentWidth,
    clampNormalizedPoint(point).y * contentHeight,
    fraction,
  );
  const scale = contentRect.width / contentWidth;
  return {
    left: contentRect.left + crop.sx * scale,
    top: contentRect.top + crop.sy * scale,
    width: crop.size * scale,
    height: crop.size * scale,
  };
}

export function roiTargetSize(size: number): number {
  return Math.max(1, Math.min(size, MAX_ROI_PIXELS));
}

export function computeContainedRect(
  containerWidth: number,
  containerHeight: number,
  contentWidth: number,
  contentHeight: number,
): Rect {
  if (
    containerWidth <= 0 ||
    containerHeight <= 0 ||
    contentWidth <= 0 ||
    contentHeight <= 0
  ) {
    return { left: 0, top: 0, width: 0, height: 0 };
  }
  const scale = Math.min(containerWidth / contentWidth, containerHeight / contentHeight);
  const width = contentWidth * scale;
  const height = contentHeight * scale;
  return {
    left: (containerWidth - width) / 2,
    top: (containerHeight - height) / 2,
    width,
    height,
  };
}

export function computeRoiDisplayRect(
  contentRect: Rect,
  contentWidth: number,
  contentHeight: number,
  fraction: number = ROI_FRACTION,
): Rect {
  if (contentRect.width <= 0 || contentRect.height <= 0 || contentWidth <= 0 || contentHeight <= 0) {
    return { left: 0, top: 0, width: 0, height: 0 };
  }
  const crop = centerSquareCrop(contentWidth, contentHeight, fraction);
  const scale = contentRect.width / contentWidth;
  const displaySize = crop.size * scale;
  return {
    left: contentRect.left + (contentRect.width - displaySize) / 2,
    top: contentRect.top + (contentRect.height - displaySize) / 2,
    width: displaySize,
    height: displaySize,
  };
}

export type DrawableSource = HTMLVideoElement | HTMLCanvasElement | HTMLImageElement;

export function isSourceReady(source: DrawableSource): boolean {
  if (typeof HTMLVideoElement !== "undefined" && source instanceof HTMLVideoElement) {
    return source.readyState >= 2 && source.videoWidth > 0 && source.videoHeight > 0;
  }
  if (typeof HTMLCanvasElement !== "undefined" && source instanceof HTMLCanvasElement) {
    return source.width > 0 && source.height > 0;
  }
  if (typeof HTMLImageElement !== "undefined" && source instanceof HTMLImageElement) {
    return source.complete && source.naturalWidth > 0 && source.naturalHeight > 0;
  }
  return false;
}

export function getSourceDimensions(source: DrawableSource): { width: number; height: number } {
  if (typeof HTMLVideoElement !== "undefined" && source instanceof HTMLVideoElement) {
    return { width: source.videoWidth, height: source.videoHeight };
  }
  if (typeof HTMLCanvasElement !== "undefined" && source instanceof HTMLCanvasElement) {
    return { width: source.width, height: source.height };
  }
  if (typeof HTMLImageElement !== "undefined" && source instanceof HTMLImageElement) {
    return { width: source.naturalWidth, height: source.naturalHeight };
  }
  return { width: 0, height: 0 };
}

export function drawRoiToCanvas(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  targetCanvas: HTMLCanvasElement,
  point: NormalizedPoint | null = null,
): boolean {
  if (sourceWidth <= 0 || sourceHeight <= 0) return false;
  const crop = point
    ? centerSquareCropAt(
        sourceWidth,
        sourceHeight,
        clampNormalizedPoint(point).x * sourceWidth,
        clampNormalizedPoint(point).y * sourceHeight,
      )
    : centerSquareCrop(sourceWidth, sourceHeight);
  const target = roiTargetSize(crop.size);
  if (targetCanvas.width !== target) targetCanvas.width = target;
  if (targetCanvas.height !== target) targetCanvas.height = target;
  const context = targetCanvas.getContext("2d");
  if (!context) return false;
  context.imageSmoothingEnabled = true;
  context.drawImage(source, crop.sx, crop.sy, crop.size, crop.size, 0, 0, target, target);
  return true;
}

export async function captureRoiBlob(
  source: DrawableSource,
  point: NormalizedPoint | null = null,
): Promise<Blob | null> {
  if (!isSourceReady(source)) return null;
  const { width, height } = getSourceDimensions(source);
  const canvas = document.createElement("canvas");
  if (!drawRoiToCanvas(source, width, height, canvas, point)) return null;
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}

export const MAX_PALETTE_FRAME_DIMENSION = 256;

export async function captureFrameBlob(
  source: DrawableSource,
  maxDimension: number = MAX_PALETTE_FRAME_DIMENSION,
): Promise<Blob | null> {
  if (!isSourceReady(source)) return null;
  const { width, height } = getSourceDimensions(source);
  if (width <= 0 || height <= 0) return null;
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.imageSmoothingEnabled = true;
  context.drawImage(source, 0, 0, targetWidth, targetHeight);
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.92);
  });
}

export interface UploadedImage {
  url: string;
  source: HTMLCanvasElement;
  width: number;
  height: number;
}

const MAX_UPLOAD_PREVIEW_DIMENSION = 1600;

async function decodeOriented(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return bitmap;
    } catch {
      // Fall through to the image element path below.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Could not load image."));
    });
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function loadOrientedImage(file: File): Promise<UploadedImage> {
  const decoded = await decodeOriented(file);
  const rawWidth =
    decoded instanceof HTMLImageElement ? decoded.naturalWidth : decoded.width;
  const rawHeight =
    decoded instanceof HTMLImageElement ? decoded.naturalHeight : decoded.height;
  if (!rawWidth || !rawHeight) {
    if ("close" in decoded && typeof decoded.close === "function") decoded.close();
    throw new Error("Image has no dimensions.");
  }
  const scale = Math.min(1, MAX_UPLOAD_PREVIEW_DIMENSION / Math.max(rawWidth, rawHeight));
  const width = Math.max(1, Math.round(rawWidth * scale));
  const height = Math.max(1, Math.round(rawHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable.");
  context.drawImage(decoded, 0, 0, width, height);
  if ("close" in decoded && typeof decoded.close === "function") decoded.close();
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((result) => resolve(result), "image/png");
  });
  if (!blob) throw new Error("Could not prepare image.");
  return { url: URL.createObjectURL(blob), source: canvas, width, height };
}
