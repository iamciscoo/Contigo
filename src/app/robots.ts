import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/explore"],
        disallow: [
          "/api/",
          "/admin",
          "/party/",
          "/watch/",
          "/title/",
          "/person/",
          "/continue",
          "/favorites",
          "/settings",
        ],
      },
    ],
  };
}
