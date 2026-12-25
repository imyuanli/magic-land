import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./ui', import.meta.url)) } },
  build: {
    rolldownOptions: {
      onwarn(warning, warn) {
        // The renderer is entirely client-side. Motion also ships React Server Component directives.
        if (
          warning.code === 'MODULE_LEVEL_DIRECTIVE' &&
          warning.id &&
          /framer-motion|lucide-react|radix-ui|components\/ui/.test(warning.id)
        )
          return
        warn(warning)
      },
    },
  },
})
