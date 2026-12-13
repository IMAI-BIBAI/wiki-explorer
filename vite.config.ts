/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// GitHub Pages では https://<user>.github.io/wiki-explorer/ で配信するため base をリポジトリ名に合わせる。
export default defineConfig({
  base: '/wiki-explorer/',
  // 取得データの一時保存（IndexedDB）を、新しい版を公開したときに捨てるための識別子
  define: { __BUILD_ID__: JSON.stringify(String(Date.now())) },
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts'],
  },
})
