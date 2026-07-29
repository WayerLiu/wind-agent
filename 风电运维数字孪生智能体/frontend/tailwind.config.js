/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // 工业科技感深色主题
        base: {
          900: "#070b12",
          800: "#0b1220",
          700: "#111a2b",
          600: "#18233a",
          500: "#22314f",
        },
        accent: {
          cyan: "#22d3ee",
          teal: "#2dd4bf",
        },
        status: {
          normal: "#22c55e",
          warning: "#ef4444",
          offline: "#64748b",
        },
      },
      fontFamily: {
        mono: ["'JetBrains Mono'", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      keyframes: {
        // 呼吸灯：缩放 + 透明度脉动
        breath: {
          "0%, 100%": { transform: "scale(1)", opacity: "0.9" },
          "50%": { transform: "scale(1.9)", opacity: "0" },
        },
        pulseSoft: {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.55" },
        },
      },
      animation: {
        breath: "breath 1.8s ease-out infinite",
        "pulse-soft": "pulseSoft 2s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
