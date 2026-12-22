import { Injectable, Logger, OnModuleInit, ServiceUnavailableException } from "@nestjs/common";
import * as admin from "firebase-admin";
import { existsSync, readFileSync } from "fs";
import type { AuthUser } from "./auth.types";

@Injectable()
export class FirebaseService implements OnModuleInit {
  private readonly logger = new Logger(FirebaseService.name);
  private firebaseApp: admin.app.App | null = null;

  onModuleInit() {
    if (admin.apps.length > 0) {
      this.firebaseApp = admin.app();
      return;
    }

    const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    if (credPath) {
      if (!existsSync(credPath)) {
        this.failOrWarn(`Firebase credentials file not found at ${credPath}`);
        return;
      }

      try {
        const serviceAccount = JSON.parse(readFileSync(credPath, "utf8"));
        this.firebaseApp = admin.initializeApp({
          credential: admin.credential.cert(serviceAccount),
        });
        this.logger.log("Firebase Admin initialized");
        return;
      } catch (error) {
        this.failOrWarn(
          `Failed to initialize Firebase Admin: ${error instanceof Error ? error.message : error}`,
        );
        return;
      }
    }

    this.failOrWarn("GOOGLE_APPLICATION_CREDENTIALS is not set");
  }
  isEnabled() {
    return this.firebaseApp !== null;
  }

  getFirestore() {
    if (!this.firebaseApp) {
      throw new Error("Firebase is not configured");
    }
    return this.firebaseApp.firestore();
  }

  async verifyIdToken(token: string): Promise<AuthUser & { emailVerified: boolean }> {
    if (!this.firebaseApp) {
      throw new Error("Firebase is not configured");
    }

    const decoded = await this.firebaseApp.auth().verifyIdToken(token);
    const customRole = (decoded as { role?: unknown }).role;

    return {
      uid: decoded.uid,
      email: decoded.email ?? "",
      emailVerified: decoded.email_verified === true,
      name: typeof decoded.name === "string" ? decoded.name : undefined,
      role: typeof customRole === "string" ? customRole : "user",
      tenantId: (decoded as { tenantId?: string }).tenantId,
    };
  }

  async prepareEmployeeInvitation(email: string): Promise<void> {
    if (!this.firebaseApp) {
      throw new ServiceUnavailableException("Las invitaciones requieren Firebase Auth.");
    }

    const auth = this.firebaseApp.auth();
    try {
      await auth.getUserByEmail(email);
    } catch (error) {
      if ((error as { code?: string }).code !== "auth/user-not-found") throw error;
      try {
        await auth.createUser({ email });
      } catch (createError) {
        if ((createError as { code?: string }).code !== "auth/email-already-exists") {
          throw createError;
        }
      }
    }
  }

  async setRole(uid: string, role: string, tenantId?: string): Promise<void> {
    if (!this.firebaseApp) {
      throw new Error("Firebase is not configured");
    }

    const claims: Record<string, any> = { role };
    if (tenantId) {
      claims.tenantId = tenantId;
    }

    await this.firebaseApp.auth().setCustomUserClaims(uid, claims);
  }

  private failOrWarn(message: string) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(`${message}. Production cannot fall back to demo auth.`);
    }

    this.logger.warn(`${message} — demo JWT auth enabled`);
  }
}
