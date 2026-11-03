"use client";

import { ContactShadows, Environment, Lightformer, OrbitControls, Sparkles } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { REGION_COLORS } from "./brain-colors";
import type { SubjectRendererProps } from "./types";

const CORTEX_REGIONS = ["frontal", "parietal", "temporal", "occipital"] as const;
const PEARL = new THREE.Color("#ece6df");
const GHOST = new THREE.Color("#8d8782");

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

function hash(x: number, y: number, z: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** Smooth 3D value noise in [0, 1]. */
function noise(x: number, y: number, z: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fy = y - yi;
  const fz = z - zi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const w = fz * fz * (3 - 2 * fz);
  const lerp = THREE.MathUtils.lerp;
  const corner = (dx: number, dy: number, dz: number) => hash(xi + dx, yi + dy, zi + dz);
  return lerp(
    lerp(lerp(corner(0, 0, 0), corner(1, 0, 0), u), lerp(corner(0, 1, 0), corner(1, 1, 0), u), v),
    lerp(lerp(corner(0, 0, 1), corner(1, 0, 1), u), lerp(corner(0, 1, 1), corner(1, 1, 1), u), v),
    w,
  );
}

/** Narrow grooves along the noise's mid-level lines: the folds (sulci) between the cortex's ridges. */
function sulcus(x: number, y: number, z: number) {
  const a = Math.pow(1 - Math.abs(noise(x, y, z) * 2 - 1), 7);
  const b = Math.pow(1 - Math.abs(noise(x * 2.1 + 7, y * 2.1, z * 2.1) * 2 - 1), 9) * 0.45;
  return Math.min(1, a + b);
}

/** Which lobe a point of the unit sphere belongs to; x runs front (negative) to back. */
function lobeAt(x: number, y: number, z: number): (typeof CORTEX_REGIONS)[number] {
  if (y < -0.18 && x > -0.62 && x < 0.52 && Math.abs(z) > 0.32) return "temporal";
  if (x < -0.3) return "frontal";
  if (x > 0.5) return "occipital";
  return "parietal";
}

type Part = { geometry: THREE.BufferGeometry; regions: string[]; shade: Float32Array; anchors: Record<string, THREE.Vector3> };

function buildCortex(): Part {
  const source = new THREE.IcosahedronGeometry(1, 56);
  source.deleteAttribute("normal");
  source.deleteAttribute("uv");
  const geometry = mergeVertices(source);
  const position = geometry.getAttribute("position");
  const regions: string[] = [];
  const shade = new Float32Array(position.count);
  const sums: Record<string, THREE.Vector3> = {};
  const counts: Record<string, number> = {};
  const unit = new THREE.Vector3();
  for (let index = 0; index < position.count; index += 1) {
    unit.fromBufferAttribute(position, index).normalize();
    const { x, y, z } = unit;
    let px = x * 1.32;
    let py = y * 0.98;
    const pz = z * 0.9;
    if (py < -0.25) py = -0.25 + (py + 0.25) * 0.55;
    // The temporal lobe hangs below the sides; the frontal pole sits a little lower than the back.
    const temporal = Math.exp(-(((x + 0.05) / 0.5) ** 2)) * smoothstep(-0.05, -0.55, y) * smoothstep(0.3, 0.8, Math.abs(z));
    py -= temporal * 0.2 + smoothstep(-0.4, -1, x) * 0.06;
    px -= temporal * 0.05;
    const fissure = Math.exp(-((z / 0.075) ** 2)) * smoothstep(-0.15, 0.45, y);
    const central = Math.exp(-(((x + 0.3) / 0.035) ** 2)) * smoothstep(-0.25, 0.1, y);
    const lateral = Math.exp(-(((y + 0.18) / 0.04) ** 2)) * smoothstep(0.3, 0.45, Math.abs(z)) * smoothstep(0.55, 0.2, Math.abs(x + 0.05));
    const fold = sulcus(px * 3.1, py * 3.1, pz * 3.1);
    const depth = fold * 0.055 + fissure * 0.17 + central * 0.05 + lateral * 0.07;
    position.setXYZ(index, px - x * depth, py - y * depth, pz - z * depth);
    shade[index] = 1 - Math.min(1, fold * 0.55 + fissure * 0.9 + central * 0.6 + lateral * 0.6);
    const lobe = lobeAt(x, y, z);
    regions.push(lobe);
    (sums[lobe] ??= new THREE.Vector3()).add(new THREE.Vector3(px, py, pz));
    counts[lobe] = (counts[lobe] ?? 0) + 1;
  }
  geometry.computeVertexNormals();
  const anchors: Record<string, THREE.Vector3> = {};
  for (const lobe of CORTEX_REGIONS) {
    const centre = sums[lobe].divideScalar(counts[lobe]);
    // Labels sit on the visible (+z) side of each lobe.
    anchors[lobe] = new THREE.Vector3(centre.x, centre.y + 0.15, 0.95);
  }
  return { geometry, regions, shade, anchors };
}

function buildCerebellum(): Part {
  const source = new THREE.IcosahedronGeometry(1, 36);
  source.deleteAttribute("normal");
  source.deleteAttribute("uv");
  const geometry = mergeVertices(source);
  const position = geometry.getAttribute("position");
  const shade = new Float32Array(position.count);
  const unit = new THREE.Vector3();
  for (let index = 0; index < position.count; index += 1) {
    unit.fromBufferAttribute(position, index).normalize();
    const { x, y, z } = unit;
    // Fine horizontal folia and a shallow groove between the two halves.
    const folia = Math.pow(Math.abs(Math.sin(y * 22 + noise(x * 3, y * 3, z * 3) * 2)), 0.6);
    const vermis = Math.exp(-((z / 0.12) ** 2));
    const depth = (1 - folia) * 0.05 + vermis * 0.08;
    const radius = 1 - depth;
    position.setXYZ(index, x * 0.56 * radius, y * 0.36 * radius, z * 0.78 * radius);
    shade[index] = 0.55 + folia * 0.45 - vermis * 0.3;
  }
  geometry.computeVertexNormals();
  return { geometry, regions: Array(position.count).fill("cerebellum"), shade, anchors: { cerebellum: new THREE.Vector3(0.3, 0.05, 0.75) } };
}

function paint(part: Part, colors: Float32Array, selected: string | null, hovered: string | null, isolated: string | null, cutaway: boolean) {
  const tint = new THREE.Color();
  for (let index = 0; index < part.regions.length; index += 1) {
    const region = part.regions[index];
    const strength = region === selected ? 0.92 : region === hovered ? 0.72 : 0.42;
    tint.copy(PEARL).lerp(new THREE.Color(REGION_COLORS[region]), strength);
    if ((isolated && isolated !== region) || cutaway) tint.lerp(GHOST, 0.75);
    const shade = 0.5 + part.shade[index] * 0.5;
    colors[index * 3] = tint.r * shade;
    colors[index * 3 + 1] = tint.g * shade;
    colors[index * 3 + 2] = tint.b * shade;
  }
}

/** Pushes new vertex colours to the GPU and fades the surface to a ghost when another region is the focus. */
function applyAppearance(material: THREE.MeshPhysicalMaterial, colors: THREE.BufferAttribute, ghost: boolean) {
  colors.needsUpdate = true;
  material.transparent = ghost;
  material.opacity = ghost ? 0.22 : 1;
  material.depthWrite = !ghost;
  material.needsUpdate = true;
}

function RegionSurface({
  part,
  selected,
  hovered,
  isolated,
  cutaway,
  onHover,
  onSelect,
  ...props
}: {
  part: Part;
  selected: string | null;
  hovered: string | null;
  isolated: string | null;
  cutaway: boolean;
  onHover: (region: string | null) => void;
  onSelect: (region: string) => void;
} & Omit<React.ComponentProps<"group">, "onSelect">) {
  const colors = useMemo(() => {
    const attribute = new THREE.BufferAttribute(new Float32Array(part.regions.length * 3), 3);
    part.geometry.setAttribute("color", attribute);
    return attribute;
  }, [part]);
  const material = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        roughness: 0.5,
        clearcoat: 0.55,
        clearcoatRoughness: 0.42,
        sheen: 0.6,
        sheenRoughness: 0.55,
        sheenColor: new THREE.Color("#ffd9c2"),
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => {
    paint(part, colors.array as Float32Array, selected, hovered, isolated, cutaway);
    applyAppearance(material, colors, cutaway || (isolated !== null && !part.regions.includes(isolated)));
  }, [part, colors, material, selected, hovered, isolated, cutaway]);
  const regionOf = (event: { face?: THREE.Face | null }) => (event.face ? part.regions[event.face.a] : null);
  return (
    <group {...props}>
      <mesh
        geometry={part.geometry}
        material={material}
        onPointerMove={(event) => {
          event.stopPropagation();
          onHover(regionOf(event));
        }}
        onPointerOut={() => onHover(null)}
        onClick={(event) => {
          event.stopPropagation();
          const region = regionOf(event);
          if (region) onSelect(region);
        }}
      />
    </group>
  );
}

