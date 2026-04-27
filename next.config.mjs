/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  // Compress responses with gzip/brotli
  compress: true,

  // Experimental performance flags
  experimental: {
    // Optimise JS module imports to avoid pulling in full libraries
    optimizePackageImports: ['lucide-react', 'recharts'],
  },

  // Aggressive HTTP caching for static assets served by Next.js
  async headers() {
    return [
      {
        // Next.js static chunks: cache 1 year (they're content-hashed)
        source: '/_next/static/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable'
          }
        ]
      },
      {
        // API routes: tell browsers / CDN not to cache – data is user-specific
        source: '/api/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-store, must-revalidate'
          }
        ]
      }
    ];
  }
};

export default nextConfig;