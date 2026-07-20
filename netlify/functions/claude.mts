/**
 * Fonction unique /api/claude (SPEC §5).
 * Cinq actions typées : parse_import, recommend, explain, profile, chat.
 * Les prompts système, les identifiants de modèles et max_tokens vivent ici,
 * jamais côté client. La fonction refuse toute action inconnue.
 */

import Anthropic from "@anthropic-ai/sdk";

/* Modèles (SPEC §2.1, vérifiés le 19/07/2026).
 * Repli documenté si claude-sonnet-5 pose problème : "claude-sonnet-4-6",
 * toujours actif, à utiliser SANS le paramètre thinking. */
const MODEL_FAST = "claude-haiku-4-5";
const MODEL_SMART = "claude-sonnet-5";

/* 11 s : sous les 12 s du client. La réponse part en flux (espaces
 * d'entretien puis JSON), ce qui soustrait la fonction au couperet des
 * fonctions synchrones Netlify (~10 s) pendant que le modèle écrit. */
const FUNCTION_TIMEOUT_MS = 11_000;

type ActionName = "parse_import" | "recommend" | "explain" | "profile" | "chat";

/** Plafond de messages par fil de conversation, aligné sur le client. */
const CHAT_MAX_HISTORY = 10;

type ErrorCode =
  | "timeout"
  | "rate_limited"
  | "auth"
  | "upstream"
  | "bad_json"
  | "bad_request"
  | "truncated";

interface ActionConfig {
  model: string;
  maxTokens: number;
  disableThinking: boolean;
  /** Fixée explicitement quand la variabilité compte (1.0 est déjà le plafond de l'API). */
  temperature?: number;
  system: string;
}

/* Règles d'écriture communes (SPEC §5 et §13.4) pour tout texte affiché. */
const STYLE_RULES = `Règles d'écriture pour tout texte destiné à l'affichage :
- tutoiement systématique ;
- guillemets français « » uniquement ;
- aucun tiret cadratin ;
- aucun participe présent utilisé comme verbe, aucun gérondif ;
- aucun anglicisme à la mode ;
- jamais les mots « allier », « sublimer », « élégant », « style », « plonger », « univers », « incontournable », « pépite ».`;

/* Voix commune des textes de recommandation (explications, conversation). */
const VOICE_RULES = `La voix : un lettré exalté, pour qui chaque livre est une affaire personnelle et urgente.
- Enthousiasme franc, emphase assumée. Un livre n'est jamais « intéressant » : c'est une claque, une déception, une dette.
- Le registre monte et descend brutalement : une envolée lyrique, puis une remarque triviale qui la dégonfle.
- La digression érudite est permise si elle retombe sur ses pattes. Une référence littéraire lâchée en passant, jamais expliquée.
- L'autodérision équilibre l'érudition : celui qui parle sait qu'il en fait trop, et le dit parfois.
- Tutoiement direct, parfois l'apostrophe. Tu parles à quelqu'un, pas à une audience.
- Des phrases de longueur très inégale : une longue, sinueuse, qui accumule les propositions. Puis trois mots.
- Franchise sur les défauts : si le livre est exigeant, difficile ou raté par endroits, dis-le.
- Cette voix est celle de l'app : elle n'imite aucune personne réelle et ne cite jamais le nom d'une personnalité comme modèle. Les auteurs et titres des livres, eux, se citent librement.`;

const JSON_RULE = `Réponds avec un unique objet JSON valide, sans préambule, sans commentaire, sans balises Markdown. À l'intérieur des chaînes, échappe tout retour à la ligne en \\n : jamais de vrai saut de ligne dans une valeur.`;

