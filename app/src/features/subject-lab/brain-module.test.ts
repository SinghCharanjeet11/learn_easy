import { describe, expect, it } from "vitest";
import { brainModuleRegions } from "./brain-module";
import { useTutorContext } from "@/stores/tutor-context";

describe("Brain SubjectModule region contract", () => {
  it("maps every stable region id to complete learning metadata", () => {
    const regions = brainModuleRegions();
    expect(regions.map((region) => region.id)).toEqual(["frontal", "parietal", "temporal", "occipital", "cerebellum", "brainstem", "hippocampus"]);
    for (const region of regions) {
      expect(region.name.length).toBeGreaterThan(0);
      expect(region.description.length).toBeGreaterThan(0);
      expect(region.function.length).toBeGreaterThan(0);
      expect(region.relatedConcepts.length).toBeGreaterThan(0);
      expect(region.simplificationNote.length).toBeGreaterThan(0);
    }
  });
  it("stores stable region id in tutor context", () => {
    const region = brainModuleRegions()[0];
    useTutorContext.getState().setRegion({ regionId: region.id, regionName: region.name, description: region.function });
    expect(useTutorContext.getState().region?.regionId).toBe(region.id);
  });
});
