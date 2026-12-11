"use client";

import { useEffect, useState, type ReactNode } from "react";
import { refreshAccessTokenSilently } from "@/lib/api";

// Délai avant d'afficher le message d'attente : une reprise de session
// normale est quasi instantanée, on n'affiche rien pour ne pas clignoter.
const SLOW_START_DELAY_MS = 1500;

// docs/07 §9 : l'access token vit uniquement en memoire (voir lib/session.ts)
// et disparait donc a chaque rechargement complet de page. Chaque page fait
// sa propre verification synchrone de getToken() au montage ; sans ce
// composant, un reload perdrait la session meme avec un refresh token encore
// valide en cookie httpOnly. On bloque le rendu des pages le temps d'une
// tentative de refresh silencieux, qui repeuple le token en memoire avant que
// leurs effets ne s'executent.
//
// Sur l'hébergement gratuit, le serveur se met en veille : le premier appel
// peut prendre près d'une minute. Au lieu d'une page blanche, on explique
// ce qui se passe.
export function SessionBootstrap({ children }: { children: ReactNode }) {
  const [isReady, setIsReady] = useState(false);
  const [isSlow, setIsSlow] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const slowTimer = window.setTimeout(() => {
      if (!cancelled) setIsSlow(true);
    }, SLOW_START_DELAY_MS);
    void refreshAccessTokenSilently().finally(() => {
      window.clearTimeout(slowTimer);
      if (!cancelled) setIsReady(true);
    });
    return () => {
      cancelled = true;
      window.clearTimeout(slowTimer);
    };
  }, []);

  if (!isReady) {
    if (!isSlow) return null;
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6">
        <div role="status" aria-live="polite" className="flex max-w-sm flex-col items-center gap-4 text-center">
          <span
            aria-hidden="true"
            className="size-8 animate-spin rounded-full border-2 border-muted border-t-primary motion-reduce:animate-none"
          />
          <p className="font-heading text-lg font-semibold">Connexion au serveur…</p>
          <p className="text-sm text-muted-foreground">
            Le serveur sort de veille. Le premier chargement peut prendre jusqu&apos;à une minute.
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
