import type { JwtService } from "@nestjs/jwt";
import type { PrismaService } from "../../prisma/prisma.service";
import { AuthService } from "./auth.service";
import type { FirebaseService } from "./firebase.service";

describe("Firebase employee access", () => {
  const employee = {
    id: "employee-id",
    business: { id: "salon-id", name: "Salón", plan: "BASIC" },
  };
  const findMany = jest.fn();
  const verifyIdToken = jest.fn();
  const auth = new AuthService(
    { employee: { findMany } } as unknown as PrismaService,
    {} as JwtService,
    { isEnabled: () => true, verifyIdToken } as unknown as FirebaseService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("resolves verified Google and password identities to the same employee assignment", async () => {
    findMany.mockResolvedValue([employee]);
    verifyIdToken.mockResolvedValue({
      uid: "firebase-id",
      email: "Staff@ejemplo.com",
      emailVerified: true,
      role: "user",
    });

    const google = await auth.verifyToken("google-token");
    const password = await auth.verifyToken("password-token");
    expect(google).toEqual(password);
    expect(password).toMatchObject({
      uid: "firebase-id",
      role: "employee",
      employeeId: "employee-id",
      tenantId: "salon-id",
      plan: "BASIC",
    });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { email: { equals: "Staff@ejemplo.com", mode: "insensitive" } },
      }),
    );
  });

  it("drops stale tenant claims when a verified employee no longer has an assignment", async () => {
    findMany.mockResolvedValue([]);
    verifyIdToken.mockResolvedValue({
      uid: "firebase-id",
      email: "staff@ejemplo.com",
      emailVerified: true,
      role: "employee",
      tenantId: "old-salon-id",
    });
    expect(await auth.verifyToken("token")).toMatchObject({
      role: "employee",
      tenantId: undefined,
    });
  });

  it("does not grant staff privileges to unverified email addresses", async () => {
    verifyIdToken.mockResolvedValue({
      uid: "firebase-id",
      email: "staff@ejemplo.com",
      emailVerified: false,
      role: "employee",
      tenantId: "salon-id",
    });
    expect(await auth.verifyToken("token")).toMatchObject({
      role: "employee",
      tenantId: undefined,
    });
    expect(findMany).not.toHaveBeenCalled();
  });

  it("keeps employee unassigned when the same verified email appears in multiple businesses", async () => {
    findMany.mockResolvedValue([
      employee,
      { id: "employee-2", business: { id: "salon-2", name: "Otro Salón", plan: "PRO" } },
    ]);
    verifyIdToken.mockResolvedValue({
      uid: "firebase-id",
      email: "staff@ejemplo.com",
      emailVerified: true,
      role: "user",
      tenantId: "salon-id",
    });

    const resolved = await auth.verifyToken("token");
    expect(resolved).toMatchObject({
      role: "employee",
      tenantId: undefined,
    });
    expect(resolved.employeeId).toBeUndefined();
  });
});
