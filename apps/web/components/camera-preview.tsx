"use client";

import { Camera, ImageOff, Play, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import type { CameraError, CameraStatus } from "@/hooks/use-camera";
import type { SamplerPhase } from "@/hooks/use-color-sampler";
import {
  computeContainedRect,
  computeRoiDisplayRect,
  type UploadedImage,
} from "@/lib/roi";

interface CameraPreviewProps {
  mode: "camera" | "image";
  videoRef: React.RefObject<HTMLVideoElement | null>;
  upload: UploadedImage | null;
  cameraStatus: CameraStatus;
  cameraError: CameraError | null;
  phase: SamplerPhase;
  onEnable: () => void;
  enableLabel?: string;
}

interface Size {
  width: number;
  height: number;
}

export function CameraPreview({
  mode,
  videoRef,
  upload,
  cameraStatus,
  cameraError,
  phase,
  onEnable,
  enableLabel = "Enable camera",
}: CameraPreviewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerSize, setContainerSize] = useState<Size>({ width: 0, height: 0 });
  const [videoSize, setVideoSize] = useState<Size>({ width: 0, height: 0 });

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const update = () => {
      const rect = element.getBoundingClientRect();
      setContainerSize({ width: rect.width, height: rect.height });
    };
    update();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (mode !== "camera") return;
    const video = videoRef.current;
    if (!video) return;
    const update = () => {
      setVideoSize({ width: video.videoWidth, height: video.videoHeight });
    };
    update();
    video.addEventListener("loadedmetadata", update);
    video.addEventListener("loadeddata", update);
    video.addEventListener("resize", update);
    video.addEventListener("playing", update);
    const timer = setInterval(update, 400);
    return () => {
      video.removeEventListener("loadedmetadata", update);
      video.removeEventListener("loadeddata", update);
      video.removeEventListener("resize", update);
      video.removeEventListener("playing", update);
      clearInterval(timer);
    };
  }, [mode, videoRef, cameraStatus]);

  const mediaSize = useMemo<Size>(() => {
    if (mode === "image" && upload) {
      return { width: upload.width, height: upload.height };
    }
    return videoSize;
  }, [mode, upload, videoSize]);

  const contentRect = useMemo(
    () => computeContainedRect(containerSize.width, containerSize.height, mediaSize.width, mediaSize.height),
    [containerSize, mediaSize],
  );
  const roiRect = useMemo(
    () => computeRoiDisplayRect(contentRect, mediaSize.width, mediaSize.height),
    [contentRect, mediaSize],
  );

  const showMedia = mode === "image" ? Boolean(upload) : cameraStatus === "ready" && mediaSize.width > 0;
  const showPlaceholder = !showMedia;

  let placeholderTitle = "Point your camera at a surface";
  let placeholderBody =
    "Place the surface you want to measure inside the centered square. ChromaLens reads that patch, not the whole scene.";
  let placeholderButton: string | null = enableLabel;

  if (mode === "camera" && cameraStatus === "requesting") {
    placeholderTitle = "Waiting for camera permission";
    placeholderBody = "Approve the browser prompt to start the preview. Microphone access is never requested.";
    placeholderButton = null;
  } else if (mode === "camera" && cameraStatus === "error" && cameraError) {
    placeholderTitle = "Camera unavailable";
    placeholderBody = cameraError.message;
    placeholderButton = "Try again";
  } else if (mode === "image" && !upload) {
    placeholderTitle = "Loading image";
    placeholderBody = "Preparing the image for sampling.";
    placeholderButton = null;
  }

  const badge =
    phase === "frozen"
      ? "Frozen"
      : phase === "paused"
        ? "Paused"
        : mode === "image"
          ? "Image"
          : "Live";

  return (
    <div
      ref={containerRef}
      className="relative aspect-video w-full overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 shadow-sm md:aspect-[4/3]"
      data-testid="preview"
    >
      <video
        ref={videoRef}
        className={`h-full w-full object-contain ${mode === "camera" ? "block" : "hidden"}`}
        playsInline
        muted
        autoPlay
        aria-label="Live camera preview"
      />
      {mode === "image" && upload ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={upload.url}
          alt="Uploaded image preview"
          className="h-full w-full object-contain"
          data-testid="uploaded-preview"
        />
      ) : null}

      {showMedia && roiRect.width > 0 ? (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute"
            style={{
              left: `${contentRect.left}px`,
              top: `${contentRect.top}px`,
              width: `${contentRect.width}px`,
              height: `${contentRect.height}px`,
              boxShadow: "0 0 0 9999px rgba(15, 23, 42, 0.42)",
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute rounded-sm border-2 border-white"
            style={{
              left: `${roiRect.left}px`,
              top: `${roiRect.top}px`,
              width: `${roiRect.width}px`,
              height: `${roiRect.height}px`,
              boxShadow: "0 0 0 1px rgba(15, 23, 42, 0.7)",
            }}
            data-testid="reticle"
          >
            <span className="absolute left-1/2 top-1/2 h-px w-2 -translate-x-1/2 -translate-y-1/2 bg-white/80" />
            <span className="absolute left-1/2 top-1/2 h-2 w-px -translate-x-1/2 -translate-y-1/2 bg-white/80" />
          </div>
          <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-slate-950/75 px-2.5 py-1 text-xs font-medium text-white">
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${
                phase === "frozen" ? "bg-sky-300" : phase === "error" ? "bg-amber-300" : "bg-emerald-400"
              }`}
            />
            {badge}
          </span>
          <span className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-slate-950/70 px-2.5 py-1 text-xs text-slate-100">
            Sampling the center square
          </span>
        </>
      ) : null}

      {showPlaceholder ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-800 text-slate-200">
            {cameraStatus === "error" ? (
              <ImageOff aria-hidden="true" className="h-6 w-6" />
            ) : cameraStatus === "requesting" ? (
              <RefreshCw aria-hidden="true" className="h-6 w-6 animate-spin-slow" />
            ) : (
              <Camera aria-hidden="true" className="h-6 w-6" />
            )}
          </div>
          <div className="max-w-md space-y-1.5">
            <h2 className="text-lg font-semibold text-white">{placeholderTitle}</h2>
            <p className="text-sm leading-relaxed text-slate-300">{placeholderBody}</p>
          </div>
          {placeholderButton ? (
            <button
              type="button"
              onClick={onEnable}
              disabled={cameraStatus === "requesting"}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Play aria-hidden="true" className="h-4 w-4" />
              {placeholderButton}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
