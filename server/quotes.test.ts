import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

const caller = appRouter.createCaller({
  user: undefined,
  req: {} as TrpcContext["req"],
  res: {} as TrpcContext["res"],
});

describe("quotes admin PIN checks", () => {
  it("requires valid admin PIN to save a tariff catalog item", async () => {
    await expect(
      caller.quotes.saveCatalogItem({
        name: "Combo prueba",
        category: "combo",
        unitPriceCents: 1600,
        specialPriceCents: 1500,
        minVolumeForSpecial: 30,
        active: 1,
        adminPin: "0000",
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("requires valid admin PIN to update a tariff catalog item", async () => {
    await expect(
      caller.quotes.updateCatalogItem({
        id: 1,
        name: "Combo editado",
        category: "combo",
        unitPriceCents: 1800,
        specialPriceCents: 1600,
        minVolumeForSpecial: 30,
        active: 1,
        adminPin: "0000",
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("requires valid admin PIN to delete a tariff catalog item", async () => {
    await expect(
      caller.quotes.deleteCatalogItem({
        id: 1,
        adminPin: "0000",
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