function Brainstem({ active, ghost, onSelect, onHover }: { active: boolean; ghost: boolean; onSelect: () => void; onHover: (on: boolean) => void }) {
  const color = REGION_COLORS.brainstem;
  return (
    <mesh
      position={[0.34, -0.98, 0]}
      rotation={[0, 0, 0.28]}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        onHover(true);
      }}
      onPointerOut={() => onHover(false)}
    >
      <cylinderGeometry args={[0.19, 0.12, 0.95, 40, 1]} />
      <meshPhysicalMaterial
        color={new THREE.Color(PEARL).lerp(new THREE.Color(color), active ? 0.9 : 0.5)}
        roughness={0.45}
        clearcoat={0.5}
        transparent={ghost}
        opacity={ghost ? 0.18 : 1}
        depthWrite={!ghost}
      />
    </mesh>
  );
}

/** The hippocampus sits inside the temporal lobe; it glows through the cortex when it is the selected region. */
function Hippocampus({ active, onSelect }: { active: boolean; onSelect: () => void }) {
  const geometry = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.42, -0.42, 0.5),
      new THREE.Vector3(-0.12, -0.36, 0.56),
      new THREE.Vector3(0.18, -0.24, 0.52),
      new THREE.Vector3(0.36, -0.04, 0.4),
      new THREE.Vector3(0.3, 0.1, 0.28),
    ]);
    return new THREE.TubeGeometry(curve, 64, 0.075, 16, false);
  }, []);
  const material = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ clock }) => {
    if (material.current) material.current.emissiveIntensity = active ? 0.9 + Math.sin(clock.elapsedTime * 3) * 0.25 : 0.25;
  });
  return (
    <mesh
      geometry={geometry}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
    >
      <meshStandardMaterial ref={material} color={REGION_COLORS.hippocampus} emissive={REGION_COLORS.hippocampus} roughness={0.35} toneMapped={false} />
    </mesh>
  );
}

