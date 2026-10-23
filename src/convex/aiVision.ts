"use node";

import axios from "axios";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { action } from "./_generated/server";

/**
 * Reconnaissances des attributs d'un bien par IA (vision) pour préremplir
 * le formulaire d'entrée. La photo (prise à la caméra ou importée, déjà
 * compressée côté client) est envoyée à la passerelle d'intégration
 * Freebuff/OpenAILLM-compatible : VLY_INTEGRATION_KEY est automatiquement
 * injecté sur ce déploiement Convex (cf. integrations.md).
 */

/** Catégories autorisées (doivent correspondre à schema.ts + CATEGORY_KEYS). */
const CATEGORIES = [
  "automobile",
  "moto",
  "velo",
  "electromenager",
  "outil",
  "autre",
] as const;

/** Taille max de base64 acceptée (~600 Ko de JPEG compressé). */
const MAX_B64_LENGTH = 800_000;

const SYSTEM_PROMPT = `Tu es un assistant de saisie pour la fourrière municipale.
À partir de la photo (véhicule, objet, ou document de procès-verbal), extrais les informations visibles du bien saisi.
Réponds UNIQUEMENT avec un objet JSON, sans texte autour, avec exactement ces clés :
{
  "label": string,            // désignation PRÉCISE du bien avec marque et gamme si identifiable, ex. "Volkswagen Tiguan", "Toyota Corolla" — jamais juste "Voiture" (obligatoire si identifiable)
  "category": string,         // EXACTEMENT l'une de ces valeurs en minuscules : "automobile" (toute voiture/4 roues), "moto", "velo", "electromenager", "outil", "autre"
  "plateNumber": string,      // plaque d'immatriculation lue sur la photo (caractères exacts), ou ""
                              // (plaque tunisienne : transcris « تونس » en "TN", ex. « 231 تونس 7933 » → « 231 TN 7933 »)
  "brand": string,            // marque visible (Toyota, Samsung, Boser...), ou ""
  "model": string,            // modèle / référence visible, ou ""
  "color": string,            // couleur dominante du bien en français ("blanc", "rouge"...), ou ""
  "ownerName": string,        // nom du propriétaire UNIQUEMENT s'il est visible sur un document, ou ""
  "ownerPhone": string,       // téléphone visible sur un document, ou ""
  "seizingAuthority": string, // autorité de saisie indiquée sur un document (Police, Gendarmerie...), ou ""
  "seizurePvNumber": string,  // numéro de PV visible sur un document, ou ""
  "notes": string             // toute autre information utile en une ligne, ou ""
}
Règles : ne devine pas — laisse "" si non visible ni lisible ; textes en français ;
ne réponds pas avec autre chose que le JSON.`;

export type RecognizedItem = {
  label?: string;
  category?: (typeof CATEGORIES)[number];
  plateNumber?: string;
  brand?: string;
  model?: string;
  color?: string;
  ownerName?: string;
  ownerPhone?: string;
  seizingAuthority?: string;
  seizurePvNumber?: string;
  notes?: string;
};

/**
 * Extrait le premier objet JSON d'une réponse de modèle (tolère les
 * balises de code markdown et du texte environnant). Exporté pur pour tests.
 */
