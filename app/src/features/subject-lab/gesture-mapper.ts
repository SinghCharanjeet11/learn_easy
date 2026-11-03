export interface Landmark {
  x: number;
  y: number;
  z?: number;
}
export interface LandmarkHand {
  landmarks: Landmark[];
  confidence: number;
}
export type GestureKind = "rotate" | "select" | "zoom" | "highlight" | "pause";
export interface GestureCommand {
  kind: GestureKind;
  confidence: number;
  x?: number;
  y?: number;
  delta?: number;
}

const distance = (a: Landmark, b: Landmark) => Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
const center = (landmarks: Landmark[]) => ({
  x: landmarks.reduce((sum, point) => sum + point.x, 0) / landmarks.length,
  y: landmarks.reduce((sum, point) => sum + point.y, 0) / landmarks.length,
});

export class GestureMapper {
  private counts = new Map<GestureKind, number>();
  private lastEmit = 0;
  private previousHandDistance: number | null = null;
  private smoothedCenter: { x: number; y: number } | null = null;
  constructor(
    private readonly confidenceThreshold = 0.72,
    private readonly debounceMs = 350,
    private readonly stableFrames = 2,
  ) {}

  mapFrame(hands: LandmarkHand[], nowMs: number): GestureCommand | null {
    if (!hands.length || hands.some((hand) => hand.confidence < this.confidenceThreshold || hand.landmarks.length < 21)) {
      this.counts.clear();
      this.previousHandDistance = null;
      return null;
    }
    const primary = hands[0].landmarks;
    const point = center(primary);
    this.smoothedCenter = this.smoothedCenter ? { x: this.smoothedCenter.x * 0.65 + point.x * 0.35, y: this.smoothedCenter.y * 0.65 + point.y * 0.35 } : point;
    let candidate: GestureCommand | null = null;

    if (hands.length >= 2) {
      const handDistance = distance(center(hands[0].landmarks) as Landmark, center(hands[1].landmarks) as Landmark);
      if (this.previousHandDistance !== null && Math.abs(handDistance - this.previousHandDistance) > 0.012)
        candidate = { kind: "zoom", confidence: Math.min(hands[0].confidence, hands[1].confidence), delta: handDistance - this.previousHandDistance };
      this.previousHandDistance = handDistance;
    } else this.previousHandDistance = null;

    const wrist = primary[0];
    const extended = [4, 8, 12, 16, 20].map((tip) => distance(primary[tip], wrist) > 0.23);
    const pinchDistance = distance(primary[4], primary[8]);
    if (!candidate && extended[1] && pinchDistance < 0.075)
      candidate = { kind: "select", confidence: hands[0].confidence, x: this.smoothedCenter.x, y: this.smoothedCenter.y };
    else if (!candidate && extended.slice(1).every(Boolean) && extended[0])
      candidate = { kind: "rotate", confidence: hands[0].confidence, x: this.smoothedCenter.x, y: this.smoothedCenter.y };
    else if (!candidate && extended[1] && !extended[2] && !extended[3] && !extended[4])
      candidate = { kind: "highlight", confidence: hands[0].confidence, x: this.smoothedCenter.x, y: this.smoothedCenter.y };
    else if (!candidate && extended.every((isExtended) => !isExtended)) candidate = { kind: "pause", confidence: hands[0].confidence };

    if (!candidate) {
      this.counts.clear();
      return null;
    }
    for (const kind of this.counts.keys()) if (kind !== candidate.kind) this.counts.delete(kind);
    const count = (this.counts.get(candidate.kind) ?? 0) + 1;
    this.counts.set(candidate.kind, count);
    if (count < this.stableFrames || nowMs - this.lastEmit < this.debounceMs) return null;
    this.lastEmit = nowMs;
    this.counts.set(candidate.kind, 0);
    return candidate;
  }
}