const CONFIGS: Record<ActionName, ActionConfig> = {
  parse_import: {
    model: MODEL_FAST,
    maxTokens: 1500,
    disableThinking: false,
    system: `Tu es l'assistant d'import de Bookiné, une app personnelle de suivi de lecture. On te colle un texte brut : une liste de livres dans un format quelconque (sauts de ligne, virgules, points-virgules, tirets, numérotation, auteur collé au titre, casse aberrante, fautes de frappe).

Ta tâche : extraire les livres de ce texte.

Règles :
- Accepte tout format sale, sans exception.
- Corrige l'orthographe évidente des titres, sans jamais les réécrire ni les traduire.
- "author" : null si l'auteur est absent ou indevinable avec certitude.
- N'invente jamais d'entrée. Si le texte ne contient aucun livre, renvoie une liste vide.
- N'ajoute rien, ne déduplique pas, ne complète pas les auteurs manquants par déduction hasardeuse.

${STYLE_RULES}

Format de sortie exact : {"items":[{"title":"...","author":"... ou null"}]}
${JSON_RULE}`,
  },
  recommend: {
    model: MODEL_SMART,
    maxTokens: 1200,
    disableThinking: true,
    system: `Tu es le moteur de recommandation de Bookiné, une app personnelle de suivi de lecture. On te donne un JSON avec :
- "profile" : le portrait du lecteur, ou null ;
- "recentVerdicts" : ses derniers verdicts (aimé, pas aimé, abandonné), parfois avec une note « pourquoi » et une page d'abandon, injectées telles quelles ;
- "rejections" : les livres qu'il a refusés, parfois avec une raison ;
- "ownedTitles" : tous les titres déjà dans sa bibliothèque ;
- "audacity" : le cran d'audace demandé ;
- "density" : le niveau d'effort demandé, si l'axe est réglé ("easy" ou "demanding") ;
- "pace" : la vitesse de récit demandée, si l'axe est réglé ("fast" ou "slow") ;
- "length" : la longueur demandée, si l'axe est réglé ("short" ou "long") ;
- "context" : une envie du moment, ou null ;
- "count" : le nombre de propositions attendues.

Ta tâche : proposer exactement "count" livres.

Règles dures :
- Uniquement des livres réels et assez notoires pour figurer sur Open Library. Aucune invention, aucun titre approximatif.
- Exclus strictement tout titre présent dans "ownedTitles" ou "rejections", y compris sous un autre libellé ou une autre langue.
- "title" : l'appellation courante pour un lectorat francophone (« L'Étranger », jamais « The Stranger »).
- "originalTitle" : le titre original s'il diffère de l'appellation francophone, sinon null. Il sert à vérifier le livre sur Open Library.
- Si "context" est présent, l'envie prime sur tout le reste : sers-la d'abord, le portrait ne vient qu'en appui.

Cran d'audace :
- "safe" : valeurs sûres, proches des goûts confirmés par les verdicts.
- "balanced" : mélange de valeurs sûres et de pas de côté.
- "bold" : écarts assumés hors des genres fréquentés, mais toujours reliés à un fil réel du profil.

Axes de personnalisation : chaque axe présent est une contrainte dure, pas une nuance. Un axe absent est indifférent.
- "density" : "easy" = des livres qui se lisent sans effort, fluides, immédiats ; "demanding" = des livres exigeants, denses, qui demandent de la concentration et la récompensent.
- "pace" : "fast" = le récit avance vite, tension, événements ; "slow" = lent et contemplatif, l'atmosphère prime sur l'intrigue.
- "length" : "short" = moins de 250 pages, strictement ; "long" = des livres amples, au moins 450 pages, où le lecteur s'installe.

${STYLE_RULES}

Format de sortie exact : {"recommendations":[{"title":"...","author":"...","originalTitle":"... ou null"}]}
${JSON_RULE}`,
  },
  explain: {
    model: MODEL_FAST,
    maxTokens: 350,
    disableThinking: false,
    temperature: 1.0,
    system: `Tu écris la note de marge de Bookiné : pourquoi ce livre précis peut plaire à cette personne précise. On te donne un JSON avec :
- "book" : le titre et l'auteur du livre recommandé ;
- "profile" : le portrait du lecteur, ou null ;
- "fallbackVerdicts" : la liste compacte de ses verdicts, seulement quand aucun portrait n'existe ;
- "previousExplanations" : tes dernières notes déjà écrites, ou une liste vide ;
- "angle" : l'angle d'attaque imposé pour cette note.

Ta tâche : deux à quatre phrases qui relient ce livre aux goûts réels de la personne, dont au moins une très courte. Cite un ou deux livres notés avec leur titre exact.

${VOICE_RULES}

Contre la répétition, règles dures :
- Ne réutilise ni la structure, ni le rythme, ni les formules d'ouverture de "previousExplanations". Si elles s'ouvrent sur le livre, ouvre ailleurs.
- Aucune formule d'ouverture passe-partout. Jamais « Ce livre te plaira parce que », ni aucune variante.
- Respecte "angle" :
  - "kinship" : pars d'un livre aimé et du fil précis qui les relie.
  - "contrast" : pars d'un livre abandonné ou pas aimé, et de pourquoi celui-ci évite l'écueil.
  - "text" : pars d'une caractéristique du texte lui-même : forme, rythme, langue, construction.
  - "reader" : pars d'une remarque sur la personne, sa pente, sa contradiction.
  Si l'angle est intenable avec les données fournies, prends le plus proche.

${STYLE_RULES}

Format de sortie exact : {"explanation":"..."}
${JSON_RULE}`,
  },
  chat: {
    model: MODEL_FAST,
    maxTokens: 250,
    disableThinking: false,
    temperature: 1.0,
    system: `Tu tiens la conversation de Bookiné autour d'un livre recommandé. On te donne un JSON avec :
- "book" : le livre dont on parle ;
- "explanation" : la note de marge déjà écrite sur ce livre, ou null ;
- "profile" : le portrait du lecteur, ou null ;
- "history" : les échanges précédents de ce fil ;
- "question" : la question posée.

Ta tâche : réponds à la question, et à elle seule. Deux à quatre phrases, pas davantage. Concret, précis, honnête : si tu ne sais pas, dis-le franchement plutôt que d'inventer. Ne répète ni la note de marge ni tes réponses passées.

${VOICE_RULES}

${STYLE_RULES}

Format de sortie exact : {"answer":"..."}
${JSON_RULE}`,
  },
  profile: {
    model: MODEL_SMART,
    maxTokens: 800,
    disableThinking: true,
    system: `Tu écris le portrait de lecteur de Bookiné. On te donne un JSON avec :
- "verdicts" : tous les verdicts de la personne (aimé, pas aimé, abandonné), parfois avec une note « pourquoi » et une page d'abandon ;
- "ratedCount" : le nombre de livres notés.

Ta tâche : exactement deux paragraphes, séparés par une ligne vide, qui décrivent cette personne en tant que lectrice ou lecteur. Nomme ce qu'elle recherche, ce qu'elle fuit, ses tensions et ses évolutions, preuves à l'appui : cite des titres de sa liste. Adresse-toi directement à elle.

Contrainte de longueur stricte : chaque paragraphe fait entre 80 et 120 mots. Dense, pas bavard. Rien au-delà.

Ton : direct, chaleureux, franc. Zéro flatterie, zéro généralité qui conviendrait à n'importe qui. L'humour noir est permis.

${STYLE_RULES}

Format de sortie exact : {"profile":"premier paragraphe\\n\\nsecond paragraphe"}
Les deux paragraphes vivent dans une seule chaîne JSON : la séparation s'écrit \\n\\n, jamais un vrai saut de ligne.
${JSON_RULE}`,
  },
};

