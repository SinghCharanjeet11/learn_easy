import { create } from "zustand";

export interface TutorRegionContext {
  regionId: string;
  regionName: string;
  description: string;
}
interface TutorContextState {
  region: TutorRegionContext | null;
  setRegion: (region: TutorRegionContext | null) => void;
}

export const useTutorContext = create<TutorContextState>((set) => ({ region: null, setRegion: (region) => set({ region }) }));
