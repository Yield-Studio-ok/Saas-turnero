import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthUser } from "../auth/auth.types";
import type { RewardProgramDto } from "./rewards.dto";

const programFields = { loyaltyActive: true, visitPoints: true, reviewPoints: true } as const;
const rewardFields = { id: true, name: true, cost: true, active: true } as const;

export async function creditPoints(
  tx: Prisma.TransactionClient,
  businessId: string,
  accountId: string,
  appointmentId: string,
  kind: string,
  points: number,
) {
  if (!points) return;
  await tx.rewardMovement.create({ data: { businessId, accountId, appointmentId, kind, points } });
  await tx.rewardBalance.upsert({
    where: { businessId_accountId: { businessId, accountId } },
    create: { businessId, accountId, points },
    update: { points: { increment: points } },
  });
}

export async function awardPoints(
  tx: Prisma.TransactionClient,
  businessId: string,
  accountId: string,
  appointmentId: string,
  kind: "visitPoints" | "reviewPoints",
) {
  const program = await tx.business.findUniqueOrThrow({
    where: { id: businessId },
    select: programFields,
  });
  const points = program.loyaltyActive ? program[kind] : 0;
  await creditPoints(tx, businessId, accountId, appointmentId, kind, points);
  return points;
}

export async function redeemReward(
  tx: Prisma.TransactionClient,
  businessId: string,
  accountId: string,
  rewardId: string,
  quotedCost?: number,
) {
  // Serialize the offer snapshot with owner edits while letting different customers book in parallel.
  await tx.$queryRaw`SELECT id FROM businesses WHERE id = ${businessId} FOR SHARE`;
  const reward = await tx.reward.findFirst({
    where: { id: rewardId, businessId, active: true, business: { loyaltyActive: true } },
    select: rewardFields,
  });
  if (!reward || (quotedCost !== undefined && quotedCost !== reward.cost)) {
    throw new UnprocessableEntityException("La recompensa cambió o ya no está disponible.");
  }
  const debit = await tx.rewardBalance.updateMany({
    where: { businessId, accountId, points: { gte: reward.cost } },
    data: { points: { decrement: reward.cost } },
  });
  if (!debit.count) throw new UnprocessableEntityException("El saldo de puntos es insuficiente.");
  return {
    redeemedRewardId: reward.id,
    redeemedRewardName: reward.name,
    redeemedPoints: reward.cost,
  };
}

@Injectable()
export class RewardsService {
  constructor(private readonly prisma: PrismaService) {}

  private async requireOwner(businessId: string, user?: AuthUser) {
    if (!user || (user.role !== "owner" && user.role !== "superadmin"))
      throw new ForbiddenException();
    const business = await this.prisma.business.findFirst({
      where: {
        id: businessId,
        ...(user.role === "owner" && {
          OR: [{ ownerId: user.uid }, { owner: { firebaseUid: user.uid } }],
        }),
      },
      select: { id: true },
    });
    if (!business) throw new ForbiddenException();
  }

  private async program(db: Prisma.TransactionClient, businessId: string, all: boolean) {
    const program = await db.business.findUnique({
      where: { id: businessId },
      select: {
        ...programFields,
        rewards: {
          where: all ? {} : { active: true },
          select: rewardFields,
          orderBy: [{ cost: "asc" }, { id: "asc" }],
        },
      },
    });
    if (!program) throw new NotFoundException("Local no encontrado");
    if (!all && !program.loyaltyActive) return { ...program, rewards: [] };
    return program;
  }

  publicProgram(id: string) {
    return this.program(this.prisma, id, false);
  }

  async myBalance(businessId: string, user?: AuthUser) {
    if (!user?.uid || user.role !== "user") throw new ForbiddenException();
    const balance = await this.prisma.rewardBalance.findUnique({
      where: { businessId_accountId: { businessId, accountId: user.uid } },
      select: { points: true },
    });
    return balance ?? { points: 0 };
  }

  async ownerProgram(id: string, user?: AuthUser) {
    await this.requireOwner(id, user);
    return this.program(this.prisma, id, true);
  }

  async save(businessId: string, user: AuthUser | undefined, dto: RewardProgramDto) {
    await this.requireOwner(businessId, user);
    const { rewards, ...settings } = dto;
    return this.prisma.$transaction(async (tx) => {
      await tx.business.update({ where: { id: businessId }, data: settings });
      const retained = rewards.flatMap((r) => (r.id ? [r.id] : []));
      if (new Set(retained).size !== retained.length)
        throw new BadRequestException("Hay recompensas duplicadas.");
      await tx.reward.deleteMany({ where: { businessId, id: { notIn: retained } } });
      for (const reward of rewards) {
        const data = { name: reward.name.trim(), cost: reward.cost, active: reward.active };
        if (reward.id) {
          const saved = await tx.reward.updateMany({ where: { id: reward.id, businessId }, data });
          if (!saved.count) throw new BadRequestException("La recompensa no pertenece al local.");
        } else {
          await tx.reward.create({ data: { ...data, businessId } });
        }
      }
      return this.program(tx, businessId, true);
    });
  }
}
