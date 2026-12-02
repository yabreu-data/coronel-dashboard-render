import { describe, expect, it } from "vitest";
import {
  buildActionPlan,
  buildClientMix,
  buildStoryHeadline,
  classifyCommentThemes,
  countByMonth,
  subjectForTheme,
  titleCaseName,
} from "@shared/analysisStory";

describe("classifyCommentThemes", () => {
  it("separa elogios, quejas y pedidos", () => {
    const themes = classifyCommentThemes([
      { comment: "Excelente atención, muy amables", quality: "Bueno" },
      { comment: "El pollo estaba crudo y salado", quality: "Malo" },
      { comment: "Alguna promo con bebida", quality: "Bueno" },
    ]);
    const byLabel = Object.fromEntries(themes.map(t => [t.label, t.kind]));
    expect(byLabel["Atención"]).toBe("praise");
    expect(byLabel["Sabor y cocción"]).toBe("complain");
    expect(byLabel["Promociones y ofertas"]).toBe("ask");
  });

  it("ignora comentarios ilegibles", () => {
    const themes = classifyCommentThemes([
      { comment: "Error de lectura", quality: "Regular" },
    ]);
    expect(themes).toHaveLength(0);
  });

  it("no cuenta las papas crocantes como queja", () => {
    const themes = classifyCommentThemes([
      { comment: "Las papitas mas crocantes", quality: "Bueno" },
    ]);
    expect(themes.map(t => t.label)).toEqual(["Papas crocantes"]);
  });

  it("ordena elogios antes que quejas y pedidos", () => {
    const themes = classifyCommentThemes([
      { comment: "demoran mucho", quality: "Regular" },
      { comment: "buena atención", quality: "Bueno" },
      { comment: "música de fondo", quality: "Bueno" },
    ]);
    expect(themes.map(t => t.kind)).toEqual(["praise", "complain", "ask"]);
  });
});

describe("buildStoryHeadline", () => {
  it("usa la queja dominante cuando la calidad es alta", () => {
    const result = buildStoryHeadline({
      total: 120,
      good: 105,
      scored: 114,
      positivePct: 92,
      topComplaint: "Sabor y cocción",
    });
    expect(result.headline).toBe(
      "Tus clientes salen felices. La cocina es lo único que te resta."
    );
    expect(result.problem).toBe("La cocina");
    expect(result.headline).toContain(result.problem!);
  });

  it("marca el problema dentro del titular en calidad media", () => {
    const result = buildStoryHeadline({
      total: 100,
      good: 70,
      scored: 100,
      positivePct: 70,
      topComplaint: "Demoras",
    });
    expect(result.problem).toBe("la espera");
    expect(result.headline).toContain("la espera");
  });

  it("cambia el mensaje cuando la calidad baja", () => {
    const result = buildStoryHeadline({
      total: 100,
      good: 70,
      scored: 100,
      positivePct: 70,
      topComplaint: "Demoras",
    });
    expect(result.headline).toContain("se está resintiendo");
  });

  it("avisa cuando no hay datos calificados", () => {
    const result = buildStoryHeadline({
      total: 0,
      good: 0,
      scored: 0,
      positivePct: 0,
    });
    expect(result.headline).toContain("Todavía no hay respuestas");
  });
});

describe("subjectForTheme", () => {
  it("traduce la etiqueta técnica", () => {
    expect(subjectForTheme("Sabor y cocción")).toBe("la cocina");
    expect(subjectForTheme("Demoras")).toBe("la espera");
    expect(subjectForTheme("Otra cosa")).toBe("otra cosa");
  });
});

describe("buildClientMix", () => {
  it("cuenta recurrentes y fieles como clientes que vuelven", () => {
    const mix = buildClientMix([
      { segment: "Nuevo" },
      { segment: "Nuevo" },
      { segment: "Recurrente" },
      { segment: "Fiel" },
    ]);
    expect(mix.unique).toBe(4);
    expect(mix.repeat).toBe(2);
    expect(mix.fresh).toBe(2);
    expect(mix.freshPct).toBe(50);
    expect(mix.repeatPct).toBe(50);
  });

  it("no divide entre cero", () => {
    expect(buildClientMix([])).toEqual({
      unique: 0,
      fresh: 0,
      repeat: 0,
      freshPct: 0,
      repeatPct: 0,
    });
  });
});

describe("buildActionPlan", () => {
  it("prioriza el motivo de queja dominante", () => {
    const plan = buildActionPlan({
      topComplaint: "Sabor y cocción",
      birthdaysToday: 1,
      birthdaysWeek: 3,
      atRisk: 9,
    });
    expect(plan).toHaveLength(3);
    expect(plan[0].title).toBe("Controlar sal y cocción");
    expect(plan[1].title).toContain("3 cumpleaños");
    expect(plan[2].title).toContain("9 insatisfechos");
  });

  it("cae a una acción genérica sin queja conocida", () => {
    const plan = buildActionPlan({
      topComplaint: null,
      birthdaysToday: 0,
      birthdaysWeek: 0,
      atRisk: 2,
    });
    expect(plan[0].title).toBe("Revisar los motivos de queja");
  });
});

describe("titleCaseName", () => {
  it("normaliza nombres en minúsculas", () => {
    expect(titleCaseName("marcela chuquihuara")).toBe("Marcela Chuquihuara");
    expect(titleCaseName("cesar gonzales")).toBe("Cesar Gonzales");
  });

  it("respeta partículas", () => {
    expect(titleCaseName("juan de la cruz")).toBe("Juan de la Cruz");
  });
});

describe("countByMonth", () => {
  it("agrupa y ordena por mes", () => {
    const result = countByMonth([
      { timestamp: "18/09/2026 18:42:23" },
      { timestamp: "20/09/2026 09:00:00" },
      { timestamp: "19/11/2026 16:21:55" },
    ]);
    expect(result).toEqual([
      { key: "2026-09", count: 2 },
      { key: "2026-11", count: 1 },
    ]);
  });
});
