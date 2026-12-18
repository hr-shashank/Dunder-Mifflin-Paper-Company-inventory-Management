module.exports = {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "var(--bg-canvas)",
        surface: "var(--bg-surface)",
        elevated: "var(--bg-elevated)",
        glass: "var(--bg-glass)",
        border: {
          subtle: "var(--border-subtle)",
          active: "var(--border-active)"
        },
        accent: {
          DEFAULT: "var(--accent-primary)",
          bright: "var(--accent-bright)"
        },
        status: {
          safe: "var(--status-safe)",
          warning: "var(--status-warning)",
          critical: "var(--status-critical)"
        },
        text: {
          primary: "var(--text-primary)",
          secondary: "var(--text-secondary)",
          muted: "var(--text-muted)"
        }
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"]
      },
      borderRadius: {
        panel: "4px",
        control: "4px"
      }
    }
  },
  plugins: []
};
