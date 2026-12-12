"use client";

import * as React from "react";
import { Eye, EyeOff } from "lucide-react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type PasswordInputProps = Omit<React.ComponentProps<"input">, "type">;

/**
 * Champ mot de passe avec un bouton « œil » pour afficher ou masquer la saisie.
 *
 * - Le bouton est un vrai <button type="button"> : il ne soumet pas le formulaire
 *   et reste joignable au clavier (Tab, puis Entrée ou Espace).
 * - Son libellé lu par les lecteurs d'écran change avec l'état
 *   (« Afficher le mot de passe » / « Masquer le mot de passe ») et aria-pressed
 *   indique s'il est actif.
 * - Le mot de passe est masqué par défaut et redevient masqué si le champ est désactivé
 *   (par exemple pendant l'envoi du formulaire).
 */
function PasswordInput({ className, id, disabled, ...props }: PasswordInputProps) {
  const [visible, setVisible] = React.useState(false);
  const shown = visible && !disabled;

  return (
    <div className="relative">
      <Input
        {...props}
        id={id}
        disabled={disabled}
        type={shown ? "text" : "password"}
        className={cn("pr-9", className)}
      />
      <button
        type="button"
        onClick={() => setVisible((value) => !value)}
        disabled={disabled}
        aria-label={shown ? "Masquer le mot de passe" : "Afficher le mot de passe"}
        aria-pressed={shown}
        aria-controls={id}
        title={shown ? "Masquer le mot de passe" : "Afficher le mot de passe"}
        className="absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-r-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
      >
        {shown ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}
      </button>
    </div>
  );
}

export { PasswordInput };
