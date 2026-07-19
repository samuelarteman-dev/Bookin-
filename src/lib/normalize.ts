/**
 * Normalisation de titres et d'auteurs (SPEC §7.2) :
 * minuscules, retrait des diacritiques et de la ponctuation,
 * espaces réduits, article initial retiré.
 */

const LEADING_ARTICLES = /^(le|la|les|l|un|une|des|du|de|the|a|an)\s+/;

export function norm(s: string): string {
  let out = s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  out = out.replace(LEADING_ARTICLES, "");
  return out;
}

/** Clé de dédoublonnage par titre + auteur normalisés. */
export function titleAuthorKey(title: string, author: string): string {
  return `${norm(title)}::${norm(author)}`;
}

/** Dernier jeton normalisé d'un nom : sert de nom de famille approché. */
export function lastNameToken(name: string): string {
  const tokens = norm(name).split(" ").filter(Boolean);
  return tokens.length > 0 ? tokens[tokens.length - 1] : "";
}

/** Distance de Levenshtein classique. */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let prev = new Array<number>(b.length + 1);
  let curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[b.length];
}

/** Similarité de titres entre 0 et 1 : Levenshtein normalisé sur les formes normalisées. */
export function titleSimilarity(a: string, b: string): number {
  const na = norm(a);
  const nb = norm(b);
  if (na.length === 0 && nb.length === 0) return 1;
  const max = Math.max(na.length, nb.length);
  if (max === 0) return 1;
  return 1 - levenshtein(na, nb) / max;
}

/** Inclusion de jetons : tous les jetons du plus court présents dans le plus long. */
export function tokenInclusion(a: string, b: string): boolean {
  const ta = norm(a).split(" ").filter(Boolean);
  const tb = norm(b).split(" ").filter(Boolean);
  if (ta.length === 0 || tb.length === 0) return false;
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const longSet = new Set(long);
  return short.every((t) => longSet.has(t));
}
