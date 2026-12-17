"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type CameraStatus = "idle" | "requesting" | "ready" | "error";
export type FacingMode = "environment" | "user";

export interface CameraError {
  code: string;
  message: string;
}

export interface UseCameraResult {
  status: CameraStatus;
  error: CameraError | null;
  facingMode: FacingMode;
  canSwitch: boolean;
  sessionId: number;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  start: () => Promise<void>;
  stop: () => void;
  switchCamera: () => Promise<void>;
}

const METADATA_TIMEOUT_MS = 5000;

function mapMediaError(error: unknown): CameraError {
  const name =
    typeof error === "object" && error !== null && "name" in error
      ? String((error as { name?: string }).name)
      : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return {
      code: "denied",
      message:
        "Camera permission was denied. Allow camera access in your browser settings, then retry.",
    };
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return {
      code: "not_found",
      message: "No camera was found on this device.",
    };
  }
  if (name === "NotReadableError" || name === "AbortError") {
    return {
      code: "busy",
      message: "The camera is busy or unavailable. Close other apps using it, then retry.",
    };
  }
  return {
    code: "unknown",
    message: "Could not start the camera. Check your device and browser permissions.",
  };
}

function stopStream(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Ignore tracks already stopped by the browser.
    }
  }
}

function waitForMetadata(video: HTMLVideoElement): Promise<boolean> {
  if (video.readyState >= 1 && video.videoWidth > 0 && video.videoHeight > 0) {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      video.removeEventListener("loadedmetadata", onReady);
      video.removeEventListener("resize", onReady);
      clearTimeout(timer);
      resolve(ok && video.videoWidth > 0 && video.videoHeight > 0);
    };
    const onReady = () => finish(true);
    const timer = setTimeout(() => finish(false), METADATA_TIMEOUT_MS);
    video.addEventListener("loadedmetadata", onReady);
    video.addEventListener("resize", onReady);
  });
}

export function useCamera(): UseCameraResult {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const generationRef = useRef(0);
  const [status, setStatus] = useState<CameraStatus>("idle");
  const [error, setError] = useState<CameraError | null>(null);
  const [facingMode, setFacingMode] = useState<FacingMode>("environment");
  const [canSwitch, setCanSwitch] = useState(false);
  const [sessionId, setSessionId] = useState(0);

  const releaseCurrent = useCallback(() => {
    stopStream(streamRef.current);
    streamRef.current = null;
    const video = videoRef.current;
    if (video) {
      video.srcObject = null;
    }
  }, []);

  const refreshDeviceCount = useCallback(async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cameras = devices.filter((device) => device.kind === "videoinput");
      setCanSwitch(cameras.length > 1);
    } catch {
      setCanSwitch(false);
    }
  }, []);

  const acquire = useCallback(
    async (requestedFacing: FacingMode, generation: number) => {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== "function"
      ) {
        setError({
          code: "unsupported",
          message: "This browser does not support camera access. Use the image upload fallback.",
        });
        setStatus("error");
        return;
      }
      if (typeof window !== "undefined" && window.isSecureContext === false) {
        setError({
          code: "insecure",
          message:
            "Camera access requires HTTPS or localhost. Open the app over a trusted HTTPS address.",
        });
        setStatus("error");
        return;
      }

      setStatus("requesting");
      setError(null);
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: requestedFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });
      } catch (caught) {
        if (generation !== generationRef.current) return;
        setError(mapMediaError(caught));
        setStatus("error");
        return;
      }

      if (generation !== generationRef.current) {
        stopStream(stream);
        return;
      }

      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        stopStream(stream);
        streamRef.current = null;
        setError({ code: "video_unavailable", message: "Preview element is not available." });
        setStatus("error");
        return;
      }

      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        // Autoplay may resolve later; metadata readiness is checked below.
      }
      const ready = await waitForMetadata(video);
      if (generation !== generationRef.current) {
        stopStream(stream);
        if (streamRef.current === stream) streamRef.current = null;
        return;
      }
      if (!ready) {
        stopStream(stream);
        if (streamRef.current === stream) streamRef.current = null;
        video.srcObject = null;
        setError({
          code: "no_video",
          message: "The camera did not produce video. Check that it is not in use and retry.",
        });
        setStatus("error");
        return;
      }

      const track = stream.getVideoTracks()[0];
      if (track) {
        track.addEventListener("ended", () => {
          if (generationRef.current !== generation || streamRef.current !== stream) return;
          releaseCurrent();
          setError({
            code: "disconnected",
            message: "The camera was disconnected. Reconnect it and retry.",
          });
          setStatus("error");
          setSessionId((value) => value + 1);
        });
      }

      setFacingMode(requestedFacing);
      setStatus("ready");
      setSessionId((value) => value + 1);
      void refreshDeviceCount();
    },
    [refreshDeviceCount, releaseCurrent],
  );

  const start = useCallback(async () => {
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    releaseCurrent();
    await acquire(facingMode, generation);
  }, [acquire, facingMode, releaseCurrent]);

  const stop = useCallback(() => {
    generationRef.current += 1;
    releaseCurrent();
    setStatus("idle");
    setError(null);
    setSessionId((value) => value + 1);
  }, [releaseCurrent]);

  const switchCamera = useCallback(async () => {
    const nextFacing: FacingMode = facingMode === "environment" ? "user" : "environment";
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    releaseCurrent();
    await acquire(nextFacing, generation);
  }, [acquire, facingMode, releaseCurrent]);

  useEffect(() => {
    const video = videoRef.current;
    return () => {
      generationRef.current += 1;
      stopStream(streamRef.current);
      streamRef.current = null;
      if (video) video.srcObject = null;
    };
  }, []);

  return {
    status,
    error,
    facingMode,
    canSwitch,
    sessionId,
    videoRef,
    start,
    stop,
    switchCamera,
  };
}
