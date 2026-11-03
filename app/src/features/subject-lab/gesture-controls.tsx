"use client";

import { useEffect, useRef, useState } from "react";
import type { GestureCommand, LandmarkHand } from "./gesture-mapper";
import { GestureMapper } from "./gesture-mapper";

export function GestureControls({ onCommand }: { onCommand: (command: GestureCommand) => void }) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [lastCommand, setLastCommand] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const frame = useRef<number | null>(null);
  const detector = useRef<import("@mediapipe/tasks-vision").HandLandmarker | null>(null);
  const mapper = useRef(new GestureMapper());

  function disable() {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null; detector.current?.close(); detector.current = null;
    stream.current?.getTracks().forEach((track) => track.stop()); stream.current = null;
    if (video.current) video.current.srcObject = null;
    setEnabled(false); setBusy(false);
  }

  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    detector.current?.close(); stream.current?.getTracks().forEach((track) => track.stop());
  }, []);

  async function enable() {
    if (enabled || busy) return;
    setBusy(true); setError("");
    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: 640, height: 480 }, audio: false });
      stream.current = media;
      setEnabled(true);
      if (!video.current) throw new Error("Camera preview is unavailable");
      video.current.srcObject = media; await video.current.play();
      const { FilesetResolver, HandLandmarker } = await import("@mediapipe/tasks-vision");
      const files = await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.0/wasm");
      detector.current = await HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task", delegate: "GPU" }, runningMode: "VIDEO", numHands: 2 });
      if (!stream.current) { detector.current.close(); detector.current = null; setBusy(false); return; }
      setBusy(false);
      const detect = () => {
        const source = video.current; const handLandmarker = detector.current;
        if (!source || !handLandmarker || source.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) { frame.current = requestAnimationFrame(detect); return; }
        const result = handLandmarker.detectForVideo(source, performance.now());
        const hands: LandmarkHand[] = result.landmarks.map((landmarks, index) => ({ landmarks, confidence: result.handednesses[index]?.[0]?.score ?? 0 }));
        const command = mapper.current.mapFrame(hands, performance.now());
        if (command) { setLastCommand(command.kind); onCommand(command); }
        frame.current = requestAnimationFrame(detect);
      };
      frame.current = requestAnimationFrame(detect);
    } catch (reason) {
      disable(); setError(reason instanceof Error ? reason.message : "Gesture camera could not start. Mouse and keyboard remain available.");
    }
  }

  return <section className="gesture-controls" aria-label="Optional hand gesture control"><div className="gesture-heading"><div><span className="eyebrow">OPTIONAL GESTURES</span><p>Camera processing stays in this browser; no frames are uploaded or saved.</p></div><span className={`camera-indicator ${enabled ? "camera-on" : ""}`} role="status">{enabled ? "● Camera on" : "Camera off"}</span></div><div className="gesture-actions">{enabled ? <button className="quiet-button danger-button" onClick={disable}>Disable gestures</button> : <button className="quiet-button" disabled={busy} onClick={() => void enable()}>{busy ? "Loading hand model…" : "Enable gestures"}</button>}<details><summary>Calibration and gesture help</summary><p>Show one or two hands in the preview. Keep your hand in view for two stable frames. Open palm rotates, pinch selects, two-hand spacing zooms, index point highlights, and fist pauses.</p></details></div>{enabled && <video className="gesture-preview" ref={video} muted playsInline aria-label="Local camera hand preview" />}{lastCommand && enabled && <span className="gesture-last">Last command: {lastCommand}</span>}{error && <p className="form-error" role="alert">{error} You can still use the region list and mouse controls.</p>}</section>;
}