export function extractJsonObject(raw: string): Record<string, string> | null {
  if (!raw) return null;
  // Retire les balises markdown ```json ... ```
  const cleaned = raw.replace(/```(?:json)?\s*/g, "").trim();
  const start = cleaned.indexOf("{");
  if (start === -1) return null;
  // Recherche l'accolade fermante équilibrée
  let depth = 0;
  for (let i = start; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          const parsed: unknown = JSON.parse(cleaned.slice(start, i + 1));
          if (typeof parsed === "object" && parsed !== null) {
            const out: Record<string, string> = {};
            for (const [k, v0] of Object.entries(parsed as Record<string, unknown>)) {
              if (typeof v0 === "string") out[k] = v0.trim();
              else if (typeof v0 === "number") out[k] = String(v0);
            }
            return out;
          }
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/** Type-guard : la chaîne est une catégorie du domaine ? */
function isCategory(value: string): value is (typeof CATEGORIES)[number] {
  return (CATEGORIES as readonly string[]).includes(value);
}

/** Limite un champ texte et supprime les vides. */
function shapeString(v0: unknown, max: number): string | undefined {
  const s = typeof v0 === "string" ? v0.trim() : "";
  return s ? s.slice(0, max) : undefined;
}

export const recognizeItem = action({
  args: {
    imageBase64: v.string(),
    mediaType: v.optional(v.string()),
  },
  handler: async (
    ctx,
    args,
  ): Promise<RecognizedItem | { error: string; detail?: string }> => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("401: Authentification requise");

    if (args.imageBase64.length > MAX_B64_LENGTH) {
      return { error: "image-too-large" };
    }

    const key = process.env.VLY_INTEGRATION_KEY;
    if (!key) {
      return { error: "ai-unavailable" };
    }

    const base =
      process.env.VLY_INTEGRATION_BASE_URL || "https://integrations.vly.ai";
    const url = `${base.replace(/\/+$/, "")}/v1/llm/chat/completions`;
    const model = process.env.VLY_VISION_MODEL || "gpt-4o-mini";
    // Type MIME strictement contrôlé : seul un sous-ensemble image est
    // accepté — un type fautif casserait l'URL de données (image illisible
    // pour le modèle → champs vides). Défaut : JPEG.
    const mediaType = /^image\/(jpeg|jpg|png|webp)$/.test(
      args.mediaType ?? "",
    )
      ? (args.mediaType as string)
      : "image/jpeg";

    const messages = [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "Extrais les attributs du bien visible sur cette photo au format JSON demandé.",
          },
          {
            type: "image_url",
            image_url: {
              url: `data:${mediaType};base64,${args.imageBase64}`,
            },
          },
        ],
      },
    ];

    let content: string;
    try {
      const res = await axios.post(
        url,
        { model, messages, temperature: 0, max_tokens: 500 },
        {
          headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
          },
          timeout: 45_000,
        },
      );
      const data = res.data as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      content = data?.choices?.[0]?.message?.content ?? "";
    } catch (error) {
      const httpError = error as {
        response?: { status?: number; data?: { error?: string } };
        code?: string;
      };
      const status = httpError.response?.status ?? 0;
      const detail =
        httpError.code ??
        (error instanceof Error ? error.message : String(error)) ??
        "";
      // Jamais stringify complet : la réponse peut contenir les headers.
      const gatewayDetail =
        typeof httpError.response?.data?.error === "string"
          ? httpError.response.data.error.slice(0, 160)
          : "";
      console.error(
        `[aiVision] gateway error status=${status} detail=${detail} gateway=${gatewayDetail}`,
      );
      return {
        error: status ? `ai-failed-${status}` : "ai-network",
        detail: (gatewayDetail || detail).slice(0, 160),
      };
    }

    const parsed = extractJsonObject(content);
    if (!parsed) return { error: "ai-unreadable" };

    const rawCategory = typeof parsed.category === "string" ? parsed.category.trim() : "";
    const category = isCategory(rawCategory) ? rawCategory : undefined;

    // Allocation de garde : jamais en filaire dans l'application.
    const recognized: RecognizedItem = {
      label: shapeString(parsed.label, 120),
      category,
      plateNumber: shapeString(parsed.plateNumber, 32),
      brand: shapeString(parsed.brand, 60),
      model: shapeString(parsed.model, 80),
      color: shapeString(parsed.color, 40),
      ownerName: shapeString(parsed.ownerName, 120),
      ownerPhone: shapeString(parsed.ownerPhone, 32),
      seizingAuthority: shapeString(parsed.seizingAuthority, 120),
      seizurePvNumber: shapeString(parsed.seizurePvNumber, 60),
      notes: shapeString(parsed.notes, 500),
    };
    if (recognized.category === undefined) delete recognized.category;
    return recognized;
  },
});
