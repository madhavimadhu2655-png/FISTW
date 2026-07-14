import type { Config } from "tailwindcss";

// Design tokens for NextSocial:
// - ink: near-black slate background, not pure black (feels less "AI demo")
// - signal: electric indigo, the platform's one accent — used for actions,
//   presence, and the "live" feeling of real-time features
// - ember: warm amber, reserved for likes/warmth/notifications only
export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#0A0C12",
          900: "#10131C",
          800: "#171B27",
          700: "#232838",
          600: "#333A4F",
        },
        signal: {
          400: "#7C7FF2",
          500: "#5B5FEF",
          600: "#4548D6",
        },
        ember: {
          400: "#F2B705",
          500: "#E0A400",
        },
        mist: {
          200: "#E7E9F0",
          400: "#A6ACC2",
          500: "#7D8399",
        },
      },
      fontFamily: {
        display: ["Space Grotesk", "system-ui", "sans-serif"],
        body: ["Inter", "system-ui", "sans-serif"],
      },
      borderRadius: {
        xl: "14px",
      },
    },
  },
  plugins: [],
} satisfies Config;
