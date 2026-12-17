import type { AnalysisResult, PaletteColor, PaletteResult } from "./color";
import type { NormalizedRect } from "./roi";

export const ANALYZE_ENDPOINT = "/api/v1/color/analyze";
export const PALETTE_ENDPOINT = "/api/v1/color/palette";
export const ANALYZE_TIMEOUT_MS = 4000;
export const PALETTE_TIMEOUT_MS = 6000;

export class AnalyzeApiError extends Error {
  readonly code: string;
  readonly status?: number;

  constructor(message: string, code: string, status?: number) {
    super(message);
    this.name = "AnalyzeApiError";
    this.code = code;
    this.status = status;
  }
}

export function isAbortError(error: unknown): boolean {
  return (
    error instanceof DOMException
      ? error.name === "AbortError"
      : typeof error === "object" &&
        error !== null &&
        "name" in error &&
        (error as { name?: string }).name === "AbortError"
  );
}

interface RequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

interface InternalRequestOptions extends RequestOptions {
  endpoint: string;
  defaultTimeoutMs: number;
}

function isAnalysisResult(value: unknown): value is AnalysisResult {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.hex === "string" &&
    typeof record.rgb === "object" &&
    record.rgb !== null &&
    typeof record.hsl === "object" &&
    record.hsl !== null &&
    typeof record.quality === "object" &&
    record.quality !== null &&
    Array.isArray((record.quality as { flags?: unknown }).flags)
  );
}

function isPaletteColor(value: unknown): value is PaletteColor {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.hex === "string" &&
    typeof record.percentage === "number" &&
    typeof record.rgb === "object" &&
    record.rgb !== null &&
    typeof record.hsl === "object" &&
    record.hsl !== null &&
    typeof record.nearest_named_color === "object" &&
    record.nearest_named_color !== null
  );
}

function isPaletteResult(value: unknown): value is PaletteResult {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    Array.isArray(record.colors) &&
    record.colors.every(isPaletteColor) &&
    typeof record.sample_pixels === "number" &&
    typeof record.used_foreground_mask === "boolean" &&
    typeof record.foreground_pixels === "number"
  );
}

async function postForm<T>(
  form: FormData,
  options: InternalRequestOptions,
  validate: (value: unknown) => value is T,
): Promise<T> {
  const {
    endpoint,
    defaultTimeoutMs,
    signal,
    timeoutMs = defaultTimeoutMs,
    fetchImpl = fetch,
  } = options;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", onExternalAbort, { once: true });
  }

  try {
    const response = await fetchImpl(endpoint, {
      method: "POST",
      body: form,
      signal: controller.signal,
      cache: "no-store",
    });

    if (!response.ok) {
      let message = `Analysis request failed (${response.status}).`;
      let code = "request_failed";
      try {
        const payload: unknown = await response.json();
        const error = (payload as { error?: { message?: string; code?: string } }).error;
        if (error?.message) message = error.message;
        if (error?.code) code = error.code;
      } catch {
        // Keep the generic message.
      }
      throw new AnalyzeApiError(message, code, response.status);
    }

    const payload: unknown = await response.json();
    if (!validate(payload)) {
      throw new AnalyzeApiError("Analysis response was malformed.", "invalid_response");
    }
    return payload;
  } catch (error) {
    if (timedOut) {
      throw new AnalyzeApiError("Analysis request timed out.", "timeout");
    }
    throw error;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", onExternalAbort);
  }
}

export async function analyzeRoi(
  image: Blob,
  options: RequestOptions = {},
): Promise<AnalysisResult> {
  const form = new FormData();
  form.append("image", image, "roi.png");
  return postForm(
    form,
    {
      endpoint: ANALYZE_ENDPOINT,
      defaultTimeoutMs: ANALYZE_TIMEOUT_MS,
      ...options,
    },
    isAnalysisResult,
  );
}

export interface AnalyzePaletteOptions extends RequestOptions {
  k?: number;
  foreground?: boolean;
  rect?: NormalizedRect | null;
}

export async function analyzePalette(
  image: Blob,
  options: AnalyzePaletteOptions = {},
): Promise<PaletteResult> {
  const { k = 3, foreground = false, rect = null } = options;
  const form = new FormData();
  form.append("image", image, "frame.jpg");
  form.append("k", String(k));
  if (foreground) {
    form.append("foreground", "true");
  }
  if (rect) {
    form.append("rect", [rect.x, rect.y, rect.width, rect.height].map((v) => v.toFixed(5)).join(","));
  }
  return postForm(
    form,
    {
      endpoint: PALETTE_ENDPOINT,
      defaultTimeoutMs: PALETTE_TIMEOUT_MS,
      ...options,
    },
    isPaletteResult,
  );
}
