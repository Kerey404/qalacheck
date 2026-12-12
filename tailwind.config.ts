import type { Config } from 'tailwindcss';
import tokens from './design-freeze/v4.0/tokens.json';

const type = tokens.typography;
export default {
  content: ['./{app,components}/**/*.{ts,tsx}'],
  theme: {
    colors: { ...tokens.color, transparent: 'transparent' },
    fontFamily: {
      sans: type['font-sans'].replace('Inter', '"Inter Variable"'),
      mono: type['font-mono'].replace('JetBrains Mono', '"JetBrains Mono Variable"'),
    },
    fontSize: Object.fromEntries(
      Object.entries(type.scale).map(([name, style]) => [
        name,
        [
          style.size,
          {
            lineHeight: style.lineHeight,
            fontWeight: String(style.weight),
            ...('letterSpacing' in style ? { letterSpacing: style.letterSpacing } : {}),
          },
        ],
      ]),
    ),
    extend: { borderRadius: tokens.radius, spacing: tokens.spacing },
  },
} satisfies Config;
