"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "../../lib/auth-context";

function getCallbackPath(input: string | null) {
  if (!input?.startsWith("/") || input.startsWith("//") || input.includes("\\")) {
    return null;
  }

  try {
    const base = "https://turnero.invalid";
    const url = new URL(input, base);
    return url.origin === base && !url.pathname.startsWith("//")
      ? `${url.pathname}${url.search}${url.hash}`
      : null;
  } catch {
    return null;
  }
}

function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = getCallbackPath(searchParams.get("callbackUrl"));
  const employeeInvitation = searchParams.get("employee") === "1";
  const { user, login, loginWithGoogle, resendEmailVerification, logout, loading } = useAuth();
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (user && !loading) {
      if (user.role === "superadmin") {
        router.replace(callbackUrl?.startsWith("/admin") ? callbackUrl : "/admin");
      } else if (callbackUrl) {
        router.replace(callbackUrl);
      } else if (user.role === "user" && !employeeInvitation) {
        router.replace("/explorar");
      } else if (user.role !== "user") {
        router.replace("/dashboard");
      }
    }
  }, [user, router, callbackUrl, loading, employeeInvitation]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError("");

    try {
      await login(email, password);
    } catch {
      setError("No pudimos iniciar sesión. Revisá tus credenciales y volvé a intentarlo.");
    }
  };

  const handleGoogle = async () => {
    setError("");
    try {
      await loginWithGoogle();
    } catch (error) {
      setError(error instanceof Error ? error.message : "No pudimos iniciar sesión con Google.");
    }
  };

  if (employeeInvitation && user?.role === "user") {
    return (
      <div className="min-h-screen grid place-items-center bg-gray-100 p-4">
        <section className="w-full max-w-md rounded-lg bg-white p-8 shadow-md text-slate-900">
          <h1 className="text-xl font-bold">Acceso al equipo pendiente</h1>
          <p className="mt-2 text-sm">
            Verificá {user.email} y pedile al dueño que confirme que estás en el equipo con ese
            correo.
          </p>
          <button
            className="mt-4 text-blue-700 underline"
            onClick={() => {
              void resendEmailVerification()
                .then(() =>
                  setNotice("Te enviamos un correo. Abrí el enlace y volvé a iniciar sesión."),
                )
                .catch(() =>
                  setNotice(
                    "No pudimos enviar la verificación. Si tu correo ya está verificado, consultá con el dueño.",
                  ),
                );
            }}
          >
            Enviar verificación por correo
          </button>
          {notice && (
            <p className="mt-2 text-sm" role="status">
              {notice}
            </p>
          )}
          <button className="mt-4 block text-blue-700 underline" onClick={logout}>
            Cerrar sesión
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100 p-4">
      <div className="bg-white p-8 rounded-lg shadow-md w-full max-w-md">
        <h1 className="text-2xl font-bold text-center mb-6 text-gray-800">Iniciar sesión</h1>

        {employeeInvitation && (
          <p className="mb-4 text-sm text-slate-600">
            Usá el correo que tu salón invitó. Podés entrar con Google o con la contraseña que
            configuraste desde el correo.
          </p>
        )}

        {error && (
          <div role="alert" className="bg-red-100 text-red-700 p-2 mb-4 rounded">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-sm font-medium text-gray-700 mb-1">
              Email
            </label>
            <input
              id="login-email"
              autoComplete="username"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-colors text-slate-800"
              required
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              Contraseña
            </label>
            <input
              id="login-password"
              autoComplete="current-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-colors text-slate-800"
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-4 rounded-lg transition-colors mt-6 disabled:opacity-50"
          >
            {loading ? "Cargando…" : "Ingresar"}
          </button>
        </form>
        {process.env.NEXT_PUBLIC_FIREBASE_API_KEY && (
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGoogle()}
            className="mt-3 w-full rounded-lg border border-slate-300 px-4 py-2.5 font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            Continuar con Google
          </button>
        )}
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-gray-100 p-4">
          <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
