"use client";

import { useEffect, useRef, useState } from "react";
import { notesApi } from "./api";

const wait = (milliseconds: number) => new Promise((resolve) => window.setTimeout(resolve, milliseconds));

export function VoiceCapture({ noteId, append }: { noteId: number; append: (transcript: string) => void }) {
  const [recording, setRecording] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [transcript, setTranscript] = useState("");
  const [message, setMessage] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<BlobPart[]>([]);

  useEffect(
    () => () => {
      stream.current?.getTracks().forEach((track) => track.stop());
      recorder.current?.stop();
    },
    [],
  );

  async function start() {
    setMessage("");
    setTranscript("");
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = media;
      const activeRecorder = new MediaRecorder(media);
      recorder.current = activeRecorder;
      chunks.current = [];
      activeRecorder.ondataavailable = (event) => {
        if (event.data.size) chunks.current.push(event.data);
      };
      activeRecorder.onstop = () => {
        const blob = new Blob(chunks.current, { type: activeRecorder.mimeType || "audio/webm" });
        const extension = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : blob.type.includes("wav") ? "wav" : "webm";
        setFile(new File([blob], `note-recording.${extension}`, { type: blob.type.split(";")[0] }));
        media.getTracks().forEach((track) => track.stop());
        stream.current = null;
        recorder.current = null;
      };
      activeRecorder.start();
      setRecording(true);
    } catch {
      setMessage("Microphone access was not granted. You can keep typing in your note.");
    }
  }

  function stop() {
    if (!recorder.current || !recording) return;
    recorder.current.stop();
    setRecording(false);
  }

  async function transcribe() {
    if (!file || uploading) return;
    setUploading(true);
    setMessage("Uploading audio for transcription…");
    try {
      const created = await notesApi.transcribe(noteId, file);
      for (let attempt = 0; attempt < 45; attempt += 1) {
        const job = await notesApi.transcription(noteId, created.id);
        if (job.status === "completed") {
          setTranscript(job.transcript ?? "");
          setMessage(job.error ?? "Review this transcript before appending it.");
          setFile(null);
          return;
        }
        if (job.status === "failed") throw new Error(job.error || "Transcription failed");
        await wait(700);
      }
      throw new Error("Transcription is still processing. Reopen this panel to check again.");
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Transcription request failed");
    } finally {
      setUploading(false);
    }
  }

  return (
    <section className="voice-capture" aria-label="Voice note transcription">
      <div className="voice-header">
        <div>
          <span className="eyebrow">VOICE CAPTURE</span>
          <p>Microphone starts only when you press Start. Audio is not retained by default.</p>
        </div>
        <span className={`recording-indicator ${recording ? "recording-on" : ""}`} role="status">
          {recording ? "● Recording" : "Microphone off"}
        </span>
      </div>
      <div className="voice-actions">
        {recording ? (
          <button className="record-button stop-recording" onClick={stop}>
            Stop
          </button>
        ) : (
          <button className="record-button" onClick={() => void start()} disabled={uploading}>
            Start recording
          </button>
        )}
        {file && (
          <button className="quiet-button" disabled={uploading} onClick={() => void transcribe()}>
            {uploading ? "Transcribing…" : "Transcribe recording"}
          </button>
        )}
      </div>
      {message && (
        <p className="voice-message" role="status">
          {message}
        </p>
      )}
      {transcript !== "" && (
        <div className="transcript-review">
          <label htmlFor="transcript-review">Review and edit transcript before appending</label>
          <textarea id="transcript-review" value={transcript} onChange={(event) => setTranscript(event.target.value)} rows={5} />
          <button
            className="primary-button"
            onClick={() => {
              append(transcript);
              setTranscript("");
              setMessage("Reviewed transcript appended to raw notes.");
            }}
          >
            Append to raw note
          </button>
        </div>
      )}
    </section>
  );
}