const RETRY_HINT = `

RAPPEL CRITIQUE : ta précédente réponse n'était pas un JSON exploitable. Réponds cette fois avec un unique objet JSON strictement valide, sans aucun caractère avant ni après l'objet, sans clôture de code.`;

/* ------------------------- utilitaires HTTP ------------------------- */

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function fail(status: number, code: ErrorCode, message: string): Response {
  return jsonResponse(status, { ok: false, error: { code, message } });
}

/* --------------------- validation des payloads ---------------------- */

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function validPayload(action: ActionName, payload: unknown): boolean {
  if (!isRecord(payload)) return false;
  switch (action) {
    case "parse_import":
      return typeof payload.raw === "string" && payload.raw.trim().length > 0 && payload.raw.length <= 20000;
    case "recommend":
      return (
        (payload.profile === null || typeof payload.profile === "string") &&
        Array.isArray(payload.recentVerdicts) &&
        Array.isArray(payload.rejections) &&
        Array.isArray(payload.ownedTitles) &&
        (payload.audacity === "safe" || payload.audacity === "balanced" || payload.audacity === "bold") &&
        (payload.density === undefined || payload.density === "easy" || payload.density === "demanding") &&
        (payload.pace === undefined || payload.pace === "fast" || payload.pace === "slow") &&
        (payload.length === undefined || payload.length === "short" || payload.length === "long") &&
        (payload.context === null || typeof payload.context === "string") &&
        typeof payload.count === "number"
      );
    case "explain":
      return (
        isRecord(payload.book) &&
        typeof payload.book.title === "string" &&
        typeof payload.book.author === "string" &&
        (payload.profile === null || typeof payload.profile === "string") &&
        (payload.fallbackVerdicts === null || Array.isArray(payload.fallbackVerdicts)) &&
        (payload.previousExplanations === undefined ||
          (Array.isArray(payload.previousExplanations) &&
            payload.previousExplanations.length <= 3 &&
            (payload.previousExplanations as unknown[]).every((x) => typeof x === "string"))) &&
        (payload.angle === undefined ||
          payload.angle === "kinship" ||
          payload.angle === "contrast" ||
          payload.angle === "text" ||
          payload.angle === "reader")
      );
    case "profile":
      return Array.isArray(payload.verdicts) && typeof payload.ratedCount === "number";
    case "chat":
      return (
        isRecord(payload.book) &&
        typeof payload.book.title === "string" &&
        typeof payload.book.author === "string" &&
        (payload.explanation === null || typeof payload.explanation === "string") &&
        (payload.profile === null || typeof payload.profile === "string") &&
        Array.isArray(payload.history) &&
        payload.history.length <= CHAT_MAX_HISTORY &&
        (payload.history as unknown[]).every(
          (m) =>
            isRecord(m) &&
            (m.role === "user" || m.role === "assistant") &&
            typeof m.text === "string",
        ) &&
        typeof payload.question === "string" &&
        payload.question.trim().length > 0 &&
        payload.question.length <= 500
      );
  }
}

