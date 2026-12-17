"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { CameraPreview } from "@/components/camera-preview";
import { ColorReadout } from "@/components/color-readout";
import { Controls } from "@/components/controls";
import { useCamera } from "@/hooks/use-camera";
import { useColorSampler } from "@/hooks/use-color-sampler";
import { captureRoiBlob, loadOrientedImage, type UploadedImage } from "@/lib/roi";

export default function HomePage() {
  const camera = useCamera();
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
  const sessionKey = mode === "image" ? `image:${upload?.url ?? "none"}` : `camera:${camera.sessionId}`;

  const sampler = useColorSampler({ capture, active, sessionKey });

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

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-2xl font-bold tracking-tight text-slate-900">ChromaLens</p>
          <p className="text-sm text-slate-600">Live color picker</p>
        </div>
        <nav aria-label="Page links" className="flex items-center gap-4 text-sm font-medium text-slate-600">
          <a href="#about" className="rounded px-1 py-1 hover:text-slate-900">
            About
          </a>
        </nav>
      </header>

      <main className="flex flex-1 flex-col gap-6">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:items-start">
          <div className="flex flex-col gap-4">
            <CameraPreview
              mode={mode}
              videoRef={videoRef}
              upload={upload}
              cameraStatus={camera.status}
              cameraError={camera.error}
              phase={sampler.phase}
              onEnable={handleEnable}
            />
            {uploadError ? (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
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
          />
        </div>

        <section
          id="about"
          className="rounded-2xl border border-slate-200 bg-white p-5 text-sm leading-relaxed text-slate-600 shadow-sm"
        >
          <h2 className="mb-2 text-base font-semibold text-slate-900">Lighting and accuracy</h2>
          <p>
            The HEX value is an estimate from camera pixels, not a certified measurement of the
            physical material. Lighting, automatic white balance, exposure, reflections and device
            processing change the result. For steadier readings, use diffuse neutral light, avoid
            glare, shadows and flash, and keep the same angle and distance.
          </p>
          <p className="mt-2">
            ChromaLens runs locally: cropped samples are sent only to your own analysis service and
            are never stored. Camera access and clipboard copy require a secure context (HTTPS or
            localhost). On phones, use a trusted local HTTPS address; see the repository docs for
            the local certificate setup.
          </p>
        </section>
      </main>
    </div>
  );
}
