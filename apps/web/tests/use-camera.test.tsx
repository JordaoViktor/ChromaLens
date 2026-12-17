import { act, render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useCamera, type UseCameraResult } from "@/hooks/use-camera";

class FakeTrack {
  stopped = false;
  listeners: Record<string, Array<() => void>> = {};
  stop = vi.fn(() => {
    this.stopped = true;
  });
  addEventListener(event: string, listener: () => void) {
    this.listeners[event] = [...(this.listeners[event] ?? []), listener];
  }
  emit(event: string) {
    for (const listener of this.listeners[event] ?? []) listener();
  }
}

class FakeStream {
  track = new FakeTrack();
  getTracks = vi.fn(() => [this.track]);
  getVideoTracks = vi.fn(() => [this.track]);
}

function installMediaDevices() {
  Object.defineProperty(window, "isSecureContext", { configurable: true, value: true });
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: vi.fn(),
      enumerateDevices: vi.fn(async () => [
        { kind: "videoinput", deviceId: "1" },
        { kind: "videoinput", deviceId: "2" },
      ]),
    },
  });
}

function renderCamera(): { current: UseCameraResult } {
  const holder = { current: null as UseCameraResult | null } as { current: UseCameraResult };
  function Harness() {
    const camera = useCamera();
    holder.current = camera;
    return <video ref={camera.videoRef} />;
  }
  render(<Harness />);
  return holder;
}

describe("useCamera", () => {
  beforeEach(() => {
    installMediaDevices();
    Object.defineProperty(HTMLMediaElement.prototype, "play", {
      configurable: true,
      value: vi.fn(async () => undefined),
    });
    Object.defineProperty(HTMLMediaElement.prototype, "srcObject", {
      configurable: true,
      writable: true,
      value: null,
    });
    Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", {
      configurable: true,
      get: () => 640,
    });
    Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", {
      configurable: true,
      get: () => 360,
    });
    Object.defineProperty(HTMLVideoElement.prototype, "readyState", {
      configurable: true,
      get: () => 4,
    });
  });

  it("requests the rear camera on explicit start and cleans up on stop", async () => {
    const stream = new FakeStream();
    const getUserMedia = vi
      .fn()
      .mockResolvedValue(stream as unknown as MediaStream);
    navigator.mediaDevices.getUserMedia = getUserMedia;

    const result = renderCamera();

    expect(getUserMedia).not.toHaveBeenCalled();
    await act(async () => {
      await result.current.start();
    });
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(getUserMedia.mock.calls[0][0]).toMatchObject({
      audio: false,
      video: { facingMode: { ideal: "environment" } },
    });
    expect(result.current.status).toBe("ready");

    act(() => result.current.stop());
    expect(stream.track.stop).toHaveBeenCalled();
    expect(result.current.status).toBe("idle");
  });

  it("reports permission denial without retrying", async () => {
    const denied = new Error("denied");
    denied.name = "NotAllowedError";
    navigator.mediaDevices.getUserMedia = vi.fn().mockRejectedValue(denied);

    const result = renderCamera();
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.status).toBe("error");
    expect(result.current.error?.code).toBe("denied");
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1);
  });

  it("stops the previous stream before switching cameras", async () => {
    const first = new FakeStream();
    const second = new FakeStream();
    const getUserMedia = vi
      .fn()
      .mockResolvedValueOnce(first as unknown as MediaStream)
      .mockResolvedValueOnce(second as unknown as MediaStream);
    navigator.mediaDevices.getUserMedia = getUserMedia;

    const result = renderCamera();

    await act(async () => {
      await result.current.start();
    });
    await act(async () => {
      await result.current.switchCamera();
    });
    expect(first.track.stop).toHaveBeenCalled();
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(getUserMedia.mock.calls[1][0].video.facingMode.ideal).toBe("user");
    expect(result.current.facingMode).toBe("user");
  });

  it("releases a late stream when stopped before acquisition resolves", async () => {
    let resolveStream: (stream: MediaStream) => void = () => {};
    const pending = new Promise<MediaStream>((resolve) => {
      resolveStream = resolve;
    });
    const late = new FakeStream();
    navigator.mediaDevices.getUserMedia = vi.fn(() => pending);

    const result = renderCamera();

    let startPromise: Promise<void> = Promise.resolve();
    act(() => {
      startPromise = result.current.start();
    });
    act(() => result.current.stop());
    await act(async () => {
      resolveStream(late as unknown as MediaStream);
      await startPromise;
    });
    expect(late.track.stop).toHaveBeenCalled();
    expect(result.current.status).toBe("idle");
  });

  it("reports track-ended disconnects and releases resources", async () => {
    const stream = new FakeStream();
    navigator.mediaDevices.getUserMedia = vi.fn().mockResolvedValue(stream as unknown as MediaStream);

    const result = renderCamera();
    await act(async () => {
      await result.current.start();
    });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => {
      stream.track.emit("ended");
    });
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.error?.code).toBe("disconnected");
  });

  it("reports unsupported browsers", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: undefined,
    });
    const result = renderCamera();
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.status).toBe("error");
    expect(result.current.error?.code).toBe("unsupported");
  });
});