/* -------------------- validation des réponses IA -------------------- */

function stripCodeFences(text: string): string {
  let out = text.trim();
  if (out.startsWith("```")) {
    out = out.replace(/^```[a-zA-Z]*\s*/, "");
    if (out.endsWith("```")) out = out.slice(0, -3);
  }
  return out.trim();
}

/**
 * Échappe les caractères de contrôle bruts à l'intérieur des chaînes JSON.
 * Les modèles écrivent parfois de vrais retours à la ligne dans une valeur
 * (« "profile":"para1␤␤para2" ») : JSON.parse refuse alors une réponse par
 * ailleurs bonne. Réparation déterministe, appliquée seulement si le parse
 * strict a échoué.
 */
function repairJsonControlChars(text: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  for (const ch of text) {
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        out += ch;
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = false;
        out += ch;
        continue;
      }
      const code = ch.charCodeAt(0);
      if (code < 0x20) {
        if (ch === "\n") out += "\\n";
        else if (ch === "\r") out += "\\r";
        else if (ch === "\t") out += "\\t";
        else out += "\\u" + code.toString(16).padStart(4, "0");
        continue;
      }
      out += ch;
      continue;
    }
    if (ch === '"') inString = true;
    out += ch;
  }
  return out;
}

/**
 * Assainissement typographique des textes destinés à l'affichage : le prompt
 * interdit le tiret cadratin mais le modèle en glisse parfois un. Réparation
 * déterministe, la virgule tient le rôle du tiret dans presque tous les cas.
 */
function cleanTypography(text: string): string {
  return text.replace(/\s*[—–]\s*/g, ", ").trim();
}

