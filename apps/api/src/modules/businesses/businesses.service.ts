import { salonHours } from "../../utils/salon-hours";
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { FirebaseService } from "../auth/firebase.service";
import type { AuthUser } from "../auth/auth.types";
import { Prisma, SubscriptionPlan } from "@prisma/client";
import { CreateBusinessDto } from "./dto/create-business.dto";
import { UpdateBusinessDto } from "./dto/update-business.dto";
import { UpdateMyBusinessProfileDto } from "./dto/update-my-business-profile.dto";
import {
  businessMediaSelection,
  businessMediaUrls,
  ownedBusiness,
} from "../profile-media/business-media";

const PUBLIC_SERVICES_QUERY = {
  where: { deletedAt: null },
  include: {
    employeeServices: {
      where: { isActive: true },
      select: {
        employeeId: true,
        customDuration: true,
        customPrice: true,
        isActive: true,
      },
    },
  },
} as const;

type StoredBranding = {
  bookingTheme: Prisma.JsonValue;
  imageUrls: string[];
  media: Parameters<typeof businessMediaUrls>[0];
};

function themeFields(theme: Prisma.JsonValue | undefined) {
  return theme && typeof theme === "object" && !Array.isArray(theme) ? theme : {};
}

function publicBranding(business?: StoredBranding | null, legacy?: Record<string, any>) {
  const uploaded = businessMediaUrls(business?.media);
  const theme = { ...themeFields(legacy?.bookingTheme), ...themeFields(business?.bookingTheme) };
  const logoUrl = uploaded.logoUrl ?? theme.logoUrl ?? legacy?.logoUrl ?? legacy?.avatarUrl;
  const bannerUrl = uploaded.bannerUrl ?? theme.bannerUrl ?? legacy?.bannerUrl ?? legacy?.coverUrl;
  const imageUrls = uploaded.galleryUrls.length
    ? uploaded.galleryUrls
    : business?.imageUrls?.length
      ? business.imageUrls
      : (legacy?.imageUrls ?? legacy?.images);

  return {
    ...(logoUrl && { logoUrl, avatarUrl: logoUrl }),
    ...(bannerUrl && { bannerUrl }),
    ...(imageUrls && { imageUrls, images: imageUrls }),
    bookingTheme: { ...theme, ...(logoUrl && { logoUrl }), ...(bannerUrl && { bannerUrl }) },
  };
}

