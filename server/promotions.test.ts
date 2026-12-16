import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

const caller = appRouter.createCaller({
  user: undefined,
  req: {} as TrpcContext["req"],
  res: {} as TrpcContext["res"],
});

describe("promotions admin PIN checks", () => {
  it("requires valid admin PIN to save a promotion", async () => {
    await expect(
      caller.promotions.save({
        name: "Postre de prueba",
        category: "general",
        active: 1,
        adminPin: "0000",
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("requires valid admin PIN to update a promotion with custom audience", async () => {
    await expect(
      caller.promotions.update({
        id: 1,
        name: "Postre actualizado",
        category: "Para familias los domingos",
        active: 0,
        adminPin: "0000",
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("requires valid admin PIN to delete a promotion", async () => {
    await expect(
      caller.promotions.delete({
        id: 1,
        adminPin: "0000",
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
