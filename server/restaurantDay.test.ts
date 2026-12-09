import { describe, expect, it } from "vitest";
import { parseRestaurantDay } from "./restaurantDay";

describe("parseRestaurantDay", () => {
  it("interpreta el día en hora de Bogotá, no del servidor", () => {
    const desde = parseRestaurantDay("2026-11-13", false);
    const hasta = parseRestaurantDay("2026-11-13", true);
    expect(desde?.toISOString()).toBe("2026-11-13T05:00:00.000Z");
    expect(hasta?.toISOString()).toBe("2026-11-14T04:59:59.999Z");
  });

  it("incluye los eventos de la noche de ese día", () => {
    // 13 de noviembre, 8:46 p. m. en Bogotá = 14 de noviembre 01:46 UTC.
    const evento = new Date("2026-11-14T01:46:00.000Z");
    const desde = parseRestaurantDay("2026-11-13", false)!;
    const hasta = parseRestaurantDay("2026-11-13", true)!;
    expect(evento >= desde && evento <= hasta).toBe(true);
  });

  it("no incluye el día siguiente ni el anterior", () => {
    const desde = parseRestaurantDay("2026-11-13", false)!;
    const hasta = parseRestaurantDay("2026-11-13", true)!;
    expect(new Date("2026-11-14T05:00:00.000Z") > hasta).toBe(true);
    expect(new Date("2026-11-13T04:59:59.999Z") < desde).toBe(true);
  });

  it("sin fecha no devuelve nada", () => {
    expect(parseRestaurantDay(undefined, false)).toBeUndefined();
    expect(parseRestaurantDay("", true)).toBeUndefined();
  });

  it("rechaza formatos que no son ISO", () => {
    expect(() => parseRestaurantDay("13/11/2026", false)).toThrow();
  });
});
