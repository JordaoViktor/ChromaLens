"use client";

import { Aperture, ExternalLink, Github, ShieldCheck, Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { CameraPreview } from "@/components/camera-preview";
import { ColorReadout } from "@/components/color-readout";
import { Controls } from "@/components/controls";
import { DominantPalette } from "@/components/dominant-palette";
import { ReferenceTools } from "@/components/reference-tools";
import { SavedPalette } from "@/components/saved-palette";
import { useCamera } from "@/hooks/use-camera";
import { useColorSampler } from "@/hooks/use-color-sampler";
import { usePaletteAnalyzer } from "@/hooks/use-palette-analyzer";
import { useSavedColors } from "@/hooks/use-saved-colors";
import {
  applyWhiteBalanceToResult,
  loadGrayReference,
  persistGrayReference,
  rgbToHex,
  type AnalysisResult,
  type GrayReference,
} from "@/lib/color";
import { analyzeRoi } from "@/lib/api";
import { analyzeRoiOnDevice } from "@/lib/on-device";
import {
  captureFrameBlob,
  captureRoiBlob,
  loadOrientedImage,
  type NormalizedPoint,
  type NormalizedRect,
  type UploadedImage,
} from "@/lib/roi";

const REPO_URL = "https://github.com/JordaoViktor/ChromaLens";

function getLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export default function HomePage() {
  const camera = useCamera();
  const savedColors = useSavedColors();
  const [mode, setMode] = useState<"camera" | "image">("camera");
  const [upload, setUpload] = useState<UploadedImage | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [sampleMode, setSampleMode] = useState<"center" | "tap">("center");
  const [tapPoint, setTapPoint] = useState<NormalizedPoint | null>(null);
  const [reference, setReference] = useState<GrayReference | null>(null);
  const [pinned, setPinned] = useState<AnalysisResult | null>(null);
  const [paletteK, setPaletteK] = useState(3);
  const [engine, setEngine] = useState<"api" | "ondevice">("api");
  const [selectingForeground, setSelectingForeground] = useState(false);
  const [foregroundRect, setForegroundRect] = useState<NormalizedRect | null>(null);
  const uploadRef = useRef<UploadedImage | null>(null);
  uploadRef.current = upload;

  const { videoRef } = camera;

  const capture = useCallback(async (): Promise<Blob | null> => {
    const point = sampleMode === "tap" ? tapPoint : null;
    if (mode === "image") {
      if (!upload) return null;
      return captureRoiBlob(upload.source, point);
    }
    const video = videoRef.current;
    if (!video) return null;
    return captureRoiBlob(video, point);
  }, [mode, sampleMode, tapPoint, upload, videoRef]);

  const active = mode === "image" ? Boolean(upload) : camera.status === "ready";
  const sourceKey =
    mode === "image" ? `image:${upload?.url ?? "none"}` : `camera:${camera.sessionId}`;
  const pointKey =
    sampleMode === "tap" && tapPoint
      ? `${tapPoint.x.toFixed(4)},${tapPoint.y.toFixed(4)}`
      : "center";
  const sessionKey = `${sourceKey}:${pointKey}:${engine}`;

  const analyzeImage = useCallback(
    (image: Blob, signal?: AbortSignal) =>
      engine === "ondevice"
        ? analyzeRoiOnDevice(image, signal)
        : analyzeRoi(image, { signal }),
    [engine],
  );

  const sampler = useColorSampler({
    capture,
    active,
    sessionKey,
    analyze: analyzeImage,
  });
  const displayedResult = useMemo(
    () =>
      sampler.result ? applyWhiteBalanceToResult(sampler.result, reference) : null,
    [sampler.result, reference],
  );
  const currentHex = displayedResult?.hex ?? null;
  const isSaved = currentHex
    ? savedColors.colors.some((entry) => entry.hex === currentHex)
    : false;
  const savedHexes = useMemo(
    () => new Set(savedColors.colors.map((entry) => entry.hex)),
    [savedColors.colors],
  );

  const captureFrame = useCallback(async (): Promise<Blob | null> => {
    if (mode === "image") {
      if (!upload) return null;
      return captureFrameBlob(upload.source);
    }
    const video = videoRef.current;
    if (!video) return null;
    return captureFrameBlob(video);
  }, [mode, upload, videoRef]);

  const palette = usePaletteAnalyzer({
    captureFrame,
    sessionKey: sourceKey,
  });

  useEffect(() => {
    setReference(loadGrayReference(getLocalStorage()));
  }, []);

  useEffect(() => {
    setTapPoint(null);
    setSelectingForeground(false);
    setForegroundRect(null);
  }, [sourceKey]);

  useEffect(() => {
    return () => {
      if (uploadRef.current) URL.revokeObjectURL(uploadRef.current.url);
    };
  }, []);

  const handleEnable = useCallback(() => {
    if (mode !== "camera") {
      setMode("camera");
    }
    void camera.start();
  }, [camera, mode]);

  const handleFileSelected = useCallback(
    async (file: File) => {
      setUploadError(null);
      if (!["image/png", "image/jpeg"].includes(file.type)) {
        setUploadError("Only PNG and JPEG images are supported.");
        return;
      }
      camera.stop();
      setUploading(true);
      try {
        const next = await loadOrientedImage(file);
        const previous = uploadRef.current;
        if (previous) URL.revokeObjectURL(previous.url);
        setUpload(next);
        setMode("image");
      } catch {
        setUploadError("Could not read that image. Try a different PNG or JPEG file.");
      } finally {
        setUploading(false);
      }
    },
    [camera],
  );

  const handleUseCamera = useCallback(() => {
    const previous = uploadRef.current;
    if (previous) URL.revokeObjectURL(previous.url);
    setUpload(null);
    setMode("camera");
    setUploadError(null);
  }, []);

  const handleSave = useCallback(() => {
    if (!displayedResult) return;
    savedColors.save(displayedResult);
  }, [displayedResult, savedColors]);

  const handleSampleModeChange = useCallback((nextMode: "center" | "tap") => {
    setSampleMode(nextMode);
    if (nextMode === "center") setTapPoint(null);
  }, []);

  const handleEngineChange = useCallback((nextEngine: "api" | "ondevice") => {
    setEngine(nextEngine);
    palette.clear();
    setSelectingForeground(false);
    setForegroundRect(null);
  }, [palette]);

  const handlePickPoint = useCallback((point: NormalizedPoint) => {
    setTapPoint(point);
  }, []);

  const handleSetReference = useCallback(() => {
    const source = sampler.rawResult ?? sampler.result;
    if (!source) return;
    const next: GrayReference = {
      hex: rgbToHex(source.rgb),
      rgb: { ...source.rgb },
    };
    setReference(next);
    persistGrayReference(getLocalStorage(), next);
  }, [sampler.rawResult, sampler.result]);

  const handleClearReference = useCallback(() => {
    setReference(null);
    persistGrayReference(getLocalStorage(), null);
  }, []);

  const handlePin = useCallback(() => {
    if (displayedResult) setPinned(displayedResult);
  }, [displayedResult]);

  const handleToggleSelecting = useCallback(() => {
    setSelectingForeground((value) => !value);
  }, []);

  const handleSelectionChange = useCallback((rect: NormalizedRect | null) => {
    setForegroundRect(rect);
    setSelectingForeground(false);
  }, []);

  const handleClearSelection = useCallback(() => {
    setForegroundRect(null);
    setSelectingForeground(false);
  }, []);

  const handleExtractPalette = useCallback(() => {
    void palette.analyze({ k: paletteK });
  }, [palette, paletteK]);

  const handleExtractForeground = useCallback(() => {
    if (!foregroundRect) return;
    void palette.analyze({ k: paletteK, foreground: true, rect: foregroundRect });
  }, [foregroundRect, palette, paletteK]);

  const handleSavePaletteColor = useCallback(
    (color: {
      hex: string;
      rgb: { r: number; g: number; b: number };
      hsl: { h: number; s: number; l: number };
    }) => {
      savedColors.save(color);
    },
    [savedColors],
  );

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#050816] text-slate-100">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(56,189,248,0.16),transparent_55%),radial-gradient(ellipse_at_top_right,rgba(192,38,211,0.14),transparent_50%),radial-gradient(ellipse_at_bottom,rgba(99,102,241,0.12),transparent_55%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.035] [background-image:linear-gradient(to_right,white_1px,transparent_1px),linear-gradient(to_bottom,white_1px,transparent_1px)] [background-size:56px_56px]"
      />

      <div className="relative mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-400 via-indigo-500 to-fuchsia-500 text-white shadow-lg shadow-indigo-950/60">
              <Aperture aria-hidden="true" className="h-6 w-6" />
            </span>
            <div>
              <p className="text-2xl font-bold tracking-tight text-white">ChromaLens</p>
              <p className="flex items-center gap-1.5 text-xs text-slate-400">
                <Sparkles aria-hidden="true" className="h-3.5 w-3.5 text-sky-300" />
                Live color picker from your camera
              </p>
            </div>
          </div>
          <nav
            aria-label="Page links"
            className="flex items-center gap-2 text-sm font-medium text-slate-300"
          >
            <a
              href="#about"
              className="rounded-lg px-3 py-2 transition hover:bg-white/5 hover:text-white"
            >
              About
            </a>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 transition hover:bg-white/10 hover:text-white"
            >
              <Github aria-hidden="true" className="h-4 w-4" />
              GitHub
              <ExternalLink aria-hidden="true" className="h-3 w-3 text-slate-500" />
            </a>
          </nav>
        </header>

        <main className="flex flex-1 flex-col gap-6">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:items-start">
            <div className="flex flex-col gap-4">
              <div className="relative">
                {displayedResult ? (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-3 rounded-[2rem] opacity-25 blur-3xl transition-colors duration-500"
                    style={{ backgroundColor: displayedResult.hex }}
                  />
                ) : null}
                <div className="relative">
                  <CameraPreview
                    mode={mode}
                    videoRef={videoRef}
                    upload={upload}
                    cameraStatus={camera.status}
                    cameraError={camera.error}
                    phase={sampler.phase}
                    onEnable={handleEnable}
                    samplePoint={sampleMode === "tap" ? tapPoint : null}
                    tapMode={sampleMode === "tap"}
                    onPickPoint={handlePickPoint}
                    selectingRect={selectingForeground}
                    selectionRect={foregroundRect}
                    onSelectionChange={handleSelectionChange}
                  />
                </div>
              </div>
              {uploadError ? (
                <p
                  role="alert"
                  className="rounded-xl border border-rose-300/25 bg-rose-500/10 px-3 py-2 text-sm text-rose-100"
                >
                  {uploadError}
                </p>
              ) : null}
              <Controls
                mode={mode}
                cameraReady={camera.status === "ready"}
                requesting={camera.status === "requesting"}
                canSwitch={camera.canSwitch}
                facingMode={camera.facingMode}
                frozen={sampler.frozen}
                hasResult={Boolean(displayedResult)}
                uploading={uploading}
                sampleMode={sampleMode}
                onSampleModeChange={handleSampleModeChange}
                engine={engine}
                onEngineChange={handleEngineChange}
                onSwitch={() => void camera.switchCamera()}
                onStop={camera.stop}
                onFreeze={sampler.freeze}
                onResume={sampler.resume}
                onFileSelected={(file) => void handleFileSelected(file)}
                onUseCamera={handleUseCamera}
              />
            </div>

            <div className="flex flex-col gap-5">
              <ColorReadout
                result={displayedResult}
                stability={sampler.stability}
                phase={sampler.phase}
                error={sampler.error}
                saved={isSaved}
                onSave={handleSave}
              />
              <ReferenceTools
                result={displayedResult}
                reference={reference}
                onSetReference={handleSetReference}
                onClearReference={handleClearReference}
                pinned={pinned}
                onPin={handlePin}
                onClearPin={() => setPinned(null)}
              />
            </div>
          </div>

          <DominantPalette
            active={active && engine === "api"}
            requiresApi={engine === "ondevice"}
            result={palette.result}
            loading={palette.loading}
            error={palette.error}
            k={paletteK}
            onKChange={setPaletteK}
            onAnalyze={handleExtractPalette}
            selecting={selectingForeground}
            onToggleSelecting={handleToggleSelecting}
            selectionRect={foregroundRect}
            onClearSelection={handleClearSelection}
            onExtractForeground={handleExtractForeground}
            savedHexes={savedHexes}
            onSaveColor={handleSavePaletteColor}
          />

          <SavedPalette
            colors={savedColors.colors}
            hydrated={savedColors.hydrated}
            onRemove={savedColors.remove}
            onClear={savedColors.clear}
          />

          <section
            id="about"
            className="grid grid-cols-1 gap-5 rounded-3xl border border-white/10 bg-white/[0.035] p-5 text-sm leading-relaxed text-slate-300 shadow-2xl shadow-black/20 backdrop-blur-xl sm:p-6 md:grid-cols-2"
          >
            <div>
              <h2 className="mb-2 flex items-center gap-2 text-base font-semibold text-white">
                <ShieldCheck aria-hidden="true" className="h-4 w-4 text-sky-300" />
                Lighting and accuracy
              </h2>
              <p>
                The HEX value is an estimate from camera pixels, not a certified measurement of
                the physical material. Lighting, automatic white balance, exposure, reflections
                and device processing change the result. For steadier readings, use diffuse
                neutral light, avoid glare, shadows and flash, and keep the same angle and
                distance.
              </p>
            </div>
            <div>
              <h2 className="mb-2 flex items-center gap-2 text-base font-semibold text-white">
                <Sparkles aria-hidden="true" className="h-4 w-4 text-fuchsia-300" />
                Local-first by design
              </h2>
              <p>
                Cropped samples are sent only to your own analysis service and are never stored.
                Saved colors and the gray reference live in this browser&apos;s localStorage as
                color values only — never photos — and can be exported as JSON or CSS variables.
                Camera access and clipboard copy require a secure context (HTTPS or localhost).
              </p>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
