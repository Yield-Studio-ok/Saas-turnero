import { ValidationPipe, type INestApplication } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import { PrismaService } from "../../prisma/prisma.service";
import { AuthGuard } from "../auth/auth.guard";
import { AuthService } from "../auth/auth.service";
import type { AuthUser } from "../auth/auth.types";
import { ChatbotController } from "./chatbot.controller";
import { ChatbotService } from "./chatbot.service";

const owner: AuthUser = {
  role: "owner",
  uid: "owner-1",
  email: "owner@example.test",
  tenantId: "local-1",
};
const employee: AuthUser = {
  role: "employee",
  uid: "user-2",
  email: "employee@example.test",
  tenantId: "local-2",
  employeeId: "employee-2",
};

describe("ChatbotService", () => {
  const prisma = {
    business: { findUnique: jest.fn() },
    appointment: { count: jest.fn() },
    employee: { findFirst: jest.fn(), count: jest.fn() },
    service: { count: jest.fn() },
  };
  let service: ChatbotService;

  beforeEach(() => {
    const env = { ...process.env };
    delete env.GEMINI_API_KEY;
    jest.replaceProperty(process, "env", env);
    jest.resetAllMocks();
    prisma.business.findUnique.mockResolvedValue({ id: owner.tenantId });
    prisma.employee.findFirst.mockResolvedValue({ id: employee.employeeId });
    service = new ChatbotService(prisma as unknown as PrismaService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it.each([undefined, "synthetic-gemini-key"])(
    "answers a correction and sends each role to its actual menu (Gemini key %s)",
    async (apiKey) => {
      if (apiKey) process.env.GEMINI_API_KEY = apiKey;
      const fetchMock = jest
        .spyOn(globalThis, "fetch")
        .mockRejectedValue(new Error("unexpected SDK request"));
      const query = "No existe una sección empleados";
      const employeeReply = await service.ask(query, employee);
      expect(employeeReply.reply).toContain("Tenés razón");
      expect(employeeReply.reply).toContain("Mis Turnos");
      expect(employeeReply.reply).toContain("Disponibilidad");

      const ownerReply = await service.ask(query, owner);
      expect(ownerReply.reply).toContain("En Turnos");
      expect(ownerReply.reply).not.toContain("Mis Turnos");

      await expect(service.ask("¿Dónde configuro los servicios?", owner)).resolves.toMatchObject({
        reply: expect.stringContaining("Catálogo"),
      });
      await expect(service.ask("¿Dónde configuro los servicios?", employee)).resolves.toMatchObject(
        {
          reply: expect.stringContaining("Mis Turnos"),
        },
      );
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("counts confirmed appointments for the role and local day, even after UTC midnight", async () => {
    jest.useFakeTimers({ now: new Date("2026-11-30T01:30:00.000Z") });
    prisma.appointment.count.mockResolvedValueOnce(5).mockResolvedValueOnce(2);

    const ownerReply = await service.ask("¿Cuántos turnos tengo hoy?", owner);
    expect(ownerReply.reply).toContain("Turnos confirmados hoy en tu local: 5");
    expect(prisma.business.findUnique).toHaveBeenCalledWith({
      where: {
        id: owner.tenantId,
        OR: [{ ownerId: owner.uid }, { owner: { firebaseUid: owner.uid } }],
      },
      select: { id: true },
    });
    expect(prisma.appointment.count).toHaveBeenNthCalledWith(1, {
      where: { businessId: owner.tenantId, date: "2026-11-29", status: "confirmed" },
    });

    const employeeReply = await service.ask("¿Cuántas citas tengo hoy?", employee);
    expect(employeeReply.reply).toContain("Tus turnos confirmados de hoy: 2");
    expect(prisma.employee.findFirst).toHaveBeenCalledWith({
      where: { businessId: employee.tenantId, id: employee.employeeId },
      select: { id: true },
    });
    expect(prisma.appointment.count).toHaveBeenNthCalledWith(2, {
      where: {
        businessId: employee.tenantId,
        employeeId: employee.employeeId,
        date: "2026-11-29",
        status: "confirmed",
      },
    });
  });

  it("resolves employee sessions that only carry email within the session local", async () => {
    prisma.appointment.count.mockResolvedValue(0);
    const result = await service.ask("cantidad de turnos", { ...employee, employeeId: undefined });
    expect(result.reply).toContain("Tus turnos confirmados de hoy: 0");
    expect(prisma.employee.findFirst).toHaveBeenCalledWith({
      where: { businessId: employee.tenantId, email: employee.email },
      select: { id: true },
    });
  });

  it("counts active services and team members in the owner's local", async () => {
    prisma.service.count.mockResolvedValue(0);
    prisma.employee.count.mockResolvedValue(3);
    const services = await service.ask("¿Cuántos servicios tengo?", owner);
    const team = await service.ask("¿Cuántos empleados tiene el local?", owner);
    expect(services.reply).toContain("Servicios configurados en tu local: 0");
    expect(team.reply).toContain("Profesionales registrados en tu local: 3");
    expect(prisma.service.count).toHaveBeenCalledWith({
      where: { businessId: owner.tenantId, deletedAt: null },
    });
    expect(prisma.employee.count).toHaveBeenCalledWith({ where: { businessId: owner.tenantId } });
  });

  it("reports unavailable metrics when the session has no local or matching employee", async () => {
    prisma.employee.findFirst.mockResolvedValue(null);
    const noLocal = await service.ask("¿Cuántos turnos tengo hoy?", {
      ...owner,
      tenantId: undefined,
    });
    const noEmployee = await service.ask("¿Cuántos turnos tengo hoy?", employee);
    expect(noLocal.reply).toContain("No pude verificar");
    expect(noEmployee.reply).toContain("No pude verificar");
    expect(prisma.business.findUnique).not.toHaveBeenCalled();
    expect(prisma.appointment.count).not.toHaveBeenCalled();
  });

  it("distinguishes a database error and unsupported time range from zero", async () => {
    prisma.appointment.count.mockRejectedValue(new Error("database is unavailable"));
    const outage = await service.ask("¿Cuántos turnos tengo hoy?", owner);
    const future = await service.ask("¿Cuántos turnos tengo mañana?", owner);
    expect(outage.reply).toContain("No pude verificar");
    expect(future.reply).toContain("No pude verificar");
    expect(prisma.appointment.count).toHaveBeenCalledTimes(1);
  });

  it("uses Gemini to classify a paraphrase and returns a verified count for the session", async () => {
    process.env.GEMINI_API_KEY = "synthetic-gemini-key";
    const fetchMock = jest
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () =>
        Response.json({ candidates: [{ content: { parts: [{ text: "appointmentsToday" }] } }] }),
      );
    prisma.appointment.count.mockResolvedValue(2);

    const result = await service.ask("¿Hay mucho trabajo confirmado para hoy?", employee);

    expect(result.reply).toContain("Tus turnos confirmados de hoy: 2");
    const [url, request] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toContain("gemini-3.5-flash-lite:generateContent");
    expect(request?.body).toContain("Rol de la sesión: employee");
    expect(request?.body).toContain("Mis Turnos");
    expect(request?.body).not.toContain(employee.tenantId);
    expect(request?.body).not.toContain(employee.email);
  });

  it.each([
    [owner, "Turnos", "Catálogo"],
    [employee, "Mis Turnos", "Disponibilidad"],
  ])(
    "reports an unavailable classifier and offers a next step for %p",
    async (user, first, second) => {
      process.env.GEMINI_API_KEY = "synthetic-gemini-key";
      const provider = jest
        .spyOn(globalThis, "fetch")
        .mockResolvedValue(
          Response.json({ error: { message: "temporarily unavailable" } }, { status: 503 }),
        );

      const result = await service.ask("¿Cómo me organizo mejor?", user);

      expect(provider).toHaveBeenCalledTimes(1);
      expect(result.reply).toContain("Volvé a intentar");
      expect(result.reply).toContain(first);
      expect(result.reply).toContain(second);
      expect(result.reply).not.toContain("temporarily unavailable");
      expect(prisma.appointment.count).not.toHaveBeenCalled();
    },
  );

  it("uses role-specific fallback when Gemini fails or returns unsupported output", async () => {
    process.env.GEMINI_API_KEY = "synthetic-gemini-key";
    jest
      .spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new Error("network failure"))
      .mockImplementationOnce(async () =>
        Response.json({
          candidates: [{ content: { parts: [{ text: "99 turnos en Empleados" }] } }],
        }),
      );

    for (const _ of [0, 1]) {
      const result = await service.ask("¿Cómo me organizo mejor?", employee);
      expect(result.reply).toContain("Mis Turnos");
      expect(result.reply).not.toContain("99");
      expect(result.reply).not.toContain("Empleados");
    }
  });
});

describe("POST /chatbot/ask", () => {
  let app: INestApplication;
  const ask = jest.fn();
  const verifyToken = jest.fn();

  beforeAll(async () => {
    const testModule = await Test.createTestingModule({
      controllers: [ChatbotController],
      providers: [
        { provide: ChatbotService, useValue: { ask } },
        { provide: AuthService, useValue: { verifyToken } },
        { provide: APP_GUARD, useClass: AuthGuard },
      ],
    }).compile();
    app = testModule.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
    await app.listen(0, "127.0.0.1");
  });

  afterAll(async () => {
    await app?.close();
  });

  it("requires a session and accepts only the message as client input", async () => {
    const message = "¿Cuántos turnos tengo?";
    const url = `${await app.getUrl()}/chatbot/ask`;
    const body = JSON.stringify({ message });
    const contentType = { "Content-Type": "application/json" };
    const headers = { ...contentType, Authorization: "Bearer synthetic-token" };
    verifyToken.mockResolvedValue(employee);
    ask.mockResolvedValue({ reply: "Tus turnos confirmados de hoy: 1." });

    const anonymous = await fetch(url, { method: "POST", headers: contentType, body });
    expect(anonymous.status).toBe(401);

    const overridden = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ message, businessId: owner.tenantId, role: owner.role }),
    });
    expect(overridden.status).toBe(400);

    const authenticated = await fetch(url, { method: "POST", headers, body });
    expect(authenticated.status).toBe(201);
    expect(await authenticated.json()).toEqual({ reply: "Tus turnos confirmados de hoy: 1." });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledWith(message, employee);
  });
});
