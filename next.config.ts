import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["pg", "postgres", "exceljs"],
};
export default nextConfig;
