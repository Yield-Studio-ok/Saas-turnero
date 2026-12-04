"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

export type Reward = { id: string; name: string; cost: number; active: boolean };
export type RewardProgram = {
  loyaltyActive: boolean;
  visitPoints: number;
  reviewPoints: number;
  rewards: Reward[];
};

export function rewardsPath(businessId: string) {
  return `/businesses/${encodeURIComponent(businessId)}/rewards`;
}

export function RewardCatalog({
  businessId,
  token,
  value,
  onChange,
}: {
  businessId: string;
  token?: string;
  value?: Reward | null;
  onChange?: (reward: Reward | null) => void;
}) {
  const [data, setData] = useState<{ program: RewardProgram; points: number | null } | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal, cache: "no-store" as const };
    const path = rewardsPath(businessId);
    setData(null);
    setError(false);
    Promise.all([
      apiFetch<RewardProgram>(path, options),
      token ? apiFetch<{ points: number }>(`${path}/balance`, { ...options, token }) : null,
    ])
      .then(([program, balance]) => {
        if (!controller.signal.aborted) setData({ program, points: balance?.points ?? null });
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [businessId, token, attempt]);

  if (error)
    return (
      <p className="text-sm" role="status">
        No pudimos consultar las recompensas.{" "}
        <button type="button" className="underline" onClick={() => setAttempt((n) => n + 1)}>
          Reintentar
        </button>
      </p>
    );
  if (!data?.program.loyaltyActive) return null;
  const { program, points } = data;
  return (
    <section
      aria-label="Programa de fidelidad"
      className="my-4 space-y-2 rounded-xl border border-slate-300/50 p-4 text-sm"
    >
      <h3 className="font-bold">Recompensas del local</h3>
      <p>
        {program.visitPoints} puntos por visita completada · {program.reviewPoints} por reseña del
        turno
      </p>
      {points !== null && (
        <p>
          Tu saldo en este local: <strong>{points} puntos</strong>
        </p>
      )}
      {onChange && token && program.rewards.length > 0 ? (
        <label className="block">
          Canjear con esta reserva
          <select
            className="mt-1 block w-full rounded-lg border bg-white p-2 text-slate-900"
            value={value?.id ?? ""}
            onChange={(e) => onChange(program.rewards.find((r) => r.id === e.target.value) ?? null)}
          >
            <option value="">Reservar sin canje</option>
            {program.rewards.map((reward) => (
              <option
                key={reward.id}
                value={reward.id}
                disabled={points === null || points < reward.cost}
              >
                {reward.name} · {reward.cost} puntos
                {points !== null && points < reward.cost ? " (saldo insuficiente)" : ""}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <ul>
          {program.rewards.map((reward) => (
            <li key={reward.id}>
              {reward.name} · {reward.cost} puntos
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
