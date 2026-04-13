/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "Segoe UI", "Arial", "sans-serif"],
      },
      colors: {
        pitch: "#15803d",
        chalk: "#f7fbf8",
        ink: "#18251d",
        ember: "#b42318",
        brass: "#d19a1e",
        canal: "#0f766e",
      },
      boxShadow: {
        panel: "0 16px 45px rgba(24, 37, 29, 0.12)",
      },
    },
  },
  plugins: [],
};
