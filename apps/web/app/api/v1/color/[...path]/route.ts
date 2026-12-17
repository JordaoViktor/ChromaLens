import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_PROXY_BYTES = 320 * 1024;
const ALLOWED_ENDPOINTS = new Set(["analyze", "palette"]);

function apiOrigin(): string {
  return process.env.API_ORIGIN?.replace(/\/+$/, "") || "http://127.0.0.1:8000";
}

function errorJson(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  const { path } = await context.params;
  if (path.length !== 1 || !ALLOWED_ENDPOINTS.has(path[0])) {
    return errorJson(404, "not_found", "Unknown color endpoint.");
  }
  const endpoint = path[0];

  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && Number(contentLength) > MAX_PROXY_BYTES) {
    return errorJson(413, "request_too_large", "Request body is too large.");
  }

  let body: ArrayBuffer;
  try {
    body = await request.arrayBuffer();
  } catch {
    return errorJson(400, "invalid_body", "Could not read request body.");
  }
  if (body.byteLength > MAX_PROXY_BYTES) {
    return errorJson(413, "request_too_large", "Request body is too large.");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const upstream = await fetch(`${apiOrigin()}/api/v1/color/${endpoint}`, {
      method: "POST",
      headers: {
        "content-type": request.headers.get("content-type") ?? "multipart/form-data",
      },
      body,
      signal: controller.signal,
      cache: "no-store",
    });
    const payload = await upstream.arrayBuffer();
    return new Response(payload, {
      status: upstream.status,
      headers: {
        "content-type": upstream.headers.get("content-type") ?? "application/json",
        "cache-control": "no-store",
      },
    });
  } catch {
    return errorJson(503, "backend_unavailable", "Color analysis service is unavailable.");
  } finally {
    clearTimeout(timer);
  }
}
