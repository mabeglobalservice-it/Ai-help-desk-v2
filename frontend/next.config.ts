import path from "path";
import type { NextConfig } from "next";

// En-têtes de sécurité appliqués à toutes les pages. Pas de Content-Security-
// Policy complète (scripts inline de Next.js, API sur un autre domaine) :
// seule la directive frame-ancestors est posée, pour interdire l'affichage de
// l'application dans un cadre d'un autre site (clickjacking).
const securityHeaders = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  ...(process.env.NODE_ENV === "production"
    ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]
    : []),
];

const nextConfig: NextConfig = {
  turbopack: {
    root: path.join(__dirname),
  },
  // docs/07-architecture-logicielle.md §10, docs/14-plan-deploiement-cloud.md
  // §3 : image Docker de production minimale (fichiers tracés + une partie de
  // node_modules seulement, sans devDependencies) — voir frontend/Dockerfile.
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // La page de réinitialisation porte le jeton dans l'adresse (#) :
      // aucune adresse transmise aux sites externes, et pas de cache.
      {
        source: "/reset-password",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;
