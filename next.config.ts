import type { NextConfig } from "next";

// Allow a 10 MiB resume plus 20 KiB for multipart boundaries and metadata.
// The resume action and Storage bucket still enforce the 10 MiB file limit.
const uploadBodySizeLimit = 10 * 1024 * 1024 + 20 * 1024;

const nextConfig: NextConfig = {
  // The standalone parser imports these at runtime outside the Next.js bundle.
  outputFileTracingIncludes: {
    '/*': [
      './lib/resume/parser-process.mjs',
      './lib/resume/parser-protocol.mjs',
      './lib/resume/pdf-extraction.mjs',
      './node_modules/pdfjs-dist/package.json',
      './node_modules/pdfjs-dist/legacy/build/pdf.mjs',
      './node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs',
    ],
  },
  experimental: {
    proxyClientMaxBodySize: uploadBodySizeLimit,
    serverActions: {
      bodySizeLimit: uploadBodySizeLimit,
    },
  },
};

export default nextConfig;
