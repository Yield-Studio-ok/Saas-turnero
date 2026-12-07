"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { FirebaseError } from "firebase/app";
import {
  GoogleAuthProvider,
  linkWithCredential,
  onIdTokenChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type OAuthCredential,
} from "firebase/auth";
import { ApiError, apiFetch } from "./api";
import { auth } from "./firebase";
import { identifyUser, resetUser, captureEvent } from "./posthog";

export type ExtendedUser = {
  uid: string;
  email: string;
  role: string;
  plan?: string;
  tenantId?: string;
  employeeId?: string;
  name?: string;
  displayName?: string;
  businessName?: string;
  avatarUrl?: string | null;
};

interface AuthContextType {
  user: ExtendedUser | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password?: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  resendEmailVerification: () => Promise<void>;
  logout: () => void;
  updateAccountProfile: (uid: string, profile: Pick<ExtendedUser, "name" | "avatarUrl">) => void;
  switchMockUser?: (key: any) => void;
}

const firebaseEnabled = Boolean(process.env.NEXT_PUBLIC_FIREBASE_API_KEY);

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<ExtendedUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const googleToLink = useRef<{ email: string; credential: OAuthCredential } | null>(null);

  useEffect(() => {
    const handleUnauthorized = () => {
      setToken(null);
      setUser(null);
      resetUser();
    };

    window.addEventListener("auth:unauthorized", handleUnauthorized);
    return () => window.removeEventListener("auth:unauthorized", handleUnauthorized);
  }, []);

  useEffect(() => {
    if (firebaseEnabled) {
      let active = true;
      const unsubscribe = onIdTokenChanged(auth, async (firebaseUser) => {
        if (!firebaseUser) {
          setToken(null);
          setUser(null);
          setLoading(false);
          return;
        }

        try {
          const accessToken = await firebaseUser.getIdToken();
          const profile = await apiFetch<ExtendedUser>("/me", { token: accessToken });
          if (active && auth.currentUser === firebaseUser) {
            setToken(accessToken);
            setUser(profile);
          }
        } catch {
          if (active && auth.currentUser === firebaseUser) {
            setToken(null);
            setUser(null);
          }
        } finally {
          if (active) setLoading(false);
        }
      });

      return () => {
        active = false;
        unsubscribe();
      };
    }

    let active = true;
    const savedToken = localStorage.getItem("auth_token");

    if (savedToken) {
      apiFetch<ExtendedUser>("/me", { token: savedToken })
        .then((profile) => {
          if (active && localStorage.getItem("auth_token") === savedToken) {
            setToken(savedToken);
            setUser(profile);
            identifyUser(profile.uid, {
              email: profile.email,
              role: profile.role,
              plan: profile.plan,
            });
          }
        })
        .catch((error) => {
          if (active && error instanceof ApiError && error.status === 401) {
            localStorage.removeItem("auth_token");
            localStorage.removeItem("auth_user");
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      setLoading(false);
    }
    return () => {
      active = false;
    };
  }, []);

  const login = async (email: string, password?: string) => {
    setLoading(true);
    try {
      let data: { accessToken: string; user: ExtendedUser };
      if (firebaseEnabled) {
        const credentials = await signInWithEmailAndPassword(auth, email.trim(), password || "");
        try {
          const pending = googleToLink.current;
          if (pending && credentials.user.email?.toLowerCase() === pending.email) {
            if (credentials.user.emailVerified) {
              await linkWithCredential(credentials.user, pending.credential);
              googleToLink.current = null;
            }
          }
          const accessToken = await credentials.user.getIdToken(true);
          data = { accessToken, user: await apiFetch<ExtendedUser>("/me", { token: accessToken }) };
        } catch (error) {
          await signOut(auth);
          throw error;
        }
      } else {
        data = await apiFetch<{ accessToken: string; user: ExtendedUser }>("/auth/login", {
          method: "POST",
          body: JSON.stringify({ email: email.trim(), password: password || "" }),
        });
        data.user = await apiFetch<ExtendedUser>("/me", { token: data.accessToken });
        localStorage.setItem("auth_token", data.accessToken);
      }
      setToken(data.accessToken);
      setUser(data.user);

      identifyUser(data.user.uid, {
        email: data.user.email,
        role: data.user.role,
        plan: data.user.plan,
      });
      captureEvent("user_logged_in", {
        userId: data.user.uid,
        email: data.user.email,
        role: data.user.role,
      });
    } finally {
      setLoading(false);
    }
  };

  const loginWithGoogle = async () => {
    if (!firebaseEnabled) throw new Error("Google requiere Firebase Auth.");
    setLoading(true);
    googleToLink.current = null;
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (error) {
      if (
        error instanceof FirebaseError &&
        error.code === "auth/account-exists-with-different-credential"
      ) {
        const credential = GoogleAuthProvider.credentialFromError(error);
        const email = error.customData?.email;
        if (credential && typeof email === "string") {
          googleToLink.current = { email: email.toLowerCase(), credential };
          throw new Error(
            "Ingresá con la contraseña de ese mismo correo verificado para vincular Google.", { cause: error },
          );
        }
      }
      throw new Error("No pudimos iniciar sesión con Google.", { cause: error });
    } finally {
      setLoading(false);
    }
  };

  const resendEmailVerification = async () => {
    const current = auth.currentUser;
    if (!current) throw new Error("Iniciá sesión para verificar tu correo.");
    await sendEmailVerification(current, {
      url: new URL("/login?employee=1", window.location.origin).href,
    });
  };

  const logout = () => {
    if (firebaseEnabled) void signOut(auth);
    captureEvent("user_logged_out", { userId: user?.uid });
    resetUser();
    setToken(null);
    setUser(null);
    localStorage.removeItem("auth_token");
    localStorage.removeItem("auth_user");
  };

  const updateAccountProfile: AuthContextType["updateAccountProfile"] = (uid, profile) => {
    setUser((current) => (current?.uid === uid ? { ...current, ...profile } : current));
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        login,
        loginWithGoogle,
        resendEmailVerification,
        logout,
        updateAccountProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
