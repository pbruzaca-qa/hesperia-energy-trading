import type { MetadataRoute } from "next";

const SITE_URL = "https://hesperis-grid.vercel.app";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: SITE_URL,
      lastModified: new Date("2026-12-12T00:00:00.000Z"),
      changeFrequency: "monthly",
      priority: 1,
    },
  ];
}