import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // F-27: enable React strict mode to surface unsafe lifecycles / double-effect
  // bugs. Verified in dev that the auth callback and data-fetch effects don't
  // double-fire destructively (named useEffect handlers are idempotent).
  reactStrictMode: true,
};

export default nextConfig;
