import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Claude skill files are read at runtime by /api/skill; ship them with that function.
  outputFileTracingIncludes: {
    "/api/skill": ["./skill/**/*"],
  },
};

export default nextConfig;