let glowTexture: THREE.Texture | null = null;
function getGlowTexture() {
  if (glowTexture) return glowTexture;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (context) {
    const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, "rgba(255,255,255,1)");
    gradient.addColorStop(0.35, "rgba(255,255,255,0.35)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
  }
  glowTexture = new THREE.CanvasTexture(canvas);
  return glowTexture;
}

/** A lit pedestal under the model with a slow pulse ring in the selected region's colour. */
function Pedestal({ color, motion }: { color: string; motion: number }) {
  const ring = useRef<THREE.Mesh>(null);
  const pulse = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    const phase = (clock.elapsedTime * 0.5 * motion) % 1;
    ring.current?.scale.setScalar(1 + phase * 0.35);
    if (pulse.current) pulse.current.opacity = motion ? (1 - phase) * 0.5 : 0;
  });
  return (
    <group position={[0, -1.5, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[5, 5]} />
        <meshBasicMaterial map={getGlowTexture()} color={color} transparent opacity={0.28} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
        <ringGeometry args={[1.52, 1.56, 96]} />
        <meshBasicMaterial color={color} transparent opacity={0.85} toneMapped={false} />
      </mesh>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
        <ringGeometry args={[1.56, 1.6, 96]} />
        <meshBasicMaterial ref={pulse} color={color} transparent opacity={0} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}

function BrainModel({
  selectedRegionId,
  isolatedRegionId,
  onSelectRegion,
  gestureCommand,
  motion,
  labelRef,
}: SubjectRendererProps & { motion: number; labelRef: React.RefObject<HTMLDivElement | null> }) {
  const cortex = useMemo(() => buildCortex(), []);
  const cerebellum = useMemo(() => buildCerebellum(), []);
  const [hovered, setHovered] = useState<string | null>(null);
  const group = useRef<THREE.Group>(null);
  const born = useRef<number | null>(null);
  const zoom = useRef(1);
  const cutaway = selectedRegionId === "hippocampus";
  const anchorPoint = useRef<THREE.Object3D>(null);
  const projected = useMemo(() => new THREE.Vector3(), []);
  const ghostOthers = (id: string) => (isolatedRegionId !== null && isolatedRegionId !== id) || cutaway;

  useEffect(() => {
    const root = group.current;
    if (!root || !gestureCommand) return;
    if (gestureCommand.kind === "rotate") {
      root.rotation.y += ((gestureCommand.x ?? 0.5) - 0.5) * 0.8;
      root.rotation.x += ((gestureCommand.y ?? 0.5) - 0.5) * 0.4;
    }
    if (gestureCommand.kind === "zoom") zoom.current = THREE.MathUtils.clamp(zoom.current + (gestureCommand.delta ?? 0) * 0.8, 0.75, 1.35);
  }, [gestureCommand]);

  useEffect(() => {
    document.body.style.cursor = hovered ? "pointer" : "";
    return () => {
      document.body.style.cursor = "";
    };
  }, [hovered]);

  // The model rises and settles into place when the lab opens.
  useFrame(({ clock }) => {
    const root = group.current;
    if (!root) return;
    born.current ??= clock.elapsedTime;
    const t = motion ? THREE.MathUtils.clamp((clock.elapsedTime - born.current) / 1.1, 0, 1) : 1;
    const ease = 1 - Math.pow(1 - t, 3);
    root.scale.setScalar((0.82 + ease * 0.18) * zoom.current);
    root.position.y = (1 - ease) * -0.35 + Math.sin(clock.elapsedTime * 1.1) * 0.025 * motion;
  });

  // The region's name follows its anchor on screen as the model turns.
  useFrame(({ camera, size }) => {
    const label = labelRef.current;
    const point = anchorPoint.current;
    if (!label) return;
    if (!point) {
      label.style.opacity = "0";
      return;
    }
    point.getWorldPosition(projected).project(camera);
    const x = (projected.x * 0.5 + 0.5) * size.width;
    const y = (-projected.y * 0.5 + 0.5) * size.height;
    label.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
    label.style.opacity = projected.z < 1 ? "1" : "0";
  });

  const anchor =
    selectedRegionId === "hippocampus"
      ? new THREE.Vector3(-0.05, -0.2, 0.75)
      : selectedRegionId === "brainstem"
        ? new THREE.Vector3(0.48, -1.12, 0.3)
        : selectedRegionId === "cerebellum"
          ? new THREE.Vector3(1.12, -0.5, 0.7)
          : selectedRegionId
            ? cortex.anchors[selectedRegionId]
            : null;

  return (
    <group ref={group}>
      <RegionSurface
        part={cortex}
        selected={selectedRegionId}
        hovered={hovered}
        isolated={isolatedRegionId}
        cutaway={cutaway}
        onHover={setHovered}
        onSelect={onSelectRegion}
      />
      <RegionSurface
        part={cerebellum}
        position={[0.82, -0.64, 0]}
        rotation={[0, 0, -0.2]}
        selected={selectedRegionId}
        hovered={hovered}
        isolated={isolatedRegionId}
        cutaway={cutaway}
        onHover={setHovered}
        onSelect={onSelectRegion}
      />
      <Brainstem
        active={selectedRegionId === "brainstem" || hovered === "brainstem"}
        ghost={ghostOthers("brainstem")}
        onSelect={() => onSelectRegion("brainstem")}
        onHover={(on) => setHovered(on ? "brainstem" : null)}
      />
      <Hippocampus active={cutaway} onSelect={() => onSelectRegion("hippocampus")} />
      {anchor && <object3D ref={anchorPoint} position={anchor} />}
    </group>
  );
}

export default function BrainScene(props: SubjectRendererProps) {
  const reduced = useReducedMotion();
  const motion = reduced ? 0 : 1;
  const accent = REGION_COLORS[props.selectedRegionId ?? "frontal"] ?? REGION_COLORS.frontal;
  const labelRef = useRef<HTMLDivElement>(null);
  const selected = props.regions.find((region) => region.id === props.selectedRegionId) ?? null;
  return (
    <div className="brain-stage">
      <Canvas dpr={[1, 1.75]} camera={{ position: [-3.1, 1.35, 4.7], fov: 36 }} gl={{ alpha: true, antialias: true }}>
        <ambientLight intensity={0.35} />
        <directionalLight position={[-3, 5, 4]} intensity={1.6} />
        <directionalLight position={[4, 1, -4]} intensity={1.4} color="#ff9a5c" />
        <pointLight position={[0, -1.2, 1.8]} intensity={3} distance={5} color={accent} />
        {/* Lightformers bake a studio environment locally, so reflections need no HDR download. */}
        <Environment resolution={256} frames={1}>
          <Lightformer form="rect" intensity={2.2} position={[0, 5, -6]} scale={[10, 3, 1]} color="#ffffff" />
          <Lightformer form="rect" intensity={1.2} position={[-6, 1, 1]} rotation-y={Math.PI / 2} scale={[10, 1.2, 1]} color="#ffe3d1" />
          <Lightformer form="rect" intensity={1.4} position={[6, 1, 1]} rotation-y={-Math.PI / 2} scale={[10, 1.2, 1]} color="#ff9a5c" />
          <Lightformer form="ring" intensity={1.6} position={[2, 5, 5]} scale={2.5} color="#ffffff" />
        </Environment>
        <group position={[0, 0.2, 0]}>
          <BrainModel {...props} motion={motion} labelRef={labelRef} />
          <Pedestal color={accent} motion={motion} />
          <ContactShadows position={[0, -1.49, 0]} opacity={0.45} scale={6} blur={2.6} far={2.5} />
          <Sparkles count={36} scale={[5, 3, 5]} position={[0, 0.2, 0]} size={2.2} speed={0.25 * motion} opacity={0.45} color="#ffb98c" />
        </group>
        <OrbitControls
          makeDefault
          enablePan={false}
          minDistance={3.5}
          maxDistance={8.5}
          maxPolarAngle={Math.PI / 1.8}
          autoRotate={!reduced}
          autoRotateSpeed={0.55}
          enableDamping
          target={[0, -0.3, 0]}
        />
      </Canvas>
      {selected && (
        <div ref={labelRef} className="brain-label" style={{ "--c": REGION_COLORS[selected.id] } as React.CSSProperties} aria-hidden="true">
          {selected.name}
        </div>
      )}
    </div>
  );
}
