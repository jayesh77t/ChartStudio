import type { DashboardTheme } from "./types";

export const DASHBOARD_THEMES: Record<DashboardTheme, { label: string; background: string; surface: string; border: string; ink: string; muted: string; accent: string; palette: string[] }> = {
  classic: { label: "Classic", background: "#fafbfe", surface: "#ffffff", border: "#e8eaf0", ink: "#20263a", muted: "#8790a1", accent: "#6c5ce7", palette: ["#6c5ce7", "#4794d4", "#309b73", "#e4a449", "#d46f8b"] },
  ocean: { label: "Ocean", background: "#f2f8fb", surface: "#ffffff", border: "#d9e9f0", ink: "#17364a", muted: "#718c9c", accent: "#1687a7", palette: ["#1687a7", "#47a7c4", "#52a78b", "#5575ad", "#dda85a"] },
  forest: { label: "Forest", background: "#f4f8f4", surface: "#ffffff", border: "#dce9df", ink: "#233c2d", muted: "#788e7d", accent: "#34815a", palette: ["#34815a", "#76a95d", "#c39445", "#4f8c91", "#8c73a7"] },
  sunset: { label: "Sunset", background: "#fff8f5", surface: "#ffffff", border: "#f1e1dc", ink: "#49323b", muted: "#9a7f82", accent: "#d66d55", palette: ["#d66d55", "#e29c50", "#8f79bc", "#55a394", "#c95d7d"] },
  slate: { label: "Slate", background: "#f4f5f7", surface: "#ffffff", border: "#dfe2e7", ink: "#303641", muted: "#7a828e", accent: "#566578", palette: ["#566578", "#69869f", "#718f84", "#a18461", "#827b9a"] },
};
