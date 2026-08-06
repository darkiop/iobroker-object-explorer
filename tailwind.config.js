import plugin from 'tailwindcss/plugin'

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      keyframes: {
        'backdrop-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'modal-in': {
          '0%': { opacity: '0', transform: 'scale(0.96) translateY(6px)' },
          '100%': { opacity: '1', transform: 'scale(1) translateY(0)' },
        },
      },
      animation: {
        'backdrop-in': 'backdrop-in 150ms ease-out',
        'modal-in': 'modal-in 180ms ease-out',
      },
    },
  },
  plugins: [
    // `hover:` must not apply to a disabled control (B-24). 71 class strings in
    // src pair `disabled:opacity-*` with a `hover:bg-*`, and Tailwind's stock
    // hover variant knows nothing about `:disabled` — so a greyed-out button
    // still lit up under the pointer and looked clickable. Fixing that at the
    // variant is the only central option: the alternative, a global
    // `button:disabled { pointer-events: none }`, also suppresses `mouseenter`,
    // and 37 disabled buttons carry a `title` that explains *why* they are
    // disabled (e.g. Layout.tsx's "Paused — resume to refresh"). Those
    // explanations would disappear exactly when they are needed.
    //
    // `:not(:disabled)` only ever narrows: elements that cannot be disabled
    // match it unchanged, so every other hover style stays as it was.
    plugin(({ addVariant }) => {
      addVariant('hover', '&:hover:not(:disabled)')
    }),
  ],
}

