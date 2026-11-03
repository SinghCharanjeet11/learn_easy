"use client";

import { Camera, CameraOff, Hand, LoaderCircle, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { GestureCommand, GestureKind, LandmarkHand } from "./gesture-mapper";
import { GestureMapper } from "./gesture-mapper";

type HandLandmarker = import("@mediapipe/tasks-vision").HandLandmarker;

const GESTURES: ReadonlyArray<readonly [GestureKind, string, string]> = [
  ["rotate", "Open palm", "Rotate the model"],
  ["select", "Pinch", "Select a region"],
  ["highlight", "Point", "Highlight a region"],
  ["zoom", "Two hands apart", "Zoom in or out"],
  ["pause", "Fist", "Pause gestures"],
];

/** Turns the browser's camera errors into a sentence a learner can act on. */
function cameraErrorMessage(reason: unknown): string {
  const name = reason instanceof DOMException ? reason.name : "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "Camera permission was declined. Allow the camera for this site in your browser, then try again.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No camera was found on this device.";
  if (name === "NotReadableError" || name === "AbortError") return "The camera is busy in another app. Close it there and try again.";
  return reason instanceof Error && reason.message ? `Gestures could not start: ${reason.message}` : "Gestures could not start.";
}

async function loadHandModel(): Promise<HandLandmarker> {
  const { FilesetResolver, HandLandmarker } = await import("@mediapipe/tasks-vision");
  const files = await FilesetResolver.forVisionTasks("/vendor/mediapipe/wasm");
  const options = (delegate: "GPU" | "CPU") => ({
    baseOptions: { modelAssetPath: "/vendor/mediapipe/hand_landmarker.task", delegate },
    runningMode: "VIDEO" as const,
    numHands: 2,
  });
  // Some devices refuse the GPU delegate; the CPU path is slower but works everywhere.
  try {
    return await HandLandmarker.createFromOptions(files, options("GPU"));
  } catch {
    return HandLandmarker.createFromOptions(files, options("CPU"));
  }
}

export function GestureControls({ onCommand }: { onCommand: (command: GestureCommand) => void }) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [lastCommand, setLastCommand] = useState<GestureKind | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const frame = useRef<number | null>(null);
  const detector = useRef<HandLandmarker | null>(null);
  const mapper = useRef(new GestureMapper());

  function stop() {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    detector.current?.close();
    detector.current = null;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  }

  function disable() {
    stop();
    setEnabled(false);
    setBusy(false);
    setLastCommand(null);
  }

  useEffect(() => stop, []);

  async function enable() {
    if (enabled || busy) return;
    setBusy(true);
    setError("");
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("this browser does not expose a camera on this connection (it needs https or localhost).");
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: 640, height: 480 }, audio: false });
      stream.current = media;
      // The preview element is always mounted, so the stream can attach before React re-renders.
      const preview = video.current;
      if (!preview) throw new Error("the camera preview could not be created.");
      preview.srcObject = media;
      await preview.play();
      setEnabled(true);
      const model = await loadHandModel();
      if (!stream.current) {
        model.close();
        return;
      }
      detector.current = model;
      setBusy(false);
      const detect = () => {
        const source = video.current;
        const handLandmarker = detector.current;
        if (!source || !handLandmarker) return;
        if (source.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
          const result = handLandmarker.detectForVideo(source, performance.now());
          const hands: LandmarkHand[] = result.landmarks.map((landmarks, index) => ({ landmarks, confidence: result.handednesses[index]?.[0]?.score ?? 0 }));
          const command = mapper.current.mapFrame(hands, performance.now());
          if (command) {
            setLastCommand(command.kind);
            onCommand(command);
          }
        }
        frame.current = requestAnimationFrame(detect);
      };
      frame.current = requestAnimationFrame(detect);
    } catch (reason) {
      disable();
      setError(cameraErrorMessage(reason));
    }
  }

  return (
    <section className="gesture-controls" aria-label="Optional hand gesture control">
      <header className="gesture-heading">
        <div>
          <h2>
            <Hand size={17} aria-hidden="true" />
            Hand gestures
          </h2>
          <p>Optional. The camera is processed in this browser; no frames are uploaded or saved.</p>
        </div>
        <span className={`camera-indicator ${enabled ? "camera-on" : ""}`} role="status">
          <i aria-hidden="true" />
          {enabled ? "Camera on" : "Camera off"}
        </span>
      </header>

      <div className={`gesture-body ${enabled ? "is-live" : ""}`}>
        <div className="gesture-preview-frame" hidden={!enabled}>
          <video className="gesture-preview" ref={video} muted playsInline aria-label="Local camera hand preview" />
          {busy && enabled && (
            <span className="gesture-loading">
              <LoaderCircle size={15} className="auth-spin" aria-hidden="true" />
              Loading hand model…
            </span>
          )}
        </div>
        <ul className="gesture-guide" aria-label="Gestures">
          {GESTURES.map(([kind, pose, action]) => (
            <li key={kind} className={lastCommand === kind ? "is-active" : ""}>
              <strong>{pose}</strong>
              <span>{action}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="gesture-actions">
        {enabled ? (
          <button className="quiet-button danger-button" onClick={disable}>
            <CameraOff size={15} aria-hidden="true" />
            Turn off camera
          </button>
        ) : (
          <button className="quiet-button" disabled={busy} onClick={() => void enable()}>
            {busy ? <LoaderCircle size={15} className="auth-spin" aria-hidden="true" /> : <Camera size={15} aria-hidden="true" />}
            {busy ? "Starting camera…" : "Enable gestures"}
          </button>
        )}
        <span className="gesture-hint">Keep your hand in view for a moment; a gesture counts after two steady frames.</span>
      </div>

      {error && (
        <p className="gesture-error" role="alert">
          <TriangleAlert size={16} aria-hidden="true" />
          <span>{error} The region list and mouse controls still work.</span>
        </p>
      )}
    </section>
  );
}
