import { Injectable, Logger } from "@nestjs/common";
import { GoogleGenerativeAI, GoogleGenerativeAIFetchError } from "@google/generative-ai";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthUser } from "../auth/auth.types";

const intents = {
  appointmentsToday: /\b(cuant[oa]s|cantidad|total)\b.*\b(turnos?|citas?|reservas?)\b/,
  serviceCount: /\b(cuant[oa]s|cantidad|total)\b.*\bservicios?\b/,
  teamCount: /\b(cuant[oa]s|cantidad|total)\b.*\b(empleados?|profesionales|personas)\b/,
  appointments: /\b(turnos?|citas?|agenda|reservas?)\b/,
  availability: /\b(horarios?|disponibilidad|apertura|cierre|bloqueos?)\b/,
  catalog: /\b(catalogo|servicios?|precios?|tarifas?|productos?)\b/,
  team: /\b(empleados?|equipo|personal|profesionales)\b/,
  reviews: /\b(resenas?|calificaciones?|fidelidad|puntos)\b/,
  sales: /\b(ventas?|mostrador)\b/,
  finances: /\b(finanzas|ingresos|ganancias|facturacion)\b/,
  profile: /\bperfil\b/,
  legal: /\b(legal|terminos)\b/,
};

type Intent = keyof typeof intents;

const noData = "No pude verificar esa cifra para el local de tu sesión.";
const localDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Argentina/Buenos_Aires",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

@Injectable()
export class ChatbotService {
  private readonly logger = new Logger(ChatbotService.name);
  private genAI: GoogleGenerativeAI | undefined;

  constructor(private readonly prisma: PrismaService) {}

  async ask(message: string, user: AuthUser): Promise<{ reply: string }> {
    const isEmployee = user.role === "employee";
    const appointments = isEmployee ? "Mis Turnos" : "Turnos";
    const sections = isEmployee
      ? "Inicio, Mis Turnos, Disponibilidad, Venta de Mostrador, Reseñas Mutuas y Mi Perfil"
      : "Inicio, Turnos, Catálogo, Reseñas, Perfil del Local, Equipo, Disponibilidad, Finanzas y Legal";
    const normalized = message
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "");

    if (!isEmployee && user.role !== "owner" && user.role !== "superadmin") {
      return { reply: "El asistente del panel está disponible para dueños y empleados del local." };
    }

    if (
      /\b(no existe|no hay|no (veo|encuentro|tengo|aparece)|no me aparece)\b.*\b(empleados?|equipo)\b/.test(
        normalized,
      )
    ) {
      return {
        reply: isEmployee
          ? "Tenés razón, el menú de empleado no tiene una sección Empleados. Para consultar tus turnos entrá en Mis Turnos y para gestionar tus bloqueos usá Disponibilidad."
          : "La sección se llama Equipo. En Turnos podés consultar la agenda por profesional.",
      };
    }

    if (/\b(que onda|papu|hola|buenas|buen dia|buenos dias)\b/.test(normalized)) {
      const greeting = normalized.includes("papu")
        ? "¡Buenas, crack!"
        : normalized.includes("que onda")
          ? "¡Qué onda!"
          : "¡Hola!";
      if (
        normalized.trim().split(/\s+/).length <= 5 &&
        !Object.values(intents).some((pattern) => pattern.test(normalized))
      ) {
        return { reply: `${greeting} Puedo ayudarte con ${appointments}. ¿Qué querés consultar?` };
      }
    }

    const requestsNumber = /\b(cuant[oa]s?|cantidad|total)\b/.test(normalized);
    // Forecasts, historical figures and counts of performed services need their own verified data.
    if (
      requestsNumber &&
      /\b(ayer|manana|semana|mes|ano|cancelad\w*|pendient\w*|completad\w*|realizad\w*|cortes?|factur\w*|ventas?|ganancias?)\b/.test(
        normalized,
      )
    ) {
      return { reply: noData };
    }

    const localIntent = (Object.keys(intents) as Intent[]).find((intent) =>
      intents[intent].test(normalized),
    );
    const intent = localIntent ?? (await this.classifyWithGemini(message, user.role, sections));

