/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: "standalone", // produces a minimal, self-contained server for Docker
};

module.exports = nextConfig;
