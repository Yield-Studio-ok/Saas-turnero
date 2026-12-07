import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

const weekdays = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const monthLabel = new Intl.DateTimeFormat("es-AR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const dateLabel = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "full",
  timeZone: "UTC",
});

function dateKey(year: number, month: number, day: number) {
  return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
}

export function BookingCalendar({
  value,
  onChange,
  isDark,
  accent,
  accentText = "#fff",
}: {
  value: string;
  onChange: (date: string) => void;
  isDark: boolean;
  accent: string;
  accentText?: string;
}) {
  const now = new Date();
  const today = dateKey(now.getFullYear(), now.getMonth(), now.getDate());
  const [visibleMonth, setVisibleMonth] = useState(() => (value || today).slice(0, 7));
  const [year, monthNumber] = visibleMonth.split("-").map(Number);
  const month = monthNumber - 1;
  const first = new Date(Date.UTC(year, month));
  const offset = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

  const previousMonth = dateKey(year, month - 1, 1).slice(0, 7);
  const nextMonth = dateKey(year, month + 1, 1).slice(0, 7);
  const buttonStyle = isDark
    ? "border-slate-700 bg-slate-900 hover:bg-slate-700"
    : "border-slate-200 bg-white hover:bg-slate-100";

  function chooseDate(date: string) {
    setVisibleMonth(date.slice(0, 7));
    onChange(date);
  }

  const tomorrow = dateKey(
    Number(today.slice(0, 4)),
    Number(today.slice(5, 7)) - 1,
    Number(today.slice(8, 10)) + 1,
  );

  return (
    <section aria-label="Fecha del turno" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Seleccioná el día</h3>
        <div className="flex gap-1.5">
          {[
            { label: "Hoy", date: today },
            { label: "Mañana", date: tomorrow },
          ].map(({ label, date }) => (
            <button
              key={date}
              type="button"
              onClick={() => chooseDate(date)}
              aria-pressed={value === date}
              className={`min-h-11 rounded-lg border px-2 text-xs font-semibold ${buttonStyle}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div
        className={`rounded-2xl border p-2 sm:p-3.5 ${isDark ? "border-slate-700 bg-slate-800" : "border-slate-200 bg-slate-50"}`}
      >
        <div className="mb-2 flex items-center justify-between">
          <button
            type="button"
            aria-label="Mes anterior"
            disabled={previousMonth < today.slice(0, 7)}
            onClick={() => setVisibleMonth(previousMonth)}
            className={`inline-flex size-11 items-center justify-center rounded-lg border disabled:opacity-35 ${buttonStyle}`}
          >
            <ChevronLeft className="size-4" />
          </button>
          <h4 aria-live="polite" className="text-sm font-bold capitalize">
            {monthLabel.format(first)}
          </h4>
          <button
            type="button"
            aria-label="Mes siguiente"
            onClick={() => setVisibleMonth(nextMonth)}
            className={`inline-flex size-11 items-center justify-center rounded-lg border ${buttonStyle}`}
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
        <div className="mb-1 grid grid-cols-7 gap-1 text-center text-xs font-semibold">
          {weekdays.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: offset }, (_, index) => (
            <span key={`pad-${index}`} />
          ))}
          {Array.from({ length: days }, (_, index) => {
            const day = index + 1;
            const date = dateKey(year, month, day);
            const selected = date === value;
            return (
              <button
                key={date}
                type="button"
                disabled={date < today}
                aria-current={date === today ? "date" : undefined}
                aria-pressed={selected}
                aria-label={dateLabel.format(Date.parse(date))}
                onClick={() => chooseDate(date)}
                style={selected ? { backgroundColor: accent, color: accentText } : undefined}
                className={`relative min-h-11 rounded-lg border text-sm font-semibold disabled:border-transparent disabled:bg-transparent disabled:opacity-40 ${selected ? "border-transparent" : buttonStyle}`}
              >
                {day}
                {date === today && !selected && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full"
                    style={{ backgroundColor: accent }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
