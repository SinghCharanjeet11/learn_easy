import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GestureControls } from "./gesture-controls";

const close = vi.fn();
vi.mock("@mediapipe/tasks-vision", () => ({
  FilesetResolver: { forVisionTasks: vi.fn(async () => ({})) },
  HandLandmarker: { createFromOptions: vi.fn(async () => ({ close, detectForVideo: () => ({ landmarks: [], handednesses: [] }) })) },
}));

describe("gesture controls", () => {
  const stop = vi.fn();
  const getUserMedia = vi.fn();

  beforeEach(() => {
    getUserMedia.mockReset();
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("attaches the camera to the preview on the first click instead of failing", async () => {
    const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;
    getUserMedia.mockResolvedValue(stream);
    render(<GestureControls onCommand={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Enable gestures" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Camera on"));
    expect(screen.getByLabelText("Local camera hand preview")).toHaveProperty("srcObject", stream);
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Turn off camera" }));
    expect(stop).toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("Camera off");
  });

  it("explains a declined camera permission in plain words", async () => {
    getUserMedia.mockRejectedValue(new DOMException("Permission denied", "NotAllowedError"));
    render(<GestureControls onCommand={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Enable gestures" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Camera permission was declined");
    expect(screen.getByRole("status")).toHaveTextContent("Camera off");
  });
});