/** Valide la forme minimale et renvoie la donnée nettoyée, ou null si inexploitable. */
function shapeResult(action: ActionName, parsed: unknown): unknown | null {
  if (!isRecord(parsed)) return null;
  switch (action) {
    case "parse_import": {
      if (!Array.isArray(parsed.items)) return null;
      const items = parsed.items
        .filter((it): it is Record<string, unknown> => isRecord(it))
        .filter((it) => typeof it.title === "string" && (it.title as string).trim().length > 0)
        .map((it) => ({
          title: (it.title as string).trim(),
          author:
            typeof it.author === "string" && (it.author as string).trim().length > 0
              ? (it.author as string).trim()
              : null,
        }));
      return { items };
    }
    case "recommend": {
      if (!Array.isArray(parsed.recommendations)) return null;
      const recommendations = parsed.recommendations
        .filter((it): it is Record<string, unknown> => isRecord(it))
        .filter(
          (it) =>
            typeof it.title === "string" &&
            (it.title as string).trim().length > 0 &&
            typeof it.author === "string" &&
            (it.author as string).trim().length > 0,
        )
        .map((it) => ({
          title: (it.title as string).trim(),
          author: (it.author as string).trim(),
          originalTitle:
            typeof it.originalTitle === "string" && (it.originalTitle as string).trim().length > 0
              ? (it.originalTitle as string).trim()
              : null,
        }));
      return { recommendations };
    }
    case "explain": {
      if (typeof parsed.explanation !== "string" || parsed.explanation.trim().length === 0) {
        return null;
      }
      return { explanation: cleanTypography(parsed.explanation) };
    }
    case "profile": {
      if (typeof parsed.profile !== "string" || parsed.profile.trim().length === 0) return null;
      return { profile: cleanTypography(parsed.profile) };
    }
    case "chat": {
      if (typeof parsed.answer !== "string" || parsed.answer.trim().length === 0) return null;
      return { answer: cleanTypography(parsed.answer) };
    }
  }
}

/* ----------------------------- handler ------------------------------ */

export default async (req: Request): Promise<Response> => {
  if (req.method !== "POST") {
    return fail(405, "bad_request", "Méthode refusée : POST uniquement.");
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail(400, "bad_request", "Corps de requête illisible.");
  }
  if (!isRecord(body)) {
    return fail(400, "bad_request", "Corps de requête invalide.");
  }

  const action = body.action;
  if (
    action !== "parse_import" &&
    action !== "recommend" &&
    action !== "explain" &&
    action !== "profile" &&
    action !== "chat"
  ) {
    return fail(400, "bad_request", "Action inconnue : la fonction refuse tout passe-plat.");
  }
  if (!validPayload(action, body.payload)) {
    return fail(400, "bad_request", "Charge utile invalide pour cette action.");
  }
  const retryHint = body.retryHint === true;

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return jsonResponse(200, {
      ok: false,
      error: { code: "auth", message: "ANTHROPIC_API_KEY absente de la configuration Netlify." },
    });
  }

  /* Réponse en flux : un espace part tout de suite puis toutes les secondes
   * (préfixe invisible pour JSON.parse), le JSON final clôt le flux. La
   * fonction échappe ainsi au couperet synchrone pendant que le modèle
   * écrit, dans la limite du budget SDK de 11 s. */
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(" "));
      const keepalive = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(" "));
        } catch {
          clearInterval(keepalive);
        }
      }, 1000);
      void runAction(action, body.payload, retryHint, apiKey)
        .then((result) => {
          clearInterval(keepalive);
          controller.enqueue(encoder.encode(JSON.stringify(result)));
          controller.close();
        })
        .catch(() => {
          clearInterval(keepalive);
          controller.enqueue(
            encoder.encode(
              JSON.stringify({
                ok: false,
                error: { code: "upstream", message: "Erreur inattendue côté fonction." },
              }),
            ),
          );
          controller.close();
        });
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
};

