import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

const caller = appRouter.createCaller({
  user: undefined,
  req: {} as TrpcContext["req"],
  res: {} as TrpcContext["res"],
});

describe("responsibleUsers admin PIN checks", () => {
  it("requires valid admin PIN to save a responsible user", async () => {
    await expect(
      caller.responsibleUsers.save({
        name: "Encargado Prueba",
        email: "prueba@coronel.pe",
        active: 1,
        adminPin: "0000",
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("requires valid admin PIN to update a responsible user", async () => {
    await expect(
      caller.responsibleUsers.update({
        id: 1,
        name: "Encargado Editado",
        email: null,
        active: 0,
        adminPin: "0000",
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("requires valid admin PIN to delete a responsible user", async () => {
    await expect(
      caller.responsibleUsers.delete({
        id: 1,
        adminPin: "0000",
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
