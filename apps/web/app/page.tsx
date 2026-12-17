"use client";

import { Aperture, ExternalLink, Github, ShieldCheck, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { CameraPreview } from "@/components/camera-preview";
import { ColorReadout } from "@/components/color-readout";
import { Controls } from "@/components/controls";
import { SavedPalette } from "@/components/saved-palette";
import { useCamera } from "@/hooks/use-camera";
import { useColorSampler } from "@/hooks/use-color-sampler";
import { useSavedColors } from "@/hooks/use-saved-colors";
import { captureRoiBlob, loadOrientedImage, type UploadedImage } from "@/lib/roi";

const REPO_URL = "https://github.com/JordaoViktor/ChromaLens";

export default function HomePage() {
  const camera = useCamera();
  const savedColors = useSavedColors();
  const [mode, setMode] = useState<"camera" | "image">("camera");
  const [upload, setUpload] = useState<UploadedImage | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const uploadRef = useRef<UploadedImage | null>(null);
  uploadRef.current = upload;

  const { videoRef } = camera;

  const capture = useCallback(async (): Promise<Blob | null> => {
    if (mode === "image") {
      if (!upload) return null;
      return captureRoiBlob(upload.source);
    }
    const video = videoRef.current;
    if (!video) return null;
    return captureRoiBlob(video);
  }, [mode, upload, videoRef]);

  const active = mode === "image" ? Boolean(upload) : camera.status === "ready";
  const sessionKey =
    mode === "image" ? `image:${upload?.url ?? "none"}` : `camera:${camera.sessionId}`;

  const sampler = useColorSampler({ capture, active, sessionKey });
  const currentHex = sampler.result?.hex ?? null;
  const isSaved = currentHex
    ? savedColors.colors.some((entry) => entry.hex === currentHex)
    : false;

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
    if (!sampler.result) return;
    savedColors.save(sampler.result);
  }, [savedColors, sampler.result]);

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
                {sampler.result ? (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-3 rounded-[2rem] opacity-25 blur-3xl transition-colors duration-500"
                    style={{ backgroundColor: sampler.result.hex }}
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
                hasResult={Boolean(sampler.result)}
                uploading={uploading}
                onSwitch={() => void camera.switchCamera()}
                onStop={camera.stop}
                onFreeze={sampler.freeze}
                onResume={sampler.resume}
                onFileSelected={(file) => void handleFileSelected(file)}
                onUseCamera={handleUseCamera}
              />
            </div>

            <ColorReadout
              result={sampler.result}
              stability={sampler.stability}
              phase={sampler.phase}
              error={sampler.error}
              saved={isSaved}
              onSave={handleSave}
            />
          </div>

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
                Saved colors live in this browser&apos;s localStorage as color values only — never
                photos — and can be exported as JSON or CSS variables. Camera access and clipboard
                copy require a secure context (HTTPS or localhost).
              </p>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
