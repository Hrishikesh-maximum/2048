import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [
    tailwindcss(),
    react(),
  ],
  test: {
    globals: true,
    projects: [
      {
        test: {
          name: 'node',
          environment: 'node',
          globals: true,
          include: [
            'api/_lib/**/*.test.ts',
            'api/_tests/login.test.ts',
            'api/_tests/profile.test.ts',
            'api/_tests/scoresAndStats.test.ts',
            'src/utils/audio.test.ts',
            'src/utils/gameLogic.test.ts',
            'src/utils/newModes.test.ts',
            'src/utils/themes.test.ts',
            'src/utils/tileColors.test.ts',
            'src/utils/wasmEngine.test.ts',
          ],
        },
      },
      {
        extends: true,
        test: {
          name: 'jsdom',
          environment: 'jsdom',
          globals: true,
          include: [
            'api/_tests/hardcoreSecurity.test.ts',
            'src/**/*.test.tsx',
            'src/utils/engineFuzz.test.ts',
            'src/utils/hintAI.test.ts',
          ],
        },
      },
    ],
  },
})
