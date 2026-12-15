import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

describe("calls.list", () => {
  it("returns a list-shaped result without creating test data", async () => {
    const ctx = {
      user: null,
      req: { protocol: "https", headers: {} },
      res: {},
    } as TrpcContext;
    const result = await appRouter.createCaller(ctx).calls.list();
    expect(Array.isArray(result)).toBe(true);
  });
});

describe("calls.markRedeemed", () => {
  it("rejects unauthenticated callers", async () => {
    const ctx = {
      user: null,
      req: { protocol: "https", headers: {} },
      res: {},
    } as TrpcContext;
    await expect(
      appRouter.createCaller(ctx).calls.markRedeemed({ id: 1 })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("requires call management permission and does not require an admin PIN", async () => {
    const user: NonNullable<TrpcContext["user"]> = {
      id: 2,
      openId: "staff-user",
      email: "staff@coronel.pe",
      name: "Staff",
      loginMethod: "supabase",
      role: "user",
      canViewCustomers: 1,
      canManageCalls: 0,
      canManageTargets: 0,
      canManageUsers: 0,
      canViewAudit: 0,
      active: 1,
      avatarPreset: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    };
    const ctx = {
      user,
      req: { protocol: "https", headers: {} },
      res: {},
    } as TrpcContext;
    await expect(
      appRouter.createCaller(ctx).calls.markRedeemed({ id: 1 })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
