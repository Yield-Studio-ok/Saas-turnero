import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { CreateReviewDto } from "./dto/create-review.dto";
import { CreateCustomerRatingDto } from "./dto/create-customer-rating.dto";

import type { AuthUser } from "../auth/auth.types";
import { appointmentHasEnded, salonLocalMinute } from "../../utils/salon-clock";
import { COMPLETED_STATUSES } from "../appointments/appointments.service";
import { awardPoints } from "../rewards/rewards.service";

@Injectable()
export class ReviewsService {
  constructor(private prisma: PrismaService) {}

  private customerId(user?: AuthUser) {
    if (!user?.uid || user.role !== "user")
      throw new ForbiddenException("Ingresá con tu cuenta de cliente.");
    return user.uid;
  }

  async getEligible(user: AuthUser | undefined, businessId: string, appointmentId?: string) {
    const customerAccountId = this.customerId(user);
    if (!businessId) throw new BadRequestException("Seleccioná un local.");
    const [date, endTime] = salonLocalMinute(new Date()).split(" ");
    return this.prisma.appointment.findMany({
      where: {
        id: appointmentId,
        businessId,
        customerAccountId,
        status: { in: COMPLETED_STATUSES, mode: "insensitive" },
        OR: [{ date: { lt: date } }, { date, endTime: { lte: endTime } }],
        review: { is: null },
      },
      select: { id: true, date: true, startTime: true, service: { select: { name: true } } },
      orderBy: [{ date: "desc" }, { startTime: "desc" }],
      take: 50,
    });
  }

  async create(dto: CreateReviewDto, user?: AuthUser) {
    const customerAccountId = this.customerId(user);
    const { rating, comment, businessId, appointmentId } = dto;
    if (!appointmentId) throw new BadRequestException("Seleccioná una visita completada.");
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM appointments WHERE id = ${appointmentId} FOR UPDATE`;
      const appointment = await tx.appointment.findFirst({
        where: { id: appointmentId, businessId, customerAccountId },
        select: { status: true, date: true, endTime: true, review: { select: { id: true } } },
      });
      if (!appointment)
        throw new ForbiddenException("El turno no pertenece a tu cuenta en este local.");
      if (
        !COMPLETED_STATUSES.includes(appointment.status.toLowerCase()) ||
        !appointmentHasEnded(appointment)
      )
        throw new BadRequestException("Solo podés reseñar turnos completados.");
      if (appointment.review) throw new ConflictException("Este turno ya tiene una reseña.");
      const author = await tx.user.findFirst({
        where: { OR: [{ id: customerAccountId }, { firebaseUid: customerAccountId }] },
        select: { id: true },
      });
      const review = await tx.review.create({
        data: { businessId, appointmentId, rating, comment, userId: author?.id },
      });
      const awardedPoints = await awardPoints(
        tx,
        businessId,
        customerAccountId,
        appointmentId,
        "reviewPoints",
      );
      return { ...review, awardedPoints };
    });
  }

  async findAllByBusiness(businessId: string) {
    return this.prisma.review.findMany({
      where: { businessId },
      include: {
        user: {
          select: { name: true, email: true },
        },
        appointment: {
          select: { service: { select: { name: true } } },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async createCustomerRating(dto: CreateCustomerRatingDto) {
    return this.prisma.customerRating.create({
      data: {
        businessId: dto.businessId,
        employeeId: dto.employeeId,
        customerName: dto.customerName,
        customerEmail: dto.customerEmail,
        customerPhone: dto.customerPhone,
        rating: dto.rating,
        comment: dto.comment,
        punctuality: dto.punctuality || "a_tiempo",
        appointmentId: dto.appointmentId,
      },
    });
  }

  async getCustomerReputation(customerEmail?: string, customerPhone?: string, businessId?: string) {
    const conditions: any[] = [];
    if (customerEmail) conditions.push({ customerEmail });
    if (customerPhone) conditions.push({ customerPhone });

    if (conditions.length === 0) {
      return {
        averageRating: 5.0,
        totalRatings: 0,
        punctualityStats: { a_tiempo: 0, tarde: 0, no_asistio: 0 },
        ratings: [],
      };
    }

    const where: any = { OR: conditions };
    if (businessId) where.businessId = businessId;

    const ratings = await this.prisma.customerRating.findMany({
      where,
      orderBy: { createdAt: "desc" },
    });

    if (ratings.length === 0) {
      return {
        averageRating: 5.0,
        totalRatings: 0,
        punctualityStats: { a_tiempo: 0, tarde: 0, no_asistio: 0 },
        ratings: [],
      };
    }

    const sum = ratings.reduce((acc, r) => acc + r.rating, 0);
    const averageRating = Number((sum / ratings.length).toFixed(1));

    const punctualityStats = {
      a_tiempo: ratings.filter((r) => r.punctuality === "a_tiempo").length,
      tarde: ratings.filter((r) => r.punctuality === "tarde").length,
      no_asistio: ratings.filter((r) => r.punctuality === "no_asistio").length,
    };

    return {
      averageRating,
      totalRatings: ratings.length,
      punctualityStats,
      ratings,
    };
  }
}
