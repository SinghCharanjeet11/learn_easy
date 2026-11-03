// Server-safe: imported by the root layout, so it must not touch React client APIs.
export const THEME_KEY = "learneasy-theme";

/** Runs in <head> before paint, so a saved choice never flashes the other theme. */
export const themeBootScript = `try{var t=localStorage.getItem("${THEME_KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;