@Injectable()
export class BusinessesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly firebase: FirebaseService,
  ) {}

  async create(firebaseUid: string, email: string, createBusinessDto: CreateBusinessDto) {
    let user = await this.prisma.user.findUnique({ where: { firebaseUid } });
    if (!user) {
      user = await this.prisma.user.findUnique({ where: { email } });
      if (user) {
        user = await this.prisma.user.update({
          where: { email },
          data: { firebaseUid, role: "owner" },
        });
      } else {
        user = await this.prisma.user.create({ data: { firebaseUid, email, role: "owner" } });
      }
    }
    const business = await this.prisma.business.create({
      data: { ...createBusinessDto, ownerId: user.id },
    });

    if (this.firebase.isEnabled()) {
      try {
        await this.firebase.setRole(firebaseUid, "owner", business.id);
        const db = this.firebase.getFirestore();
        await db.collection("tenants").doc(business.id).set(
          {
            id: business.id,
            name: business.name,
            description: business.description,
            ownerId: business.ownerId,
            createdAt: business.createdAt.toISOString(),
            updatedAt: business.updatedAt.toISOString(),
          },
          { merge: true },
        );
      } catch (e) {
        console.error("Failed to set firebase role or sync tenant", e);
      }
    } else {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { role: "owner" },
      });
    }

    return business;
  }

  async getProfile(businessId: string) {
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
    });
    if (!business) throw new NotFoundException("Business not found");
    return business;
  }

  async updateProfile(businessId: string, ownerId: string, updateBusinessDto: UpdateBusinessDto) {
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
    });
    if (!business) throw new NotFoundException("Business not found");
    if (business.ownerId !== ownerId) throw new ForbiddenException("You do not own this business");

    const updated = await this.prisma.business.update({
      where: { id: businessId },
      data: updateBusinessDto,
    });

    if (this.firebase.isEnabled()) {
      try {
        const db = this.firebase.getFirestore();
        await db
          .collection("tenants")
          .doc(businessId)
          .set(
            {
              ...updateBusinessDto,
              updatedAt: updated.updatedAt.toISOString(),
            },
            { merge: true },
          );
      } catch (e) {
        console.error("Failed to sync tenant update to Firestore", e);
      }
    }

    return updated;
  }

  /**
   * Public query: fetches tenant profile and services subcollection from Firestore.
   * Supports identifier as tenant document ID, slug, or name.
   * Falls back to database (Prisma) if Firestore is not configured or document is not found.
   */
  async getPublicProfile(identifier: string) {
    if (!identifier || typeof identifier !== "string" || !identifier.trim()) {
      throw new BadRequestException("A valid tenant ID or slug is required");
    }

    const trimmedIdentifier = identifier.trim();

    // 1. Fetch from Firestore if Firebase is enabled
    if (this.firebase.isEnabled()) {
      try {
        const db = this.firebase.getFirestore();
        let tenantDoc: any = null;

        // Try direct lookup by document ID in 'tenants' collection
        const directDoc = await db.collection("tenants").doc(trimmedIdentifier).get();
        if (directDoc && directDoc.exists) {
          tenantDoc = directDoc;
        } else {
          // Try lookup by slug
          const slugSnap = await db
            .collection("tenants")
            .where("slug", "==", trimmedIdentifier)
            .limit(1)
            .get();

          if (slugSnap && !slugSnap.empty) {
            tenantDoc = slugSnap.docs[0];
          } else {
            // Try lookup by name
            const nameSnap = await db
              .collection("tenants")
              .where("name", "==", trimmedIdentifier)
              .limit(1)
              .get();

            if (nameSnap && !nameSnap.empty) {
              tenantDoc = nameSnap.docs[0];
            }
          }
        }

        if (tenantDoc && tenantDoc.exists) {
          const tenantId = tenantDoc.id;
          const tenantData = tenantDoc.data() || {};

          // The managed catalog comes from PostgreSQL, even when it is empty.
          const storedBusiness = await this.prisma.business.findUnique({
            where: { id: tenantId },
            select: {
              services: PUBLIC_SERVICES_QUERY,
              media: businessMediaSelection,
              bookingTheme: true,
              imageUrls: true,
              phone: true,
              address: true,
              openingTime: true,
              closingTime: true,
            },
          });
          const services: Array<Record<string, any>> = [];
          if (storedBusiness) {
            services.push(
              ...storedBusiness.services.map((service) => ({
                id: service.id,
                name: service.name,
                description: service.description || "",
                duration: service.duration,
                price: service.price,
                category: "General",
                employeeServices: service.employeeServices ?? [],
              })),
            );
          } else {
            // Tenants that still exist only in Firestore keep their legacy catalog.
            const subcollection = await db
              .collection("tenants")
              .doc(tenantId)
              .collection("services")
              .get();
            const catalog = subcollection.docs?.length
              ? subcollection
              : await db.collection("services").where("businessId", "==", tenantId).get();

            for (const doc of catalog.docs ?? []) {
              services.push({ id: doc.id, ...doc.data() });
            }
          }

          const resolvedSlug =
            tenantData.slug ||
            (tenantData.name
              ? tenantData.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")
              : tenantId);

          const branding = publicBranding(storedBusiness, tenantData);
          const location = {
            address: storedBusiness?.address ?? tenantData.address ?? "",
            phone: storedBusiness?.phone ?? tenantData.phone ?? "",
            openHours:
              storedBusiness?.openingTime && storedBusiness?.closingTime
                ? `${storedBusiness.openingTime} - ${storedBusiness.closingTime}`
                : tenantData.openHours || "09:00 - 20:00",
          };
          const profile = {
            ...tenantData,
            ...branding,
            ...location,
            id: tenantId,
            name: tenantData.name || trimmedIdentifier,
            slug: resolvedSlug,
            description: tenantData.description || tenantData.tagline || "",
            tagline: tenantData.tagline || tenantData.description || "",
            rating: typeof tenantData.rating === "number" ? tenantData.rating : 5.0,
            reviewCount: typeof tenantData.reviewCount === "number" ? tenantData.reviewCount : 0,
            isOpen: typeof tenantData.isOpen === "boolean" ? tenantData.isOpen : true,
            services,
            business: {
              ...tenantData,
              id: tenantId,
              name: tenantData.name || trimmedIdentifier,
              slug: resolvedSlug,
              description: tenantData.description || tenantData.tagline || "",
              tagline: tenantData.tagline || tenantData.description || "",
              ...branding,
              ...location,
              rating: typeof tenantData.rating === "number" ? tenantData.rating : 5.0,
              reviewCount: typeof tenantData.reviewCount === "number" ? tenantData.reviewCount : 0,
              isOpen: typeof tenantData.isOpen === "boolean" ? tenantData.isOpen : true,
            },
            tenant: {
              ...tenantData,
              ...branding,
              ...location,
              id: tenantId,
              name: tenantData.name || trimmedIdentifier,
              slug: resolvedSlug,
            },
          };

          return profile;
        }
      } catch (err) {
        console.warn("Firestore fetch public profile failed, falling back to database:", err);
      }
    }

    // 2. Database (Prisma) fallback if not found in Firestore or Firestore disabled
    const normalizedName = trimmedIdentifier.replace(/[-_]+/g, " ");

    let business = await this.prisma.business.findFirst({
      where: {
        OR: [
          { id: trimmedIdentifier },
          { name: { equals: trimmedIdentifier, mode: "insensitive" } },
          { name: { equals: normalizedName, mode: "insensitive" } },
          { name: { contains: normalizedName, mode: "insensitive" } },
        ],
      },
      include: {
        services: PUBLIC_SERVICES_QUERY,
        employees: true,
        media: businessMediaSelection,
      },
    });

    if (!business) {
      const allBusinesses = await this.prisma.business.findMany({
        include: {
          services: PUBLIC_SERVICES_QUERY,
          employees: true,
          media: businessMediaSelection,
        },
      });
      const targetSlug = trimmedIdentifier.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      business =
        allBusinesses.find((b) => {
          const bSlug = b.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
          return bSlug === targetSlug || b.id.toLowerCase() === trimmedIdentifier.toLowerCase();
        }) || null;
    }

    if (!business) {
      throw new NotFoundException(`Tenant or Business '${trimmedIdentifier}' not found`);
    }

    const { services = [], employees = [], media, ...businessData } = business;
    const resolvedSlug = business.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");

    const defaultImages = [
      "https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=1200&q=80",
      "https://images.unsplash.com/photo-1585747860715-2ba37e788b70?auto=format&fit=crop&w=1200&q=80",
      "https://images.unsplash.com/photo-1621605815971-fbc98d665033?auto=format&fit=crop&w=1200&q=80",
    ];

    const branding = publicBranding({ ...businessData, media });
    const finalImages = branding.imageUrls ?? defaultImages;
    const location = {
      address: business.address ?? "Atención al cliente",
      phone: business.phone ?? "+54 9 11 0000-0000",
      openHours:
        business.openingTime && business.closingTime
          ? `${business.openingTime} - ${business.closingTime}`
          : "09:00 - 20:00",
    };

    return {
      ...businessData,
      ...branding,
      ...location,
      id: business.id,
      name: business.name,
      slug: resolvedSlug,
      description: business.description || "",
      tagline: business.description || "Servicios profesionales y atención personalizada.",
      rating: 4.9,
      reviewCount: 28,
      isOpen: true,
      imageUrls: finalImages,
      images: finalImages,
      services: services.map((s) => ({
        id: s.id,
        name: s.name,
        description: s.description || "",
        duration: s.duration,
        price: s.price,
        category: (s as any).category || "General",
        employeeServices: s.employeeServices ?? [],
      })),
      employees: employees.map((e) => ({
        id: e.id,
        name: e.name,
        email: e.email,
        phone: e.phone,
      })),
      business: {
        ...businessData,
        id: business.id,
        name: business.name,
        slug: resolvedSlug,
        description: business.description || "",
        tagline: business.description || "Servicios profesionales y atención personalizada.",
        ...branding,
        ...location,
        rating: 4.9,
        reviewCount: 28,
        isOpen: true,
        imageUrls: finalImages,
      },
      tenant: {
        ...businessData,
        ...branding,
        ...location,
        id: business.id,
        name: business.name,
        slug: resolvedSlug,
      },
    };
  }

  async getAnalytics(user: AuthUser, businessId: string) {
    if (user.role !== "owner" && user.role !== "superadmin") {
      throw new ForbiddenException("You do not have access to business analytics");
    }
    const business = await this.prisma.business.findFirst({
      where: {
        id: businessId,
        ...(user.role === "owner" && {
          OR: [{ ownerId: user.uid }, { owner: { firebaseUid: user.uid } }],
        }),
      },
      select: { id: true },
    });
    if (!business) throw new NotFoundException("Business not found");

    const currentMonth = new Date().toISOString().slice(0, 7);
    const appointmentsThisMonth = {
      businessId,
      employee: { businessId },
      service: { businessId },
      date: { startsWith: currentMonth },
    };

    const revenueResult = await this.prisma.appointment.aggregate({
      where: {
        ...appointmentsThisMonth,
        status: { in: ["COMPLETED", "completed", "completado"] },
      },
      _sum: { paidAmount: true },
    });
    const totalRevenue = revenueResult._sum.paidAmount || 0;

    const statusCounts = await this.prisma.appointment.groupBy({
      by: ["status"],
      where: appointmentsThisMonth,
      _count: { id: true },
    });

    let totalAppointments = 0;
    let noShowAppointments = 0;
    statusCounts.forEach((group) => {
      totalAppointments += group._count.id;
      if (group.status === "NO_SHOW") noShowAppointments = group._count.id;
    });

    const absenteeismRate =
      totalAppointments > 0 ? (noShowAppointments / totalAppointments) * 100 : 0;

    return { totalRevenue, absenteeismRate, totalAppointments, noShowAppointments };
  }

  async getPublicServices(identifier: string) {
    const profile = await this.getPublicProfile(identifier);
    return profile.services;
  }

  async getDirectory() {
    if (this.firebase.isEnabled()) {
      try {
        const db = this.firebase.getFirestore();
        const tenantsSnap = await db.collection("tenants").get();
        const results = [];
        for (const doc of tenantsSnap.docs) {
          const tenantData = doc.data();
          const tenantId = doc.id;

          let services: any[] = [];
          try {
            const servicesSnap = await db
              .collection("tenants")
              .doc(tenantId)
              .collection("services")
              .get();
            servicesSnap.forEach((sDoc) => {
              services.push({ id: sDoc.id, ...sDoc.data() });
            });
          } catch {
            // ignore
          }

          const resolvedSlug =
            tenantData.slug ||
            (tenantData.name
              ? tenantData.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")
              : tenantId);

          results.push({
            ...tenantData,
            id: tenantId,
            name: tenantData.name || "Unknown",
            slug: resolvedSlug,
            description: tenantData.description || tenantData.tagline || "",
            tagline: tenantData.tagline || tenantData.description || "",
            rating: typeof tenantData.rating === "number" ? tenantData.rating : 5.0,
            reviewCount: typeof tenantData.reviewCount === "number" ? tenantData.reviewCount : 0,
            isOpen: typeof tenantData.isOpen === "boolean" ? tenantData.isOpen : true,
            services,
          });
        }
        if (results.length > 0) return results;
      } catch (err) {
        console.warn("Firestore fetch directory failed, falling back to database:", err);
      }
    }

    const businesses = await this.prisma.business.findMany({
      include: {
        services: { where: { deletedAt: null } },
      },
    });

    return businesses.map((business) => {
      const resolvedSlug = business.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const { services = [], ...businessData } = business;
      return {
        ...businessData,
        id: business.id,
        name: business.name,
        slug: resolvedSlug,
        description: business.description || "",
        tagline: business.description || "",
        address: "",
        phone: "",
        openHours: "09:00 - 20:00",
        rating: 5.0,
        reviewCount: 0,
        isOpen: true,
        services: services.map((s) => ({
          id: s.id,
          name: s.name,
          description: s.description || "",
          duration: s.duration,
          price: s.price,
          category: (s as any).category || "General",
        })),
      };
    });
  }

  async updatePlan(identifier: string, plan: SubscriptionPlan | string) {
    const validPlans = ["BASIC", "PRO", "PREMIUM"];
    const upperPlan = (plan || "").toUpperCase() as SubscriptionPlan;
    if (!validPlans.includes(upperPlan)) {
      throw new BadRequestException(`Invalid plan: ${plan}. Allowed: ${validPlans.join(", ")}`);
    }

    const business = await this.prisma.business.findFirst({
      where: {
        OR: [{ id: identifier }, { ownerId: identifier }],
      },
    });

    if (!business) {
      const firstBiz = await this.prisma.business.findFirst();
      if (!firstBiz) throw new NotFoundException("Business not found");
      return this.prisma.business.update({
        where: { id: firstBiz.id },
        data: { plan: upperPlan },
      });
    }

    return this.prisma.business.update({
      where: { id: business.id },
      data: { plan: upperPlan },
    });
  }

  async getLegalSettings(): Promise<{
    termsAndConditions: string;
    serviceContracts: string;
    cancellationPolicy: string;
  }> {
    const notices = await this.prisma.legalNotice.findMany();
    const terms = notices.find(
      (n) => n.title.toLowerCase().includes("término") || n.title.toLowerCase().includes("termino"),
    );
    const contracts = notices.find((n) => n.title.toLowerCase().includes("contrato"));
    const cancellation = notices.find(
      (n) =>
        n.title.toLowerCase().includes("cancelaci") || n.title.toLowerCase().includes("politica"),
    );

    return {
      termsAndConditions:
        terms?.content || "Términos y condiciones estándar del servicio de reservas y turnos.",
      serviceContracts:
        contracts?.content ||
        "Contrato estándar de prestación de servicios entre el establecimiento y el profesional.",
      cancellationPolicy:
        cancellation?.content ||
        "Las cancelaciones deben realizarse con al menos 2 horas de anticipación para reembolsos.",
    };
  }

  async updateLegalSettings(dto: {
    termsAndConditions?: string;
    serviceContracts?: string;
    cancellationPolicy?: string;
  }) {
    if (dto.termsAndConditions !== undefined) {
      const existing = await this.prisma.legalNotice.findFirst({
        where: { title: { contains: "Término", mode: "insensitive" } },
      });
      if (existing) {
        await this.prisma.legalNotice.update({
          where: { id: existing.id },
          data: { content: dto.termsAndConditions },
        });
      } else {
        await this.prisma.legalNotice.create({
          data: {
            title: "Términos y Condiciones",
            content: dto.termsAndConditions,
          },
        });
      }
    }

    if (dto.serviceContracts !== undefined) {
      const existing = await this.prisma.legalNotice.findFirst({
        where: { title: { contains: "Contrato", mode: "insensitive" } },
      });
      if (existing) {
        await this.prisma.legalNotice.update({
          where: { id: existing.id },
          data: { content: dto.serviceContracts },
        });
      } else {
        await this.prisma.legalNotice.create({
          data: {
            title: "Contratos de Servicios",
            content: dto.serviceContracts,
          },
        });
      }
    }

    if (dto.cancellationPolicy !== undefined) {
      const existing = await this.prisma.legalNotice.findFirst({
        where: { title: { contains: "Cancelaci", mode: "insensitive" } },
      });
      if (existing) {
        await this.prisma.legalNotice.update({
          where: { id: existing.id },
          data: { content: dto.cancellationPolicy },
        });
      } else {
        await this.prisma.legalNotice.create({
          data: {
            title: "Política de Cancelación",
            content: dto.cancellationPolicy,
          },
        });
      }
    }

    return this.getLegalSettings();
  }

  async getMyProfile(user: AuthUser) {
    return ownedBusiness(this.prisma, user);
  }

  async updateMyProfile(user: AuthUser, { bookingTheme, ...data }: UpdateMyBusinessProfileDto) {
    const business = await ownedBusiness(this.prisma, user);
    if (data.openingTime !== undefined || data.closingTime !== undefined) {
      const opening = data.openingTime === undefined ? business.openingTime : data.openingTime;
      const closing = data.closingTime === undefined ? business.closingTime : data.closingTime;
      if ((opening != null || closing != null) && !salonHours(opening, closing)) {
        throw new BadRequestException("Indicá una apertura y un cierre posterior para el salón.");
      }
    }
    const theme = themeFields(business.bookingTheme);
    const canCustomize = user.role === "superadmin" || business.plan !== SubscriptionPlan.BASIC;

    if (
      !canCustomize &&
      (bookingTheme?.primaryColor || bookingTheme?.backgroundColor !== undefined)
    ) {
      throw new ForbiddenException(
        "El fondo y el color de acento requieren un plan Pro o Premium.",
      );
    }

    if (bookingTheme?.logoUrl) theme.logoUrl = bookingTheme.logoUrl;
    if (bookingTheme?.bannerUrl) theme.bannerUrl = bookingTheme.bannerUrl;
    if (canCustomize && bookingTheme) {
      if (bookingTheme.slogan != null) theme.slogan = bookingTheme.slogan;
      if (bookingTheme.primaryColor) theme.primaryColor = bookingTheme.primaryColor;
      if (bookingTheme.backgroundColor !== undefined) {
        theme.backgroundColor = bookingTheme.backgroundColor;
      }
      if (bookingTheme.themeMode) theme.themeMode = bookingTheme.themeMode;
    }

    return this.prisma.business.update({
      where: { id: business.id },
      data: {
        ...data,
        name: data.name?.trim() || undefined,
        ...(bookingTheme && { bookingTheme: theme as Prisma.InputJsonObject }),
      },
      include: { media: businessMediaSelection },
    });
  }
}
