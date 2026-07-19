/** Ornements dessinés en SVG inline, stroke: currentColor (SPEC §13.3). */

export type OrnamentVariant = "rule" | "double-rule" | "arc" | "fleuron" | "cul-de-lampe";

interface OrnamentProps {
  variant: OrnamentVariant;
  className?: string;
}

export function Ornament({ variant, className }: OrnamentProps) {
  const common = {
    className,
    "aria-hidden": true as const,
    focusable: "false" as const,
    fill: "none",
    stroke: "currentColor",
  };
  switch (variant) {
    case "rule":
      return (
        <svg {...common} viewBox="0 0 200 8" preserveAspectRatio="none">
          <line x1="0" y1="4" x2="200" y2="4" strokeWidth="1" />
        </svg>
      );
    case "double-rule":
      return (
        <svg {...common} viewBox="0 0 200 10" preserveAspectRatio="none">
          <line x1="0" y1="3" x2="200" y2="3" strokeWidth="2" />
          <line x1="0" y1="7.5" x2="200" y2="7.5" strokeWidth="0.75" />
        </svg>
      );
    case "arc":
      return (
        <svg {...common} viewBox="0 0 240 26" preserveAspectRatio="xMidYMid meet">
          <path d="M6 22 C 64 6, 176 6, 234 22" strokeWidth="1" />
          <path d="M120 4 l5 5 -5 5 -5 -5 z" strokeWidth="1" />
          <line x1="98" y1="9" x2="108" y2="9" strokeWidth="1" />
          <line x1="132" y1="9" x2="142" y2="9" strokeWidth="1" />
        </svg>
      );
    case "fleuron":
      return (
        <svg {...common} viewBox="0 0 120 16" preserveAspectRatio="xMidYMid meet">
          <line x1="6" y1="8" x2="46" y2="8" strokeWidth="1" />
          <path d="M60 2 l6 6 -6 6 -6 -6 z" strokeWidth="1" />
          <path d="M60 5.5 l2.5 2.5 -2.5 2.5 -2.5 -2.5 z" strokeWidth="0.75" />
          <line x1="74" y1="8" x2="114" y2="8" strokeWidth="1" />
        </svg>
      );
    case "cul-de-lampe":
      return (
        <svg {...common} viewBox="0 0 80 30" preserveAspectRatio="xMidYMid meet">
          <line x1="8" y1="5" x2="72" y2="5" strokeWidth="1" />
          <line x1="20" y1="12" x2="60" y2="12" strokeWidth="1" />
          <line x1="32" y1="19" x2="48" y2="19" strokeWidth="1" />
          <path d="M40 22 l3.5 3.5 -3.5 3.5 -3.5 -3.5 z" strokeWidth="1" />
        </svg>
      );
  }
}
