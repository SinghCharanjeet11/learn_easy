// Copies MediaPipe WASM from node_modules and fetches the hand landmarker model once, so the app serves
// them from its own origin instead of loading code from third-party CDNs at runtime.
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm");
const target = path.join(root, "public", "vendor", "mediapipe");
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

mkdirSync(path.join(target, "wasm"), { recursive: true });
for (const file of readdirSync(source)) copyFileSync(path.join(source, file), path.join(target, "wasm", file));

const model = path.join(target, "hand_landmarker.task");
if (existsSync(model) && statSync(model).size > 1_000_000) {
  console.log("mediapipe: assets ready");
} else {
  try {
    const response = await fetch(MODEL_URL);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    writeFileSync(model, Buffer.from(await response.arrayBuffer()));
    console.log("mediapipe: model downloaded");
  } catch (error) {
    // Gestures are optional; the app shows a clear message and mouse/keyboard keep working.
    console.warn(`mediapipe: could not download the hand model (${error.message}); gesture control will be unavailable`);
  }
}
