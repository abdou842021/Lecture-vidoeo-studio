import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // pdfjs-dist (legacy build) loads its worker by path at runtime; without
  // externalizing + explicit tracing includes, Vercel's file tracing omits
  // pdf.worker.mjs and PDF extraction fails with "Setting up fake worker
  // failed: Cannot find module .../pdf.worker.mjs".
  serverExternalPackages: ["pdfjs-dist"],
  outputFileTracingIncludes: {
    "/api/documents/extract": [
      "./node_modules/pdfjs-dist/build/pdf.worker.mjs",
      "./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"
    ]
  }
};

export default nextConfig;
