import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./client/index.html", "./client/src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      fontSize: {
        /* Scale text-ui-* with the central --ui-font-scale variable so components using
           these semantic tokens react to fontScale changes without changing markup. */
        "ui-xs": ["calc(12px * var(--ui-font-scale))", { lineHeight: "calc(16px * var(--ui-font-scale))" }],
        "ui-sm": ["calc(14px * var(--ui-font-scale))", { lineHeight: "calc(20px * var(--ui-font-scale))" }],
        "ui-md": ["calc(16px * var(--ui-font-scale))", { lineHeight: "calc(24px * var(--ui-font-scale))" }],
        "ui-lg": ["calc(18px * var(--ui-font-scale))", { lineHeight: "calc(26px * var(--ui-font-scale))" }],
        "ui-xl": ["calc(20px * var(--ui-font-scale))", { lineHeight: "calc(28px * var(--ui-font-scale))" }],
        "ui-2xl": ["calc(24px * var(--ui-font-scale))", { lineHeight: "calc(32px * var(--ui-font-scale))" }],
        "ui-3xl": ["calc(30px * var(--ui-font-scale))", { lineHeight: "calc(36px * var(--ui-font-scale))" }],
      },
      spacing: {
        /* Design token spacing scale: multiples of --space-xs (4px) */
        "ui-xs": "var(--space-xs)",   /* 4px */
        "ui-sm": "var(--space-sm)",   /* 8px */
        "ui-md": "var(--space-md)",   /* 16px */
        "ui-lg": "var(--space-lg)",   /* 32px */
        "ui-xl": "var(--space-xl)",   /* 48px */
        /* Layout spacing */
        "header": "var(--ui-header-height)",
        "toolbar": "var(--ui-toolbar-height)",
        "sidebar": "var(--ui-sidebar-width)",
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
        card: {
          DEFAULT: "var(--card)",
          foreground: "var(--card-foreground)",
        },
        popover: {
          DEFAULT: "var(--popover)",
          foreground: "var(--popover-foreground)",
        },
        primary: {
          DEFAULT: "var(--primary)",
          hover: "var(--primary-hover)",
          foreground: "var(--primary-foreground)",
        },
        secondary: {
          DEFAULT: "var(--secondary)",
          foreground: "var(--secondary-foreground)",
        },
        muted: {
          DEFAULT: "var(--muted)",
          foreground: "var(--muted-foreground)",
        },
        accent: {
          DEFAULT: "var(--accent)",
          foreground: "var(--accent-foreground)",
        },
        destructive: {
          DEFAULT: "var(--destructive)",
          foreground: "var(--destructive-foreground)",
        },
        border: "var(--border)",
        input: "var(--input)",
        ring: "var(--ring)",

        /* Semantic design tokens (mapped to CSS variables) */
        "brand-primary": "var(--color-brand-primary)",
        "status-success": "var(--color-status-success)",
        "status-error": "var(--color-status-error)",
        "status-warning": "var(--color-status-warning)",
        "accent-cyan": "var(--color-accent-cyan)",
        "run-stop": {
          DEFAULT: "var(--color-run-stop)",
          hover: "var(--color-run-stop-hover)",
        },
        rating: "var(--color-rating)",
        "data-rx": "var(--color-data-rx)",
        "data-tx": "var(--color-data-tx)",
        /* Role tokens for former raw palette classes (index.css, STYLE_GUIDE section 2) */
        "panel-title": "var(--color-panel-title)",
        "on-action": "var(--color-on-action)",
        "action-busy": "var(--color-action-busy)",
        "pause": "var(--color-pause)",
        "pause-border": "var(--color-pause-border)",
        "pause-foreground": "var(--color-pause-foreground)",
        "cockpit-ink": "var(--color-cockpit-ink)",
        "floating-toolbar": "var(--color-floating-toolbar)",
        "scrim": "var(--color-scrim)",
        "diagram-paper": "var(--color-diagram-paper)",
        "loading-text": "var(--color-loading-text)",
        "empty-value": "var(--color-empty-value)",
        "count-badge": "var(--color-count-badge)",
        "count-badge-foreground": "var(--color-count-badge-foreground)",
        "not-found-page": "var(--color-not-found-page)",
        "not-found-title": "var(--color-not-found-title)",
        "not-found-text": "var(--color-not-found-text)",
        "data-pin-high": "var(--color-data-pin-high)",
        "data-pin-high-border": "var(--color-data-pin-high-border)",
        "data-pin-pwm": "var(--color-data-pin-pwm)",
        "data-blue": "var(--color-data-blue)",
        "data-cyan": "var(--color-data-cyan)",
        "data-green": "var(--color-data-green)",
        "data-yellow": "var(--color-data-yellow)",
        "data-orange": "var(--color-data-orange)",
        "data-purple": "var(--color-data-purple)",
        "data-teal": "var(--color-data-teal)",
        "data-blue-surface": "var(--color-data-blue-surface)",
        "data-cyan-surface": "var(--color-data-cyan-surface)",
        "data-green-surface": "var(--color-data-green-surface)",
        "data-yellow-surface": "var(--color-data-yellow-surface)",

        chart: {
          "1": "var(--chart-1)",
          "2": "var(--chart-2)",
          "3": "var(--chart-3)",
          "4": "var(--chart-4)",
          "5": "var(--chart-5)",
        },

        /* Serial plotter colors */
        plot: {
          "1": "var(--plot-1)",
          "2": "var(--plot-2)",
          "3": "var(--plot-3)",
          "4": "var(--plot-4)",
          "5": "var(--plot-5)",
          "6": "var(--plot-6)",
          "7": "var(--plot-7)",
          "8": "var(--plot-8)",
        },

        /* Preset palette tokens (available as Tailwind colors) */
        "brand-variant-1": "var(--color-brand-variant-1)",
        "brand-variant-2": "var(--color-brand-variant-2)",
        "brand-blue": "var(--color-brand-blue)",
        "brand-teal": "var(--color-brand-teal)",
        "green-dark": "var(--color-green-dark)",
        "success-variant": "var(--color-success-variant)",
        "danger-soft": "var(--color-danger-soft)",
        "accent-orange-soft": "var(--color-accent-orange-soft)",
        "accent-yellow-soft": "var(--color-accent-yellow-soft)",
        "accent-amber": "var(--color-accent-amber)",
        "purple-1": "var(--color-purple-1)",
        "purple-2": "var(--color-purple-2)",
        "surface-dark": "var(--color-surface-dark)",
        sidebar: {
          DEFAULT: "var(--sidebar)",
          foreground: "var(--sidebar-foreground)",
          primary: "var(--sidebar-primary)",
          "primary-foreground": "var(--sidebar-primary-foreground)",
          accent: "var(--sidebar-accent)",
          "accent-foreground": "var(--sidebar-accent-foreground)",
          border: "var(--sidebar-border)",
          ring: "var(--sidebar-ring)",
        },
      },
      fontFamily: {
        sans: ["var(--font-sans)"],
        serif: ["var(--font-serif)"],
        mono: ["var(--font-mono)"],
      },
      keyframes: {
        "accordion-down": {
          from: {
            height: "0",
          },
          to: {
            height: "var(--radix-accordion-content-height)",
          },
        },
        "accordion-up": {
          from: {
            height: "var(--radix-accordion-content-height)",
          },
          to: {
            height: "0",
          },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
    },
  },
  plugins: [require("tailwindcss-animate"), require("@tailwindcss/typography")],
} satisfies Config;
