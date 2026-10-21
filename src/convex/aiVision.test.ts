import { describe, expect, it } from "vitest";
import { extractJsonObject } from "./aiVision";

/**
 * Le modèle vision peut renvoyer le JSON entouré de texte ou de balises
 * markdown (« ```json ... ``` »). extractJsonObject doit retrouver
 * l'objet JSON quelle que soit la présentation.
 */
describe("extractJsonObject (réponse IA vision)", () => {
  it("extrait un objet JSON propre", () => {
    const res = extractJsonObject('{"label":"Toyota Corolla","color":"blanc"}');
    expect(res?.["label"]).toBe("Toyota Corolla");
    expect(res?.["color"]).toBe("blanc");
  });

  it("extrait un objet entouré de balises markdown", () => {
    const raw = 'Voici le résultat :\n```json\n{"label":"Moto","category":"moto"}\n```\nFin.';
    const res = extractJsonObject(raw);
    expect(res?.["label"]).toBe("Moto");
    expect(res?.["category"]).toBe("moto");
  });

  it("extrait un objet avec texte autour et champs imbriqués d'accolades", () => {
    const raw = '{"label":"Vélo","category":"velo","notes":"{}"} coût';
    const res = extractJsonObject(raw);
    expect(res?.["label"]).toBe("Vélo");
    expect(res?.["notes"]).toBe("{}");
  });

  it("convertit les nombres en chaînes", () => {
    const res = extractJsonObject('{"label":"X","model":2015}');
    expect(res?.["model"]).toBe("2015");
  });

  it("retourne null pour une réponse sans JSON", () => {
    expect(extractJsonObject("Pardon, je ne peux pas助于.")).toBeNull();
    expect(extractJsonObject("")).toBeNull();
  });

  it("retourne null pour un JSON invalide", () => {
    expect(extractJsonObject('{"label": "incomplet"')).toBeNull();
  });

  it("trim les valeurs gratuitaires", () => {
    const res = extractJsonObject('{"color":"  rouge  "}');
    expect(res?.["color"]).toBe("rouge");
  });
});
