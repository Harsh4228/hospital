import type { NextConfig } from "next";

// The browser only ever talks to this app; /api/* is forwarded to the Express API.
// Same origin means the API's httpOnly auth cookies work without CORS. API_URL is read at build
// time, so a Docker build passes it as a build argument.
const apiUrl = process.env.API_URL ?? "http://localhost:4100";

const nextConfig: NextConfig = {
  // The Docker image runs the minimal standalone server (see Dockerfile). Off by default, because
  // standalone output needs symlink rights on Windows.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  experimental: {
    agentFeedback: true,
    // Lets an upgrade agent know this app takes security patch releases.
    agentUpgrade: "security",
    // Staff screens render only after the browser has loaded the logged-in user (SessionGate),
    // so Next.js cannot prerender them and would flag every page as "dropped". Only pages that
    // export `instant` (e.g. a future server-rendered patient site) are checked.
    instantInsights: {
      validationLevel: "manual-warning",
    },
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      // Tailwind runs on app/globals.css only. A bare "*.css" rule also caught the CSS that
      // Turbopack makes from a .module.scss, turning it into global CSS with no class names, so
      // HealingLoader rendered as black shapes.
      "*.css": {
        condition: { path: /(^|\/)app\/globals\.css$/ },
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }];
  },
};

export default nextConfig;
