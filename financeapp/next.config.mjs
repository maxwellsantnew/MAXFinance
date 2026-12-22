/** @type {import('next').NextConfig} */
const nextConfig = {
  // O app inteiro vira arquivos estáticos em out/: não existe servidor.
  output: 'export',
  reactStrictMode: true,
  productionBrowserSourceMaps: false,
  generateBuildId: () => process.env.VERCEL_GIT_COMMIT_SHA ?? 'local',
  // Permite mais de um servidor de desenvolvimento ao mesmo tempo.
  ...(process.env.NEXT_DIST_DIR && { distDir: process.env.NEXT_DIST_DIR }),
}

export default nextConfig
