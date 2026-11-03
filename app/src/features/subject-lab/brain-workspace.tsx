"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { learningApi, type AssessmentResult } from "@/features/learning/api";
import { errorMessage } from "@/lib/http";
import { useTutorContext } from "@/stores/tutor-context";
import { GestureControls } from "./gesture-controls";
import type { GestureCommand } from "./gesture-mapper";
import { REGION_COLORS } from "./brain-colors";
import { makeBrainModule } from "./brain-module";
import type { SubjectModule } from "./types";

export function BrainWorkspace() {
  const [selectedId, setSelectedId] = useState<string | null>("frontal");
  const [isolatedId, setIsolatedId] = useState<string | null>(null);
  const [gestureCommand, setGestureCommand] = useState<GestureCommand | null>(null);
  const [gesturePaused, setGesturePaused] = useState(false);
  const [quizRegionId, setQuizRegionId] = useState("frontal");
  const [quizAnswer, setQuizAnswer] = useState("frontal");
  const [teachBack, setTeachBack] = useState("");
  const [assessment, setAssessment] = useState<AssessmentResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const setTutorRegion = useTutorContext((state) => state.setRegion);
  const brain: SubjectModule = useMemo(
    () =>
      makeBrainModule({
        highlight: (id) => {
          setSelectedId(id);
          setIsolatedId(null);
        },
        isolate: (id) => {
          setSelectedId(id);
          setIsolatedId(id);
        },
        reveal: (id) => {
          setSelectedId(id);
          setIsolatedId(null);
        },
      }),
    [],
  );
  const regions = brain.regions;
  const selectedRegion = regions.find((region) => region.id === selectedId) ?? null;
  const quizRegion = regions.find((region) => region.id === quizRegionId) ?? regions[0];
  const Renderer = brain.renderer;

  function selectRegion(id: string) {
    if (regions.some((region) => region.id === id)) setSelectedId(id);
  }

  function onGesture(command: GestureCommand) {
    if (command.kind === "pause") {
      setGesturePaused(true);
      setGestureCommand(null);
      return;
    }
    setGesturePaused(false);
    setGestureCommand(command);
    if (command.kind === "select" || command.kind === "highlight") {
      const index = Math.min(regions.length - 1, Math.floor((command.x ?? 0.5) * regions.length));
      const region = regions[index];
      if (region) selectRegion(region.id);
    }
  }

  async function submitSpatial(kind: "quiz" | "teach_back") {
    if (!quizRegion) return;
    setBusy(true);
    setError("");
    try {
      // Identification is judged by the server comparing region ids; explanations use the teach-back rubric.
      const result =
        kind === "quiz"
          ? await learningApi.spatialAnswer(quizRegion.id, quizAnswer)
          : await learningApi.submit({ concept_id: `brain-${quizRegion.id}`, kind, response: teachBack });
      setAssessment(result);
    } catch (reason) {
      setError(errorMessage(reason, "Spatial assessment could not be saved"));
    } finally {
      setBusy(false);
    }
  }

  function askTutor() {
    if (!selectedRegion) return;
    setTutorRegion({ regionId: selectedRegion.id, regionName: selectedRegion.name, description: selectedRegion.function });
    router.push("/tutor");
  }

  return (
    <AppShell>
      <header className="page-header">
        <div className="welcome-row">
          <span className="eyebrow">SPATIAL LEARNING · {brain.title.toUpperCase()}</span>
        </div>
        <h1>Explore a simplified brain map</h1>
        <p>This educational schematic is simplified and not a clinically accurate anatomical model or medical advice.</p>
      </header>
      {error && <ErrorState message={error} />}
      <div className="subject-layout">
        <section className="subject-visual-panel">
          <div className="subject-view-toolbar">
            <span>Drag to orbit · scroll to zoom · click a lobe to select it</span>
            <button className="quiet-button" onClick={() => setIsolatedId(null)}>
              Reveal all regions
            </button>
          </div>
          <Renderer
            regions={regions}
            selectedRegionId={selectedId}
            isolatedRegionId={isolatedId}
            onSelectRegion={selectRegion}
            gestureCommand={gesturePaused ? null : gestureCommand}
          />
          <div className="region-action-row">
            {selectedRegion && (
              <>
                <button className="quiet-button" onClick={() => brain.actions.highlight(selectedRegion.id)}>
                  Highlight
                </button>
                <button className="quiet-button" onClick={() => brain.actions.isolate(selectedRegion.id)}>
                  Isolate
                </button>
                <button className="quiet-button" onClick={() => brain.actions.reveal(selectedRegion.id)}>
                  Reveal
                </button>
                <button className="primary-button" onClick={askTutor}>
                  Ask the tutor about this region
                </button>
              </>
            )}
          </div>
          <GestureControls onCommand={onGesture} />
          {gesturePaused && (
            <p role="status" className="gesture-last">
              Gesture input paused. Mouse, touch, and keyboard controls remain available.
            </p>
          )}
        </section>
        <aside className="region-sidebar">
          <section className="panel">
            <h2>Region list</h2>
            <p>All region information is available without using the 3D view.</p>
            <ul className="region-list">
              {regions.map((region) => (
                <li key={region.id}>
                  <button aria-pressed={selectedId === region.id} onClick={() => brain.actions.highlight(region.id)}>
                    <i className="region-swatch" style={{ background: REGION_COLORS[region.id] }} aria-hidden="true" />
                    <strong>{region.name}</strong>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          {selectedRegion ? (
            <section className="panel region-details" aria-live="polite">
              <span className="eyebrow">REGION · {selectedRegion.id}</span>
              <h2>{selectedRegion.name}</h2>
              <p>{selectedRegion.description}</p>
              <h3>Function (simplified)</h3>
              <p>{selectedRegion.function}</p>
              <h3>Related concepts</h3>
              <p>{selectedRegion.relatedConcepts.join(" · ")}</p>
              <small>{selectedRegion.simplificationNote}</small>
            </section>
          ) : (
            <EmptyState title="Select a region" description="Choose a region in the model or the accessible list." />
          )}
          <section className="panel spatial-quiz">
            <h2>Spatial mini-quiz</h2>
            <label className="learning-label">
              Function to identify
              <select value={quizRegionId} onChange={(event) => setQuizRegionId(event.target.value)}>
                {regions.map((region) => (
                  <option key={region.id} value={region.id}>
                    {region.function}
                  </option>
                ))}
              </select>
            </label>
            <label className="learning-label">
              Region
              <select value={quizAnswer} onChange={(event) => setQuizAnswer(event.target.value)}>
                {regions.map((region) => (
                  <option key={region.id} value={region.id}>
                    {region.name}
                  </option>
                ))}
              </select>
            </label>
            <button className="quiet-button" disabled={busy} onClick={() => void submitSpatial("quiz")}>
              Record identification
            </button>
            <label className="learning-label">
              Explain {quizRegion.name}
              <textarea
                value={teachBack}
                onChange={(event) => setTeachBack(event.target.value)}
                rows={3}
                placeholder="Explain one role and a simplification."
              />
            </label>
            <button className="primary-button" disabled={busy || !teachBack.trim()} onClick={() => void submitSpatial("teach_back")}>
              Record explanation
            </button>
            {assessment && (
              <p className="assessment-feedback" role="status">
                {assessment.feedback} State: {assessment.evidence_state}
              </p>
            )}
            <Link href="/learning">View stored evidence</Link>
          </section>
        </aside>
      </div>
    </AppShell>
  );
}
