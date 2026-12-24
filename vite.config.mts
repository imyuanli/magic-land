import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    rolldownOptions: {
      onwarn(warning, warn) {
        // The renderer is entirely client-side. Motion also ships React Server Component directives.
        if (warning.code === 'MODULE_LEVEL_DIRECTIVE' && warning.id?.includes('/framer-motion/')) return
        warn(warning)
      },
    },
  },
})
