"use client";

import dynamic from "next/dynamic";
import { Component } from "react";
import type { ReactNode } from "react";

import { REGION_COLORS } from "./brain-colors";
import type { SubjectModule, SubjectRegion, SubjectRendererProps } from "./types";

// The WebGL scene loads only in the browser, after the page is interactive.
const BrainScene = dynamic(() => import("./brain-scene"), { ssr: false, loading: () => <div className="brain-loading">Preparing the 3D model…</div> });

const regions: SubjectRegion[] = [
  {
    id: "frontal",
    name: "Frontal lobe",
    description: "Front region in this simplified view.",
    function: "Often involved in planning, decision making, and voluntary movement.",
    relatedConcepts: ["planning", "movement"],
    simplificationNote: "Shown as one smooth region; the real frontal lobe contains many distinct areas.",
  },
  {
    id: "parietal",
    name: "Parietal lobe",
    description: "Upper rear region in this simplified view.",
    function: "Helps integrate sensory information, including touch and spatial awareness.",
    relatedConcepts: ["sensory integration", "touch"],
    simplificationNote: "Boundaries and sensory maps are simplified for learning.",
  },
  {
    id: "temporal",
    name: "Temporal lobe",
    description: "Side region in this simplified view.",
    function: "Involved in hearing, language, and aspects of memory.",
    relatedConcepts: ["hearing", "memory"],
    simplificationNote: "Functions are distributed and not limited to this single region.",
  },
  {
    id: "occipital",
    name: "Occipital lobe",
    description: "Rear region in this simplified view.",
    function: "Plays a major role in processing visual information.",
    relatedConcepts: ["vision", "visual processing"],
    simplificationNote: "Visual processing uses networks beyond the occipital lobe.",
  },
  {
    id: "cerebellum",
    name: "Cerebellum",
    description: "Lower rear structure in this simplified view.",
    function: "Supports coordination, balance, and learned movement patterns.",
    relatedConcepts: ["coordination", "balance"],
    simplificationNote: "The folded surface and internal circuitry are not represented anatomically.",
  },
  {
    id: "brainstem",
    name: "Brainstem",
    description: "Lower connecting structure in this simplified view.",
    function: "Supports essential automatic functions and connects major pathways.",
    relatedConcepts: ["automatic functions", "pathways"],
    simplificationNote: "This diagram does not show the brainstem's subdivisions.",
  },
  {
    id: "hippocampus",
    name: "Hippocampus",
    description: "Internal structure, revealed through this cutaway marker.",
    function: "Contributes to forming and organizing many kinds of memory.",
    relatedConcepts: ["memory formation", "learning"],
    simplificationNote: "Its shape and position are a schematic cue, not an anatomical model.",
  },
];

function Brain2DFallback({ regions: regionList, onSelectRegion }: SubjectRendererProps) {
  return (
    <div className="brain-fallback">
      <svg viewBox="0 0 620 280" role="img" aria-label="Simplified brain region diagram">
        <path
          d="M90 150 C70 95 110 50 170 55 C205 20 260 35 287 54 C325 24 376 37 398 66 C450 43 507 76 512 119 C560 143 536 197 497 203 C470 241 420 230 395 213 C357 246 306 233 282 211 C239 243 193 221 178 205 C128 220 91 190 90 150Z"
          fill="var(--surface-raised)"
          stroke="var(--line-strong)"
          strokeWidth="3"
        />
        {regionList.map((region, index) => (
          <g
            key={region.id}
            role="button"
            tabIndex={0}
            aria-label={`Select ${region.name}`}
            onClick={() => onSelectRegion(region.id)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onSelectRegion(region.id);
              }
            }}
          >
            <circle cx={140 + index * 53} cy={115 + (index % 2) * 55} r="18" fill={REGION_COLORS[region.id] ?? "var(--accent)"} />
            <text x={140 + index * 53} y={122 + (index % 2) * 55} textAnchor="middle" fill="#160b04" fontSize="12" fontWeight="700">
              {index + 1}
            </text>
          </g>
        ))}
      </svg>
      <p>2D fallback view. Select a numbered region or use the accessible region list.</p>
    </div>
  );
}

class RendererBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function BrainRenderer(props: SubjectRendererProps) {
  return (
    <RendererBoundary fallback={<Brain2DFallback {...props} />}>
      <div className="brain-canvas">
        <BrainScene {...props} />
      </div>
    </RendererBoundary>
  );
}

export function makeBrainModule(actions: SubjectModule["actions"]): SubjectModule {
  return { id: "brain", title: "Brain: a simplified map", regions, renderer: BrainRenderer, actions };
}

export function brainModuleRegions() {
  return regions;
}
