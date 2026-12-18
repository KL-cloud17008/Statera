import type { NextConfig } from "next";
import withSerwistInit from "@serwist/next";

const noStoreHeaders = [
  {
    key: "Cache-Control",
    value: "no-cache, no-store, must-revalidate",
  },
];

const withSerwist = withSerwistInit({
  swSrc: "src/app/sw.ts",
  swDest: "public/sw.js",
  register: false,
  disable: process.env.NODE_ENV === "development",
  additionalPrecacheEntries: [],
});

const nextConfig: NextConfig = {
  turbopack: {},
  async headers() {
    return [
      { source: "/.well-known/assetlinks.json", headers: [
        { key: "Content-Type", value: "application/json" },
        { key: "Cache-Control", value: "public, max-age=300, must-revalidate" },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ] },
      { source: "/downloads/athanor-steps.apk", headers: [
        { key: "Content-Type", value: "application/vnd.android.package-archive" },
        { key: "Cache-Control", value: "no-cache, must-revalidate" },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ] },
      { source: "/downloads/athanor-steps.apk.sha256", headers: [
        { key: "Content-Type", value: "text/plain; charset=utf-8" },
        { key: "Cache-Control", value: "no-cache, must-revalidate" },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ] },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
          ...noStoreHeaders,
        ],
      },
      {
        source: "/manifest.json",
        headers: [
          {
            key: "Content-Type",
            value: "application/manifest+json; charset=utf-8",
          },
          ...noStoreHeaders,
        ],
      },
      {
        source: "/icons/:path*",
        headers: noStoreHeaders,
      },
    ];
  },
};

export default withSerwist(nextConfig);
