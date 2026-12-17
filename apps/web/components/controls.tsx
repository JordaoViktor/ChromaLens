"use client";

import { Camera, ImageUp, Play, Snowflake, Square, SwitchCamera } from "lucide-react";
import { useRef } from "react";

import type { FacingMode } from "@/hooks/use-camera";

interface ControlsProps {
  mode: "camera" | "image";
  cameraReady: boolean;
  requesting: boolean;
  canSwitch: boolean;
  facingMode: FacingMode;
  frozen: boolean;
  hasResult: boolean;
  uploading: boolean;
  sampleMode: "center" | "tap";
  onSampleModeChange: (mode: "center" | "tap") => void;
  engine: "api" | "ondevice";
  onEngineChange: (engine: "api" | "ondevice") => void;
  onSwitch: () => void;
  onStop: () => void;
  onFreeze: () => void;
  onResume: () => void;
  onFileSelected: (file: File) => void;
  onUseCamera: () => void;
}

const buttonBase =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40";

const secondary =
  "border border-white/10 bg-white/5 text-slate-100 hover:border-white/20 hover:bg-white/10";

export function Controls({
  mode,
  cameraReady,
  requesting,
  canSwitch,
  facingMode,
  frozen,
  hasResult,
  uploading,
  sampleMode,
  onSampleModeChange,
  engine,
  onEngineChange,
  onSwitch,
  onStop,
  onFreeze,
  onResume,
  onFileSelected,
  onUseCamera,
}: ControlsProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">
          Sample point
        </span>
        <div
          role="group"
          aria-label="Sample point"
          className="flex items-center rounded-xl border border-white/10 bg-white/5 p-1"
        >
          <button
            type="button"
            aria-pressed={sampleMode === "center"}
            onClick={() => onSampleModeChange("center")}
            className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition ${
              sampleMode === "center" ? "bg-white text-slate-950" : "text-slate-300 hover:bg-white/10"
            }`}
          >
            Center
          </button>
          <button
            type="button"
            aria-pressed={sampleMode === "tap"}
            onClick={() => onSampleModeChange("tap")}
            className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition ${
              sampleMode === "tap" ? "bg-white text-slate-950" : "text-slate-300 hover:bg-white/10"
            }`}
          >
            Tap to sample
          </button>
        </div>
        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400 sm:ml-2">
          Engine
        </span>
        <div
          role="group"
          aria-label="Analysis engine"
          className="flex items-center rounded-xl border border-white/10 bg-white/5 p-1"
        >
          <button
            type="button"
            aria-pressed={engine === "api"}
            onClick={() => onEngineChange("api")}
            className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition ${
              engine === "api" ? "bg-white text-slate-950" : "text-slate-300 hover:bg-white/10"
            }`}
          >
            Local API
          </button>
          <button
            type="button"
            aria-pressed={engine === "ondevice"}
            onClick={() => onEngineChange("ondevice")}
            className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition ${
              engine === "ondevice" ? "bg-white text-slate-950" : "text-slate-300 hover:bg-white/10"
            }`}
          >
            On-device
          </button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2.5">
        {mode === "camera" ? (
          <>
            {cameraReady ? (
              <>
                {canSwitch ? (
                  <button
                    type="button"
                    onClick={onSwitch}
                    className={`${buttonBase} ${secondary}`}
                  >
                    <SwitchCamera aria-hidden="true" className="h-4 w-4" />
                    Switch camera
                    <span className="text-xs text-slate-400">
                      ({facingMode === "environment" ? "rear" : "front"})
                    </span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={onStop}
                  className={`${buttonBase} ${secondary}`}
                >
                  <Square aria-hidden="true" className="h-4 w-4" />
                  Stop camera
                </button>
              </>
            ) : null}
          </>
        ) : (
          <button type="button" onClick={onUseCamera} className={`${buttonBase} ${secondary}`}>
            <Camera aria-hidden="true" className="h-4 w-4" />
            Use camera instead
          </button>
        )}

        <button
          type="button"
          onClick={frozen ? onResume : onFreeze}
          disabled={!frozen && !hasResult}
          className={`${buttonBase} ${
            frozen
              ? "bg-gradient-to-r from-sky-500 to-indigo-500 text-white shadow-lg shadow-sky-950/50 hover:from-sky-400 hover:to-indigo-400"
              : secondary
          }`}
        >
          {frozen ? (
            <Play aria-hidden="true" className="h-4 w-4" />
          ) : (
            <Snowflake aria-hidden="true" className="h-4 w-4" />
          )}
          {frozen ? "Resume" : "Freeze color"}
        </button>

        {mode === "camera" ? (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) onFileSelected(file);
                event.target.value = "";
              }}
              data-testid="image-upload-input"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || requesting}
              className={`${buttonBase} ${secondary}`}
            >
              <ImageUp aria-hidden="true" className="h-4 w-4" />
              {uploading ? "Loading image…" : "Use an image"}
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
