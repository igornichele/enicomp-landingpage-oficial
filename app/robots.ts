import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: "/barracao",
      },
    ],
    sitemap: "https://enicomp.com.br/sitemap.xml",
    host: "https://enicomp.com.br",
  };
}
