/* MERIDIAN_LOOKS  meridian-looks.js: Meridian's own looks for the suite theme (Core's Theme tab picks one and publishes it on
   prm.theme; meridian-theme.js applies it in every app). The first is the default: no theme at all, each app's gyro scene.
   The scene looks keep Meridian's scene and add effects. The credited palettes of open projects are third/themes.
     window.MERIDIAN_LOOKS = { own: [...], scene: [...] } */
window.MERIDIAN_LOOKS = {
 own: [
    { name: "Meridian", own: true, meridian: true },
    { name: "OLED Edge", mode: "dark", colors: { bg: "#000000", surface: "#0b0b10", text: "#f2f4f8", muted: "#9aa3b2", accent: "#48d8ff", accent2: "#b45cff", ok: "#34d399", warn: "#fbbf24", bad: "#fb7185" }, shape: { radius: 10, buttons: "cut", cards: "outline", border: 1, rim: true }, bg: { kind: "solid" } },
    { name: "Neon Grid", mode: "dark", colors: { bg: "#05030a", surface: "#120a1f", text: "#f5f3ff", muted: "#a59bc4", accent: "#00ffd1", accent2: "#ff2bd6", ok: "#4ade80", warn: "#facc15", bad: "#ff4d6d" }, shape: { radius: 4, buttons: "cut", cards: "glass", border: 1 }, icons: { pack: "tabler", stroke: 1.75 }, bg: { kind: "grid", intensity: 0.9, speed: 1, gyro: 1 } },
    { name: "Aurora Glass", mode: "dark", colors: { bg: "#04070f", surface: "#0d1426", text: "#eaf2ff", muted: "#9fb3d1", accent: "#7cf7d4", accent2: "#8b5cf6", ok: "#4ade80", warn: "#fcd34d", bad: "#f87171" }, glass: { blur: 28, alpha: 0.45 }, shape: { radius: 20, buttons: "pill" }, bg: { kind: "aurora", intensity: 0.85, speed: 0.8, gyro: 1 } },
    { name: "Ember", mode: "dark", colors: { bg: "#0c0605", surface: "#1a0e0b", text: "#fdeee8", muted: "#c9a296", accent: "#ff6a3d", accent2: "#ffb347", ok: "#86efac", warn: "#fde047", bad: "#f43f5e" }, shape: { radius: 16, buttons: "pill" }, bg: { kind: "nebula", intensity: 0.8, speed: 0.6, gyro: 1 } },
    { name: "Deep Sea", mode: "dark", colors: { bg: "#020b14", surface: "#07192b", text: "#e3f4ff", muted: "#8fb3c9", accent: "#3dd5ff", accent2: "#2f6bff", ok: "#5eead4", warn: "#fde68a", bad: "#fda4af" }, shape: { radius: 18 }, icons: { pack: "lucide" }, bg: { kind: "waves", intensity: 0.75, speed: 0.7, gyro: 1 } },
    { name: "Mono", mode: "dark", colors: { bg: "#0a0a0a", surface: "#161616", text: "#ededed", muted: "#a3a3a3", accent: "#ffffff", accent2: "#a3a3a3", ok: "#d4d4d4", warn: "#e5e5e5", bad: "#fafafa" }, shape: { radius: 2, buttons: "sharp", cards: "outline", border: 1, rim: false }, type: { family: "mono" }, bg: { kind: "stars", intensity: 0.5, speed: 0.4, gyro: 1 } },
    { name: "Paper", mode: "light", colors: { bg: "#f6f3ee", surface: "#ffffff", text: "#1d1b18", muted: "#5f5950", accent: "#c2410c", accent2: "#0f766e", ok: "#15803d", warn: "#a16207", bad: "#b91c1c" }, shape: { radius: 12, buttons: "rounded", cards: "solid", border: 1, rim: false }, type: { family: "serif", weight: 700 }, glass: { blur: 0, alpha: 1 }, bg: { kind: "solid" } },
    { name: "Mesh Candy", mode: "dark", colors: { bg: "#0b0614", surface: "#1a1030", text: "#fbf7ff", muted: "#c4b5fd", accent: "#f472b6", accent2: "#60a5fa", ok: "#6ee7b7", warn: "#fcd34d", bad: "#fb7185" }, shape: { radius: 24, buttons: "pill" }, icons: { pack: "phosphor" }, bg: { kind: "mesh", intensity: 0.9, speed: 0.6, gyro: 1, grain: true } }
  ],
 scene: [
    { name: "Meridian Liquid", bg: { kind: "meridian" }, fx: { glass: 0.85, shadow: 0.45, tilt: 0.35, depth: 0.4 }, shape: { cards: "glass" } },
    { name: "Meridian Depth", bg: { kind: "meridian" }, fx: { shadow: 0.9, tilt: 0.6, depth: 1 } },
    { name: "Meridian Lens", bg: { kind: "meridian" }, fx: { glass: 1 }, glass: { alpha: 0.25 } }
  ]
};