    switch (intent) {
      case "unavailable": {
        const guidance = isEmployee
          ? "Podés consultar tus reservas en Mis Turnos y tus bloqueos en Disponibilidad."
          : "Podés consultar la agenda del local en Turnos y tus servicios en Catálogo.";
        return {
          reply: `El asistente no pudo interpretar la consulta en este momento. Volvé a intentar. ${guidance}`,
        };
      }
      case "appointmentsToday":
      case "serviceCount":
      case "teamCount":
        return { reply: await this.getMetric(intent, user) };
      case "appointments":
        return { reply: `En ${appointments} podés consultar la agenda y el estado de tus turnos.` };
      case "availability":
        return {
          reply: isEmployee
            ? "En Disponibilidad podés consultar y gestionar tus bloqueos de agenda."
            : "En Disponibilidad podés configurar horarios y bloqueos por profesional.",
        };
      case "catalog":
        return {
          reply: isEmployee
            ? "En Mis Turnos podés consultar el servicio de cada reserva. Para cambiar los servicios o precios, consultá con la persona a cargo del local."
            : "Entrá en Catálogo y elegí Servicios para consultar o editar sus precios y duraciones.",
        };
      case "team":
        return {
          reply: isEmployee
            ? "Podés consultar tu agenda en Mis Turnos y gestionar tus bloqueos en Disponibilidad."
            : "En Equipo podés cargar y editar profesionales del local.",
        };
      case "reviews":
        return {
          reply: isEmployee
            ? "En Reseñas Mutuas podés consultar las calificaciones y registrar una reseña del cliente."
            : "En Reseñas podés consultar las calificaciones de los clientes del local.",
        };
      case "sales":
        return {
          reply: isEmployee
            ? "Entrá en Venta de Mostrador para registrar una venta."
            : "En Finanzas podés consultar los ingresos del local.",
        };
      case "finances":
        return {
          reply: isEmployee
            ? "Si necesitás cifras de ingresos del local, consultá con la persona a cargo."
            : "En Finanzas podés consultar los ingresos del local.",
        };
      case "profile":
        return {
          reply: isEmployee
            ? "En Mi Perfil podés consultar tus datos."
            : "En Perfil del Local podés consultar y editar los datos del negocio.",
        };
      case "legal":
        return {
          reply: isEmployee
            ? "Si necesitás información legal del local, consultá con la persona a cargo."
            : "En Legal podés consultar los avisos del local.",
        };
      default:
        return {
          reply: requestsNumber
            ? noData
            : `No pude resolver esa consulta. En tu menú encontrás ${sections}. ¿Qué querés hacer?`,
        };
    }
  }

  private async getMetric(
    intent: "appointmentsToday" | "serviceCount" | "teamCount",
    user: AuthUser,
  ): Promise<string> {
    const businessId = user.tenantId;
    const isEmployee = user.role === "employee";
    if (!businessId || (isEmployee && intent === "teamCount")) return noData;

    try {
      let employeeId: string | undefined;
      if (isEmployee) {
        if (!user.employeeId && !user.email) return noData;
        const employee = await this.prisma.employee.findFirst({
          where: {
            businessId,
            ...(user.employeeId ? { id: user.employeeId } : { email: user.email }),
          },
          select: { id: true },
        });
        if (!employee) return noData;
        employeeId = employee.id;
      } else {
        const business = await this.prisma.business.findUnique({
          where: {
            id: businessId,
            ...(user.role === "owner"
              ? { OR: [{ ownerId: user.uid }, { owner: { firebaseUid: user.uid } }] }
              : {}),
          },
          select: { id: true },
        });
        if (!business) return noData;
      }

      if (intent === "serviceCount") {
        const count = await this.prisma.service.count({ where: { businessId, deletedAt: null } });
        return `Servicios configurados en tu local: ${count}.`;
      }
      if (intent === "teamCount") {
        const count = await this.prisma.employee.count({ where: { businessId } });
        return `Profesionales registrados en tu local: ${count}.`;
      }

      const count = await this.prisma.appointment.count({
        where: {
          businessId,
          ...(employeeId ? { employeeId } : {}),
          date: localDate.format(new Date()),
          status: "confirmed",
        },
      });
      return isEmployee
        ? `Tus turnos confirmados de hoy: ${count}. Podés consultarlos en Mis Turnos.`
        : `Turnos confirmados hoy en tu local: ${count}. Podés consultarlos en Turnos.`;
    } catch {
      this.logger.warn("Could not read chatbot metrics for the session");
      return noData;
    }
  }

  private async classifyWithGemini(
    message: string,
    role: string,
    sections: string,
  ): Promise<Intent | "unavailable" | undefined> {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return "unavailable";

    try {
      this.genAI ??= new GoogleGenerativeAI(apiKey);
      const model = this.genAI.getGenerativeModel({
        model: "gemini-3.5-flash-lite",
        systemInstruction: [
          "Clasificá la consulta para el asistente del panel Turnero.",
          `Rol de la sesión: ${role}. Secciones del menú: ${sections}.`,
          `Devolvé solamente uno de estos códigos: ${Object.keys(intents).join(", ")}, unknown.`,
          "appointmentsToday sirve únicamente para la cantidad de turnos confirmados de hoy. serviceCount y teamCount son cantidades totales de servicios y personal registrados en el local.",
          "Usá unknown si se pide un dato diferente, faltan detalles o la consulta no corresponde a estos temas. Nunca devuelvas cifras, datos de negocio ni texto adicional.",
        ].join("\n"),
      });
      const result = await model.generateContent(message, { signal: AbortSignal.timeout(5000) });
      const intent = result.response.text().trim();
      if (Object.prototype.hasOwnProperty.call(intents, intent)) return intent as Intent;
    } catch (error) {
      const status = error instanceof GoogleGenerativeAIFetchError ? error.status : undefined;
      this.logger.warn(
        status
          ? `Gemini chatbot request failed with HTTP ${status}`
          : "Gemini chatbot request failed",
      );
      return "unavailable";
    }
    return undefined;
  }
}
