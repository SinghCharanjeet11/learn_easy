import { describe, expect, it } from "vitest";
import { GestureMapper, type Landmark, type LandmarkHand } from "./gesture-mapper";

function hand(kind: "open" | "pinch" | "point" | "fist", confidence = 0.95, offset = 0): LandmarkHand {
  const landmarks: Landmark[] = Array.from({ length: 21 }, (_, index) => ({ x: 0.5 + offset, y: 0.5 + index * 0.001 }));
  landmarks[0] = { x: 0.5 + offset, y: 0.8 };
  const tips = [4, 8, 12, 16, 20];
  tips.forEach((tip, index) => {
    landmarks[tip] = {
      x: 0.5 + offset + (kind === "open" || (kind === "point" && index === 1) ? (index - 2) * 0.09 : 0.01),
      y: kind === "open" || (kind === "point" && index === 1) ? 0.25 : 0.79,
    };
  });
  if (kind === "pinch") {
    landmarks[4] = { x: 0.5 + offset, y: 0.49 };
    landmarks[8] = { x: 0.51 + offset, y: 0.49 };
  }
  return { landmarks, confidence };
}

describe("GestureMapper", () => {
  it("requires stable frames and applies debounce", () => {
    const mapper = new GestureMapper(0.7, 350, 2);
    expect(mapper.mapFrame([hand("open")], 1000)).toBeNull();
    expect(mapper.mapFrame([hand("open")], 1100)?.kind).toBe("rotate");
    expect(mapper.mapFrame([hand("open")], 1200)).toBeNull();
  });
  it("maps pinch, index point, and fist to their commands", () => {
    for (const [fixture, expected] of [
      ["pinch", "select"],
      ["point", "highlight"],
      ["fist", "pause"],
    ] as const) {
      const mapper = new GestureMapper();
      mapper.mapFrame([hand(fixture)], 1000);
      expect(mapper.mapFrame([hand(fixture)], 1400)?.kind).toBe(expected);
    }
  });
  it("does not trigger on low confidence and recognizes two-hand zoom", () => {
    const mapper = new GestureMapper();
    expect(mapper.mapFrame([hand("open", 0.2)], 1000)).toBeNull();
    mapper.mapFrame([hand("open", 0.95, 0), hand("open", 0.95, 0.2)], 2000);
    expect(mapper.mapFrame([hand("open", 0.95, 0), hand("open", 0.95, 0.4)], 2400)).toBeNull();
    expect(mapper.mapFrame([hand("open", 0.95, 0), hand("open", 0.95, 0.6)], 2800)?.kind).toBe("zoom");
  });
});
