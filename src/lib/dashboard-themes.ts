import type { DashboardTheme } from "./types";

export const DASHBOARD_THEMES: Record<DashboardTheme, { label: string; background: string; surface: string; border: string; ink: string; muted: string; accent: string; palette: string[] }> = {
  classic: { label: "Classic", background: "#fafbfe", surface: "#ffffff", border: "#e8eaf0", ink: "#20263a", muted: "#8790a1", accent: "#6c5ce7", palette: ["#6c5ce7", "#2f9fe0", "#f0a44b", "#2fb37f", "#e05a86", "#9b59b6", "#e2623b", "#22a6a1"] },
  ocean: { label: "Ocean", background: "#f2f8fb", surface: "#ffffff", border: "#d9e9f0", ink: "#17364a", muted: "#718c9c", accent: "#1687a7", palette: ["#1687a7", "#e08a2e", "#4a6fe0", "#2fae7c", "#d9537a", "#8a5cd6", "#d4603a", "#a8a52e"] },
  forest: { label: "Forest", background: "#f4f8f4", surface: "#ffffff", border: "#dce9df", ink: "#233c2d", muted: "#788e7d", accent: "#34815a", palette: ["#34815a", "#d98a2b", "#2f8fc9", "#7a5cd6", "#d2557a", "#c9a227", "#3fa9a0", "#b35f3a"] },
  sunset: { label: "Sunset", background: "#fff8f5", surface: "#ffffff", border: "#f1e1dc", ink: "#49323b", muted: "#9a7f82", accent: "#d66d55", palette: ["#d66d55", "#3d7fd9", "#e0a13a", "#3f9e74", "#9b5bc9", "#d9538f", "#2e9aa8", "#8a6f5a"] },
  slate: { label: "Slate", background: "#f4f5f7", surface: "#ffffff", border: "#dfe2e7", ink: "#303641", muted: "#7a828e", accent: "#566578", palette: ["#566578", "#3d7fd9", "#d98a2b", "#3f9e74", "#b0568c", "#7a5cd6", "#d4603a", "#2e9aa8"] },
  berry: { label: "Berry", background: "#fdf5fa", surface: "#ffffff", border: "#f0dcea", ink: "#40263b", muted: "#987b93", accent: "#b0417f", palette: ["#b0417f", "#3d7fd9", "#d98a2b", "#3f9e74", "#7a5cd6", "#c9533a", "#2e9aa8", "#a8a52e"] },
  mint: { label: "Mint", background: "#f3fbf8", surface: "#ffffff", border: "#d6ede5", ink: "#1f3b35", muted: "#75948c", accent: "#1f9c7c", palette: ["#1f9c7c", "#d98a2b", "#3d7fd9", "#b0568c", "#7a5cd6", "#d4603a", "#2e9aa8", "#8a9e2e"] },
  sand: { label: "Sand", background: "#fbf8f1", surface: "#ffffff", border: "#ece1cc", ink: "#40382a", muted: "#968c79", accent: "#a8732b", palette: ["#a8732b", "#3d7fd9", "#3f9e74", "#c9533a", "#7a5cd6", "#2e9aa8", "#c9a227", "#b0568c"] },
  lavender: { label: "Lavender", background: "#f8f6fd", surface: "#ffffff", border: "#e7e0f5", ink: "#30284a", muted: "#8b82a3", accent: "#7559d6", palette: ["#7559d6", "#2f9fe0", "#f0a44b", "#2fb37f", "#e05a86", "#d4603a", "#22a6a1", "#9b59b6"] },
  ember: { label: "Ember", background: "#fdf6f3", surface: "#ffffff", border: "#f0dfd8", ink: "#422b25", muted: "#9b8178", accent: "#c2522f", palette: ["#c2522f", "#3d7fd9", "#e0a13a", "#3f9e74", "#8a5cd6", "#d9538f", "#2e9aa8", "#8a6f5a"] },
  obsidian: { label: "Obsidian", background: "#0f1420", surface: "#171d2c", border: "#2a3348", ink: "#eef1f8", muted: "#95a1ba", accent: "#7aa2ff", palette: ["#7aa2ff", "#f2a65a", "#5fd3a8", "#f07aa0", "#b08cff", "#5fc3f0", "#f07a5a", "#d9d26a"] },
  candy: { label: "Candy", background: "#fff7fb", surface: "#ffffff", border: "#f4dfee", ink: "#3e2842", muted: "#9d839f", accent: "#e0559e", palette: ["#e0559e", "#5b8def", "#f2a65a", "#48c79a", "#a56ee8", "#f07a5a", "#3fb8c4", "#e0c24a"] },
};
