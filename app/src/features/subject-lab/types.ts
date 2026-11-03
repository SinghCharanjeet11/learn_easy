import type { ComponentType } from "react";
import type { GestureCommand } from "./gesture-mapper";

export interface SubjectRegion {
  id: string;
  name: string;
  description: string;
  function: string;
  relatedConcepts: string[];
  simplificationNote: string;
}

export interface SubjectRendererProps {
  regions: SubjectRegion[];
  selectedRegionId: string | null;
  isolatedRegionId: string | null;
  onSelectRegion: (regionId: string) => void;
  gestureCommand?: GestureCommand | null;
}

export interface SubjectModule {
  id: string;
  title: string;
  regions: SubjectRegion[];
  renderer: ComponentType<SubjectRendererProps>;
  actions: {
    highlight: (regionId: string) => void;
    isolate: (regionId: string) => void;
    reveal: (regionId: string) => void;
  };
}
