import { randomUUID } from 'node:crypto'
import withSerwistInit from '@serwist/next'

// Muda a cada deploy para o service worker baixar a nova página offline.
const revision = process.env.VERCEL_GIT_COMMIT_SHA ?? randomUUID()

const withSerwist = withSerwistInit({
  swSrc: 'src/sw.ts',
  swDest: 'public/sw.js',
  // Em desenvolvimento o service worker atrapalha o hot reload.
  disable: process.env.NODE_ENV === 'development',
  additionalPrecacheEntries: [{ url: '/offline', revision }],
  // Só o "casco" do app vai para o precache: arquivos estáticos e ícones.
  globPublicPatterns: ['icons/**/*', 'manifest.webmanifest', 'favicon.ico'],
})

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
}

export default withSerwist(nextConfig)
