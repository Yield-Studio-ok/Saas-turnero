"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../lib/auth-context";

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      router.push("/login");
    } else if (!loading && user) {
      if (user.role !== "owner" && user.role !== "employee" && user.role !== "superadmin") {
        router.push("/explorar");
      }
    }
  }, [user, loading, router]);

  if (loading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (user.role !== "owner" && user.role !== "employee" && user.role !== "superadmin") {
    return null;
  }

  if (user.role === "employee" && !user.tenantId) {
    return (
      <main className="min-h-screen grid place-items-center bg-slate-50 p-4">
        <section className="w-full max-w-md rounded-lg bg-white p-8 text-slate-900 shadow">
          <h1 className="text-xl font-bold">Sin local asignado</h1>
          <p className="mt-2 text-sm">
            Pedile al dueño que verifique que {user.email} figura en el equipo de un solo local.
          </p>
          <button className="mt-4 text-blue-700 underline" onClick={logout}>
            Cerrar sesión
          </button>
        </section>
      </main>
    );
  }

  return <>{children}</>;
}
