import { BookX, ThumbsDown, ThumbsUp, type LucideProps } from "lucide-react";
import type { Verdict } from "../../lib/schema";

const ICONS = {
  loved: ThumbsUp,
  disliked: ThumbsDown,
  abandoned: BookX,
} as const;

/**
 * Icône de verdict partagée : pouce levé, pouce baissé, livre barré.
 * Toujours accompagnée d'un libellé accessible côté appelant.
 */
export function VerdictIcon({ verdict, ...props }: { verdict: Verdict } & LucideProps) {
  const Icon = ICONS[verdict];
  return <Icon aria-hidden="true" {...props} />;
}
