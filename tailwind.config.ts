import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      colors: {
        ink: "#111827",
        muted: "#6b7280",
        line: "#e8eaf0",
        brand: "#6656e8",
      },
      boxShadow: {
        panel: "0 8px 30px rgba(17, 24, 39, 0.05)",
      },
    },
  },
  plugins: [],
};

export default config;
