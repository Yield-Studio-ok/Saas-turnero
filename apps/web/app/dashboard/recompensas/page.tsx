"use client";

import { useEffect, useState, type FormEvent } from "react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { rewardsPath, type RewardProgram, type Reward } from "@/components/rewards/reward-program";

type Draft = Omit<RewardProgram, "rewards"> & { rewards: (Omit<Reward, "id"> & { id?: string })[] };
const field = "block mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 w-full";
const card = "space-y-4 rounded-xl border border-slate-200 bg-white p-5";

function ProgramEditor({ businessId, token }: { businessId: string; token: string }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const path = `${rewardsPath(businessId)}/manage`;
  useEffect(() => {
    const controller = new AbortController();
    apiFetch<RewardProgram>(path, { token, signal: controller.signal, cache: "no-store" })
      .then((program) => {
        if (!controller.signal.aborted) setDraft(program);
      })
      .catch(() => {
        if (!controller.signal.aborted) setMessage("No pudimos cargar el programa.");
      });
    return () => controller.abort();
  }, [path, token, attempt]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || !draft) return;
    setSaving(true);
    setMessage("");
    try {
      const updated = await apiFetch<RewardProgram>(path, {
        method: "PUT",
        token,
        body: JSON.stringify(draft),
      });
      setDraft(updated);
      setMessage("Programa guardado.");
    } catch {
      setMessage("No se pudieron guardar los cambios.");
    } finally {
      setSaving(false);
    }
  };
  if (!draft)
    return (
      <p role="status">
        {message || "Cargando programa…"}{" "}
        {message && (
          <button className="underline" onClick={() => setAttempt((n) => n + 1)}>
            Reintentar
          </button>
        )}
      </p>
    );

  const updateReward = (index: number, values: Partial<Reward>) =>
    setDraft({
      ...draft,
      rewards: draft.rewards.map((reward, i) => (i === index ? { ...reward, ...values } : reward)),
    });
  return (
    <form onSubmit={save} className="space-y-4">
      <fieldset disabled={saving} className="space-y-4">
        <section className={card}>
          <label className="flex items-center gap-2 font-medium">
            <input
              type="checkbox"
              checked={draft.loyaltyActive}
              onChange={(e) => setDraft({ ...draft, loyaltyActive: e.target.checked })}
            />{" "}
            Programa activo
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            {(
              [
                ["visitPoints", "Puntos por visita completada"],
                ["reviewPoints", "Puntos por reseña del turno"],
              ] as const
            ).map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  type="number"
                  required
                  min="0"
                  max="1000000"
                  className={field}
                  value={draft[key]}
                  onChange={(e) => setDraft({ ...draft, [key]: Number(e.target.value) })}
                />
              </label>
            ))}
          </div>
        </section>
        <section className={card}>
          <h2 className="text-lg font-bold">Recompensas</h2>
          {draft.rewards.map((reward, index) => (
            <fieldset key={reward.id ?? index} className="space-y-3 border-t pt-3">
              <label className="block">
                Beneficio
                <input
                  className={field}
                  required
                  maxLength={120}
                  value={reward.name}
                  onChange={(e) => updateReward(index, { name: e.target.value })}
                />
              </label>
              <label className="block">
                Costo en puntos
                <input
                  type="number"
                  className={field}
                  required
                  min="1"
                  max="1000000"
                  value={reward.cost}
                  onChange={(e) => updateReward(index, { cost: Number(e.target.value) })}
                />
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={reward.active}
                  onChange={(e) => updateReward(index, { active: e.target.checked })}
                />{" "}
                Disponible para canje
              </label>
              <button
                type="button"
                className="ml-4 text-sm text-red-700 underline"
                onClick={() =>
                  setDraft({ ...draft, rewards: draft.rewards.filter((_, i) => i !== index) })
                }
              >
                Quitar
              </button>
            </fieldset>
          ))}
          <button
            type="button"
            className="text-sm font-semibold text-blue-700 underline"
            onClick={() =>
              setDraft({
                ...draft,
                rewards: [...draft.rewards, { name: "", cost: 1, active: true }],
              })
            }
          >
            Agregar recompensa
          </button>
        </section>
        <button className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white" type="submit">
          {saving ? "Guardando…" : "Guardar programa"}
        </button>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  );
}

export default function RewardsPage() {
  const { user, token, loading } = useAuth();
  return (
    <main className="mx-auto max-w-2xl space-y-5 p-4 text-slate-900">
      <h1 className="text-2xl font-bold">Programa de fidelidad</h1>
      {loading ? (
        <p>Cargando…</p>
      ) : token && user?.tenantId && ["owner", "superadmin"].includes(user.role) ? (
        <ProgramEditor
          key={`${user.uid}/${user.tenantId}`}
          businessId={user.tenantId}
          token={token}
        />
      ) : (
        <p>Ingresá con la cuenta del dueño del local.</p>
      )}
    </main>
  );
}
