"use client";

import dynamic from "next/dynamic";
import { Component, useEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import type { Group } from "three";
import type { SubjectModule, SubjectRegion, SubjectRendererProps } from "./types";

const Canvas = dynamic(() => import("@react-three/fiber").then((library) => library.Canvas), { ssr: false });
const OrbitControls = dynamic(() => import("@react-three/drei").then((library) => library.OrbitControls), { ssr: false });

const regions: SubjectRegion[] = [
  { id: "frontal", name: "Frontal lobe", description: "Front region in this simplified view.", function: "Often involved in planning, decision making, and voluntary movement.", relatedConcepts: ["planning", "movement"], simplificationNote: "Shown as one smooth region; the real frontal lobe contains many distinct areas." },
  { id: "parietal", name: "Parietal lobe", description: "Upper rear region in this simplified view.", function: "Helps integrate sensory information, including touch and spatial awareness.", relatedConcepts: ["sensory integration", "touch"], simplificationNote: "Boundaries and sensory maps are simplified for learning." },
  { id: "temporal", name: "Temporal lobe", description: "Side region in this simplified view.", function: "Involved in hearing, language, and aspects of memory.", relatedConcepts: ["hearing", "memory"], simplificationNote: "Functions are distributed and not limited to this single region." },
  { id: "occipital", name: "Occipital lobe", description: "Rear region in this simplified view.", function: "Plays a major role in processing visual information.", relatedConcepts: ["vision", "visual processing"], simplificationNote: "Visual processing uses networks beyond the occipital lobe." },
  { id: "cerebellum", name: "Cerebellum", description: "Lower rear structure in this simplified view.", function: "Supports coordination, balance, and learned movement patterns.", relatedConcepts: ["coordination", "balance"], simplificationNote: "The folded surface and internal circuitry are not represented anatomically." },
  { id: "brainstem", name: "Brainstem", description: "Lower connecting structure in this simplified view.", function: "Supports essential automatic functions and connects major pathways.", relatedConcepts: ["automatic functions", "pathways"], simplificationNote: "This diagram does not show the brainstem's subdivisions." },
  { id: "hippocampus", name: "Hippocampus", description: "Internal structure, revealed through this cutaway marker.", function: "Contributes to forming and organizing many kinds of memory.", relatedConcepts: ["memory formation", "learning"], simplificationNote: "Its shape and position are a schematic cue, not an anatomical model." },
];

function BrainMeshes({ selectedRegionId, isolatedRegionId, onSelectRegion, gestureCommand }: SubjectRendererProps) {
  const group = useRef<Group>(null);
  const items = useMemo(() => [
    { id: "frontal", position: [-0.75, 0.25, 0.05] as [number, number, number], scale: [0.85, 0.75, 0.48] as [number, number, number], color: "#58a6ff" },
    { id: "parietal", position: [0.05, 0.62, 0] as [number, number, number], scale: [0.8, 0.55, 0.46] as [number, number, number], color: "#52c7be" },
    { id: "temporal", position: [0.04, -0.18, 0.13] as [number, number, number], scale: [0.82, 0.48, 0.5] as [number, number, number], color: "#b18cff" },
    { id: "occipital", position: [0.78, 0.27, -0.02] as [number, number, number], scale: [0.6, 0.62, 0.47] as [number, number, number], color: "#ef9f68" },
    { id: "cerebellum", position: [0.83, -0.42, -0.3] as [number, number, number], scale: [0.48, 0.34, 0.36] as [number, number, number], color: "#e27ba7" },
    { id: "brainstem", position: [0.23, -0.8, -0.12] as [number, number, number], scale: [0.2, 0.57, 0.22] as [number, number, number], color: "#f2c56c" },
    { id: "hippocampus", position: [-0.08, -0.02, 0.48] as [number, number, number], scale: [0.22, 0.12, 0.1] as [number, number, number], color: "#ff7f50" },
  ], []);
  useEffect(() => {
    const root = group.current;
    if (!root) return;
    if (gestureCommand?.kind === "rotate") {
      root.rotation.y += ((gestureCommand.x ?? 0.5) - 0.5) * 0.8;
      root.rotation.x += ((gestureCommand.y ?? 0.5) - 0.5) * 0.4;
    }
    if (gestureCommand?.kind === "zoom") {
      const next = Math.min(1.35, Math.max(0.75, root.scale.x + (gestureCommand.delta ?? 0) * 0.8));
      root.scale.setScalar(next);
    }
  }, [gestureCommand]);
  return <>
    <ambientLight intensity={1.4} /><directionalLight position={[3, 4, 5]} intensity={2.1} />
    <group ref={group}>{items.map((item) => {
      const hidden = isolatedRegionId !== null && isolatedRegionId !== item.id;
      return <mesh key={item.id} name={item.id} position={item.position} scale={item.scale} onClick={(event) => { event.stopPropagation(); onSelectRegion(event.object.name); }}>
        <sphereGeometry args={[1, 32, 24]} /><meshStandardMaterial color={item.color} roughness={0.68} transparent opacity={hidden ? 0.13 : 0.9} emissive={selectedRegionId === item.id ? item.color : "#000000"} emissiveIntensity={selectedRegionId === item.id ? 0.35 : 0} />
      </mesh>;
    })}</group>
    <OrbitControls makeDefault enablePan enableZoom minDistance={3} maxDistance={9} />
  </>;
}

function Brain2DFallback({ regions: regionList, onSelectRegion }: SubjectRendererProps) {
  return <div className="brain-fallback"><svg viewBox="0 0 620 280" role="img" aria-label="Simplified brain region diagram">
    <path d="M90 150 C70 95 110 50 170 55 C205 20 260 35 287 54 C325 24 376 37 398 66 C450 43 507 76 512 119 C560 143 536 197 497 203 C470 241 420 230 395 213 C357 246 306 233 282 211 C239 243 193 221 178 205 C128 220 91 190 90 150Z" fill="#182c42" stroke="#5d819d" strokeWidth="3" />
    {regionList.map((region, index) => <g key={region.id} role="button" tabIndex={0} aria-label={`Select ${region.name}`} onClick={() => onSelectRegion(region.id)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelectRegion(region.id); } }}><circle cx={140 + index * 53} cy={115 + (index % 2) * 55} r="18" fill="#438eaa" stroke="#d5f1ff" /><text x={140 + index * 53} y={122 + (index % 2) * 55} textAnchor="middle" fill="white" fontSize="12">{index + 1}</text></g>)}
  </svg><p>2D fallback view. Select a numbered region or use the accessible region list.</p></div>;
}

class RendererBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function BrainRenderer(props: SubjectRendererProps) {
  return <RendererBoundary fallback={<Brain2DFallback {...props} />}><div className="brain-canvas"><Canvas camera={{ position: [0, 0, 4.1], fov: 46 }}><BrainMeshes {...props} /></Canvas></div></RendererBoundary>;
}

export function makeBrainModule(actions: SubjectModule["actions"]): SubjectModule {
  return { id: "brain", title: "Brain: a simplified map", regions, renderer: BrainRenderer, actions };
}

export function brainModuleRegions() { return regions; }
