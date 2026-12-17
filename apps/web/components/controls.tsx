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
  onSwitch: () => void;
  onStop: () => void;
  onFreeze: () => void;
  onResume: () => void;
  onFileSelected: (file: File) => void;
  onUseCamera: () => void;
}

const buttonBase =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50";

export function Controls({
  mode,
  cameraReady,
  requesting,
  canSwitch,
  facingMode,
  frozen,
  hasResult,
  uploading,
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
      <div className="flex flex-wrap gap-3">
        {mode === "camera" ? (
          <>
            {cameraReady ? (
              <>
                {canSwitch ? (
                  <button
                    type="button"
                    onClick={onSwitch}
                    className={`${buttonBase} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}
                  >
                    <SwitchCamera aria-hidden="true" className="h-4 w-4" />
                    Switch camera
                    <span className="text-xs text-slate-500">
                      ({facingMode === "environment" ? "rear" : "front"})
                    </span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={onStop}
                  className={`${buttonBase} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}
                >
                  <Square aria-hidden="true" className="h-4 w-4" />
                  Stop camera
                </button>
              </>
            ) : null}
          </>
        ) : (
          <button
            type="button"
            onClick={onUseCamera}
            className={`${buttonBase} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}
          >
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
              ? "bg-blue-600 text-white hover:bg-blue-500"
              : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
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
              className={`${buttonBase} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}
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
