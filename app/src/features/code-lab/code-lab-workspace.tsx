"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { errorMessage } from "@/lib/http";
import { useTheme } from "@/lib/theme";
import { codeLabApi } from "./api";
import { dataStructureModules } from "./registry";
import type { DataStructureModule, LabEvent, LabRun } from "./types";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), { ssr: false });
type Module = DataStructureModule<never>;
type PredictionEntry = { seq: number; predicted: string; actual: string; correct: boolean };

function moduleFromLocation(): Module {
  const requested = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("module");
  return dataStructureModules.get(requested ?? "") ?? dataStructureModules.get("linked-list")!;
}

export function CodeLabWorkspace() {
  const theme = useTheme();
  const [lab, setLab] = useState<Module>(() => dataStructureModules.get("linked-list")!);
  const [code, setCode] = useState(lab.template);
  const [result, setResult] = useState<LabRun<never> | null>(null);
  const [cursor, setCursor] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(650);
  const [error, setError] = useState("");
  const [predict, setPredict] = useState(false);
  const [prediction, setPrediction] = useState("");
  const [predictionOutcome, setPredictionOutcome] = useState("");
  const [history, setHistory] = useState<PredictionEntry[]>([]);
  const editorRef = useRef<import("monaco-editor").editor.IStandaloneCodeEditor | null>(null);
  const decorationIds = useRef<string[]>([]);

  useEffect(() => {
    // The requested module comes from the URL, which is only known in the browser.
    const timer = window.setTimeout(() => {
      const initial = moduleFromLocation();
      if (initial.id !== "linked-list") {
        setLab(initial);
        setCode(initial.template);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const activeEvent: LabEvent | null = result?.events[predict ? cursor + 1 : cursor] ?? null;
  const state = result ? lab.replay(result.events, cursor) : lab.emptyState();
  const Renderer = lab.Renderer;

  function chooseModule(id: string) {
    const next = dataStructureModules.get(id);
    if (!next) return;
    setLab(next);
    setCode(next.template);
    setResult(null);
    setCursor(-1);
    setError("");
    setHistory([]);
    setPredictionOutcome("");
    window.history.replaceState(null, "", `/code-lab?module=${next.id}`);
  }

  async function run() {
    setPlaying(false);
    setError("");
    setPredictionOutcome("");
    setHistory([]);
    try {
      const parsed: unknown = JSON.parse(code);
      const response = await lab.run(parsed);
      setResult(response);
      setCursor(response.events.length ? (predict ? -1 : 0) : -1);
      const failure = response.events.find((event) => event.type === "error");
      if (failure) setError(String(failure.payload.message));
    } catch (reason) {
      setError(errorMessage(reason, "Unable to run program"));
      setResult(null);
      setCursor(-1);
    }
  }

  useEffect(() => {
    if (!playing || !result) return;
    const timer = window.setInterval(
      () =>
        setCursor((current) => {
          if (current + 1 >= result.events.length - 1) {
            setPlaying(false);
            return result.events.length - 1;
          }
          return current + 1;
        }),
      speed,
    );
    return () => window.clearInterval(timer);
  }, [playing, result, speed]);

  useEffect(() => {
    const editor = editorRef.current;
    const model = editor?.getModel();
    if (!editor || !model || !activeEvent) return;
    const line = Math.min(activeEvent.source_line, model.getLineCount());
    decorationIds.current = editor.deltaDecorations(decorationIds.current, [
      { range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 }, options: { isWholeLine: true, className: "code-current-line" } },
    ]);
    editor.revealLineInCenter(line);
  }, [activeEvent]);

  async function checkPrediction() {
    if (!activeEvent || !result?.run_id || !prediction) return;
    try {
      const judged = await codeLabApi.predict(result.run_id, activeEvent.seq, prediction);
      const actual = lab.explain(activeEvent);
      setHistory((entries) => [...entries, { seq: activeEvent.seq, predicted: prediction, actual, correct: judged.correct }]);
      setPredictionOutcome(
        `${judged.correct ? "Correct." : `Not quite: the step was ${activeEvent.type}.`} ${actual} Evidence for ${judged.concept_id}: ${judged.evidence_state.replaceAll("_", " ")}.`,
      );
    } catch (reason) {
      setPredictionOutcome(errorMessage(reason, "Could not record the prediction"));
    }
  }

  function advance() {
    if (predict && activeEvent && activeEvent.type !== "error" && !history.some((entry) => entry.seq === activeEvent.seq)) {
      setPredictionOutcome("Choose a prediction and check it before revealing the next step.");
      return;
    }
    setPlaying(false);
    setCursor((value) => Math.min((result?.events.length ?? 1) - 1, value + 1));
    setPredictionOutcome("");
    setPrediction("");
  }

  const tutorHref = result?.run_id && activeEvent ? `/tutor?run=${result.run_id}&seq=${activeEvent.seq}` : null;
  return (
    <AppShell>
      <header className="page-header code-lab-header">
        <div className="welcome-row">
          <span className="eyebrow">INSTRUMENTED DATA STRUCTURE LAB</span>
          <span className="demo-badge">DETERMINISTIC</span>
        </div>
        <h1>{lab.name} Lab</h1>
        <p>{lab.description} Operations produce validated events; learner code is never executed.</p>
      </header>
      <section className="code-lab-workspace">
        <div className="code-lab-toolbar">
          <label>
            Structure
            <select value={lab.id} onChange={(event) => chooseModule(event.target.value)}>
              {[...dataStructureModules.values()].map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="predict-toggle">
            <input
              type="checkbox"
              checked={predict}
              onChange={(event) => {
                setPredict(event.target.checked);
                setPlaying(false);
                setCursor(event.target.checked ? -1 : Math.max(cursor, 0));
                setPredictionOutcome("");
                setHistory([]);
              }}
            />{" "}
            Predict next step
          </label>
          <button className="primary-button" onClick={() => void run()}>
            Run program
          </button>
        </div>
        <div className="code-lab-main">
          <section className="code-editor-panel">
            <div className="code-panel-title">
              <span>JSON operation template</span>
              <span>source_line maps to editor line</span>
            </div>
            <MonacoEditor
              height="390px"
              language="json"
              theme={theme === "dark" ? "vs-dark" : "light"}
              value={code}
              onChange={(value) => setCode(value ?? "")}
              onMount={(editor) => {
                editorRef.current = editor;
              }}
              options={{ minimap: { enabled: false }, fontSize: 13, lineNumbers: "on", scrollBeyondLastLine: false, automaticLayout: true, tabSize: 2 }}
            />
            <div className="editor-note">
              Edit operation values and order. Supported events: {lab.eventTypes.filter((type) => type !== "error").join(", ")}.
            </div>
          </section>
          <section className="visualizer-panel">
            <div className="code-panel-title">
              <span>Structure state</span>
              <span>{result ? `Run #${result.run_id}` : "Ready"}</span>
            </div>
            <div className="diagram-scroll">
              <Renderer state={state} />
            </div>
            <div className="pointer-legend">
              {lab.legend(state).map(([label, value]) => (
                <span key={label}>
                  {label} <b>{value}</b>
                </span>
              ))}
            </div>
          </section>
        </div>
        {error && (
          <p className="code-lab-error" role="alert">
            {error}
          </p>
        )}
        <section className="execution-controls" aria-label="Execution controls">
          <button
            onClick={() => {
              setPlaying(false);
              setCursor(-1);
              setPredictionOutcome("");
            }}
          >
            Reset
          </button>
          <button
            disabled={!result || cursor <= 0 || predict}
            onClick={() => {
              setPlaying(false);
              setCursor((value) => Math.max(-1, value - 1));
            }}
          >
            Step back
          </button>
          <button disabled={!result || cursor >= result.events.length - 1} onClick={advance}>
            Step
          </button>
          <button disabled={!result?.events.length || predict} onClick={() => setPlaying((value) => !value)}>
            {playing ? "Pause" : "Play"}
          </button>
          <label>
            Speed <input type="range" min="150" max="1500" step="50" value={speed} onChange={(event) => setSpeed(Number(event.target.value))} />
            <span>{speed} ms</span>
          </label>
          {tutorHref && (
            <Link className="secondary-button" href={tutorHref}>
              Ask the tutor about this step
            </Link>
          )}
        </section>
        {predict && activeEvent && activeEvent.type !== "error" && (
          <section className="prediction-panel" aria-label="Prediction">
            <label htmlFor="prediction-input">What happens at step {activeEvent.seq + 1}?</label>
            <div>
              <select id="prediction-input" value={prediction} onChange={(event) => setPrediction(event.target.value)}>
                <option value="">Choose an event…</option>
                {lab.eventTypes
                  .filter((type) => type !== "error")
                  .map((type) => (
                    <option key={type} value={type}>
                      {type.replaceAll("_", " ")}
                    </option>
                  ))}
              </select>
              <button disabled={!prediction || history.some((entry) => entry.seq === activeEvent.seq)} onClick={() => void checkPrediction()}>
                Check prediction
              </button>
            </div>
            {predictionOutcome && <p role="status">{predictionOutcome}</p>}
            {history.length > 0 && (
              <ol aria-label="Prediction results">
                {history.map((entry) => (
                  <li key={entry.seq}>
                    Step {entry.seq + 1}: {entry.correct ? "correct" : "not yet"} · predicted {entry.predicted.replaceAll("_", " ")} → {entry.actual}
                  </li>
                ))}
              </ol>
            )}
            <small>Predictions are judged by the server against the stored run and saved as learning evidence.</small>
          </section>
        )}
        <section className="event-timeline">
          <div className="code-panel-title">
            <span>Execution timeline</span>
            <span>{result ? `${Math.max(cursor + 1, 0)} / ${result.events.length}` : "No run yet"}</span>
          </div>
          {result?.events.length ? (
            <ol>
              {result.events.map((event) => {
                const revealed = !predict || event.seq <= cursor || history.some((entry) => entry.seq === event.seq);
                return (
                  <li key={`${event.seq}-${event.op_id}`} className={event.seq === (predict ? cursor + 1 : cursor) ? "event-active" : ""}>
                    <button
                      disabled={predict && !revealed}
                      onClick={() => {
                        setPlaying(false);
                        setCursor(event.seq);
                      }}
                    >
                      <span className="event-seq">{String(event.seq + 1).padStart(3, "0")}</span>
                      <span className="event-type">{revealed ? event.type : "pending step"}</span>
                      <span className="event-line">line {event.source_line}</span>
                      <span>{revealed ? lab.explain(event) : "Predict the next event before revealing it."}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="timeline-empty">Run a template to create an event trace.</p>
          )}
        </section>
      </section>
    </AppShell>
  );
}
