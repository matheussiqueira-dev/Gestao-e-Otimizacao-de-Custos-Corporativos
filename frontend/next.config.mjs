/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Self-contained server bundle for the Docker image only (the Dockerfile sets
  // NEXT_OUTPUT_STANDALONE=1); `next start` and Vercel use the regular output.
  output: process.env.NEXT_OUTPUT_STANDALONE === "1" ? "standalone" : undefined,
  poweredByHeader: false
};

export default nextConfig;