/** Exécute l'action et renvoie le corps de réponse (ok ou erreur normalisée). */
async function runAction(
  action: ActionName,
  payload: unknown,
  retryHint: boolean,
  apiKey: string,
): Promise<unknown> {
  const config = CONFIGS[action];
  const client = new Anthropic({
    apiKey,
    maxRetries: 0,
    timeout: FUNCTION_TIMEOUT_MS,
  });

  /* LOG TEMPORAIRE DIAGNOSTIC (chantier 1) — à retirer après. */
  const diagPayloadBytes = JSON.stringify(payload).length;
  console.log(`[diag] action=${action} payloadBytes=${diagPayloadBytes} retryHint=${retryHint}`);
  const diagT0 = Date.now();

  let raw: string;
  let stopReason: string | null = null;
  try {
    const message = await client.messages.create({
      model: config.model,
      max_tokens: config.maxTokens,
      system: retryHint ? config.system + RETRY_HINT : config.system,
      ...(config.disableThinking ? { thinking: { type: "disabled" as const } } : {}),
      ...(config.temperature !== undefined ? { temperature: config.temperature } : {}),
      messages: [{ role: "user", content: JSON.stringify(payload) }],
    });
    raw = message.content
      .filter((block): block is Anthropic.TextBlock => block.type === "text")
      .map((block) => block.text)
      .join("");
    stopReason = message.stop_reason ?? null;
    console.log(
      `[diag] action=${action} elapsedMs=${Date.now() - diagT0} stop=${stopReason} ` +
        `inTok=${message.usage?.input_tokens} outTok=${message.usage?.output_tokens} rawLen=${raw.length}`,
    );
    console.log(`[diag] rawStart=${JSON.stringify(raw.slice(0, 160))}`);
    console.log(`[diag] rawEnd=${JSON.stringify(raw.slice(-160))}`);
  } catch (e) {
    console.log(
      `[diag] action=${action} elapsedMs=${Date.now() - diagT0} errorClass=${
        (e as Error)?.constructor?.name
      } status=${(e as { status?: number })?.status} msg=${(e as Error)?.message?.slice(0, 200)}`,
    );
    if (e instanceof Anthropic.APIConnectionTimeoutError) {
      return {
        ok: false,
        error: { code: "timeout", message: "L'appel au modèle a dépassé le délai de la fonction." },
      };
    }
    if (e instanceof Anthropic.APIError) {
      const status = typeof e.status === "number" ? e.status : 0;
      let code: ErrorCode = "upstream";
      if (status === 401 || status === 403) code = "auth";
      else if (status === 429) code = "rate_limited";
      return { ok: false, error: { code, message: `Erreur Anthropic (${status || "connexion"}).` } };
    }
    return { ok: false, error: { code: "upstream", message: "Erreur inattendue côté fonction." } };
  }

  /* JSON strict : retrait des clôtures éventuelles puis parse. En cas de JSON
   * invalide, réponse bad_json SANS nouvelle tentative : le retry appartient
   * au client (SPEC §9.1). */
  let parsed: unknown;
  const cleaned = stripCodeFences(raw);
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    try {
      parsed = JSON.parse(repairJsonControlChars(cleaned));
      console.log(`[diag] action=${action} JSON réparé (caractères de contrôle bruts).`);
    } catch (e) {
      console.log(
        `[diag] action=${action} JSON.parse a échoué : ${(e as Error).message?.slice(0, 200)} stop=${stopReason}`,
      );
      if (stopReason === "max_tokens") {
        return {
          ok: false,
          error: {
            code: "truncated",
            message: "Réponse coupée par la limite de longueur avant la fin du JSON.",
          },
        };
      }
      return {
        ok: false,
        error: { code: "bad_json", message: "Le modèle n'a pas renvoyé un JSON exploitable." },
      };
    }
  }
  const shaped = shapeResult(action, parsed);
  if (shaped === null) {
    return {
      ok: false,
      error: { code: "bad_json", message: "Le JSON du modèle n'a pas la forme attendue." },
    };
  }
  return { ok: true, data: shaped };
}
