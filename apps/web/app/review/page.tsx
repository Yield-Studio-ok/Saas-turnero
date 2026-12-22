"use client";

import { useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import Link from "next/link";
import { apiFetch } from "@/lib/api";

function ReviewForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const businessId = searchParams.get("businessId") || "";
  const appointmentId = searchParams.get("appointmentId") || "";
  const { token, user, loading: authLoading } = useAuth();
  const [awardedPoints, setAwardedPoints] = useState(0);
  const [error, setError] = useState("");
  const requiresLogin = !token || user?.role !== "user";
  const [eligible, setEligible] = useState<{
    key: string;
    visits: { id: string; date: string; startTime: string; service: { name: string } }[];
    error?: string;
  } | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const key = JSON.stringify([businessId, appointmentId, user?.uid]);
  const lookup = eligible?.key === key ? eligible : null;
  const validVisits = lookup?.visits ?? [];
  const reviewedId = validVisits.find((visit) => visit.id === selectedId)?.id || validVisits[0]?.id;

  useEffect(() => {
    if (!businessId || requiresLogin || !token) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ businessId });
    if (appointmentId) query.set("appointmentId", appointmentId);
    apiFetch<NonNullable<typeof eligible>["visits"]>(`/reviews/eligible?${query}`, {
      token,
      signal: controller.signal,
    }).then(
      (visits) => setEligible({ key, visits }),
      () => {
        if (!controller.signal.aborted)
          setEligible({ key, visits: [], error: "No pudimos consultar las visitas." });
      },
    );
    return () => controller.abort();
  }, [appointmentId, businessId, key, requiresLogin, token]);

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewedId || !token || requiresLogin || loading) return;
    setLoading(true);
    setError("");

    try {
      const review = await apiFetch<{ awardedPoints: number }>(
        appointmentId ? "/reviews/appointment" : "/reviews",
        {
          token,
          method: "POST",
          body: JSON.stringify({
            rating,
            comment,
            businessId,
            appointmentId: reviewedId,
          }),
        },
      );
      setAwardedPoints(review.awardedPoints);
      setSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ocurrió un error al enviar la reseña");
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <div className="max-w-md mx-auto mt-20 p-6 bg-white rounded-xl shadow-md text-center">
        <h2 className="text-2xl font-bold text-green-600 mb-4">¡Gracias por tu reseña!</h2>
        <p className="text-gray-600 mb-6">Tus comentarios nos ayudan a mejorar.</p>
        {awardedPoints > 0 && (
          <p className="text-sm text-blue-600 font-medium">
            Sumaste {awardedPoints} puntos en este local.
          </p>
        )}
        <button
          onClick={() => router.push("/")}
          className="mt-6 w-full bg-blue-600 text-white py-2 rounded-lg hover:bg-blue-700"
        >
          Volver al inicio
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto mt-20 p-6 bg-white rounded-xl shadow-md">
      <h2 className="text-2xl font-bold text-gray-800 mb-6">Déjanos tu reseña</h2>
      {authLoading && <p>Verificando tu cuenta…</p>}
      {!authLoading && requiresLogin && (
        <Link
          className="block underline"
          href={`/login?callbackUrl=${encodeURIComponent("/review?" + searchParams.toString())}`}
        >
          Ingresá con la cuenta que reservó el turno
        </Link>
      )}
      {!authLoading && !requiresLogin && !reviewedId && (
        <p role="status">
          {!businessId
            ? "Falta el local de la visita."
            : lookup?.error ||
              (lookup
                ? "No hay visitas completadas pendientes de reseña."
                : "Consultando tus visitas…")}
        </p>
      )}
      {!requiresLogin && reviewedId && (
        <form onSubmit={handleSubmit} className="space-y-4">
          {!appointmentId && (
            <label className="block space-y-1 text-sm">
              <span>Visita completada</span>
              <select
                className="w-full rounded-lg border border-gray-300 p-2"
                value={reviewedId}
                onChange={(event) => setSelectedId(event.target.value)}
              >
                {validVisits.map((visit) => (
                  <option key={visit.id} value={visit.id}>
                    {visit.date} · {visit.startTime} · {visit.service.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Puntuación</label>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  className={`text-3xl transition-colors ${star <= rating ? "text-yellow-400" : "text-gray-300"}`}
                >
                  ★
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Comentarios</label>
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={4}
              className="w-full border border-gray-300 rounded-lg p-2 text-gray-800 focus:ring-2 focus:ring-blue-500 outline-none"
              placeholder="¿Qué te pareció el servicio?"
            ></textarea>
          </div>

          {error && <p role="alert">{error}</p>}
          <button
            type="submit"
            disabled={loading || authLoading}
            className="w-full bg-blue-600 text-white py-2 rounded-lg hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? "Enviando..." : "Enviar reseña"}
          </button>
        </form>
      )}
    </div>
  );
}

export default function ReviewPage() {
  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <Suspense fallback={<div className="text-center mt-20">Cargando...</div>}>
        <ReviewForm />
      </Suspense>
    </div>
  );
}
