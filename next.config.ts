import type { NextConfig } from "next";

// Allow a 10 MiB resume plus 20 KiB for multipart boundaries and metadata.
// The resume action and Storage bucket still enforce the 10 MiB file limit.
const uploadBodySizeLimit = 10 * 1024 * 1024 + 20 * 1024;

const nextConfig: NextConfig = {
  experimental: {
    proxyClientMaxBodySize: uploadBodySizeLimit,
    serverActions: {
      bodySizeLimit: uploadBodySizeLimit,
    },
  },
};

export default nextConfig;
