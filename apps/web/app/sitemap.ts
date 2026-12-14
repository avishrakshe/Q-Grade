import type { MetadataRoute } from "next";
import { snapshot } from "@/lib/data";
import { appUrl } from "@/lib/rating";

const PAGES = ["", "/report", "/sectors", "/treasuries", "/dex", "/launches", "/wallet", "/register", "/method", "/app"];

export default function sitemap(): MetadataRoute.Sitemap {
  const base = appUrl();
  const lastModified = snapshot?.generatedAt ? new Date(snapshot.generatedAt) : new Date();
  return [
    ...PAGES.map((p) => ({ url: `${base}${p}`, lastModified, changeFrequency: "weekly" as const, priority: p ? 0.8 : 1 })),
    ...(snapshot?.assets ?? []).map((a) => ({
      url: `${base}/asset/${a.asset}`,
      lastModified,
      changeFrequency: "weekly" as const,
      priority: 0.5,
    })),
  ];
}
