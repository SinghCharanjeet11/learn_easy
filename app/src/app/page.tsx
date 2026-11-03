import { existsSync } from "node:fs";
import path from "node:path";

import { Landing } from "@/features/landing/landing";

// Checked when the page is built: drop generated files into public/landing/ and rebuild to show them.
const landingFile = (name: string) => existsSync(path.join(process.cwd(), "public", "landing", name));

export default function Home() {
  return <Landing media={{ film: landingFile("film.mp4"), heroArt: landingFile("film-poster.jpg") }} />;
}
