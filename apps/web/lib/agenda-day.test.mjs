import assert from "node:assert/strict";
import test from "node:test";
import { agendaDayRange, agendaDaySlots, agendaWeek, formatAgendaTime } from "./agenda-day.ts";

test("apertura a la media hora y cierre 23:00 incluye turno 22:30-23:00 completo", () => {
  const range = agendaDayRange("09:30 - 23:00", [{ horaInicio: 22.5, duracion: 0.5 }]);
  assert.deepEqual(range, { start: 9 * 60 + 30, end: 23 * 60 });

  const slots = agendaDaySlots(range.start, range.end);
  assert.equal(formatAgendaTime(slots[0]), "09:30");
  assert.equal(formatAgendaTime(slots[1]), "10:00");
  assert.equal(formatAgendaTime(slots.at(-2)), "22:30");
  assert.equal(formatAgendaTime(slots.at(-1)), "23:00");
  assert.equal(new Set(slots).size, slots.length);
  for (let i = 1; i < slots.length; i++) {
    assert.ok(slots[i] > slots[i - 1], "los slots deben crecer estrictamente");
  }
});

test("soporta variantes de formato de openHours y fallback seguro 09:00 - 20:00", () => {
  assert.deepEqual(agendaDayRange("9:30-23:00", []), { start: 570, end: 1380 });
  assert.deepEqual(agendaDayRange("09:30 – 23:00", []), { start: 570, end: 1380 });
  assert.deepEqual(agendaDayRange(undefined, []), { start: 540, end: 1200 });
  assert.deepEqual(agendaDayRange("22:00 - 09:00", []), { start: 540, end: 1200 });
  assert.deepEqual(agendaDayRange("sin horario", []), { start: 540, end: 1200 });
});

test("citas existentes fuera de horario expanden inicio y fin del rango", () => {
  const earlyAndLate = agendaDayRange("09:30 - 20:00", [
    { horaInicio: 8.25, duracion: 0.75 },
    { horaInicio: 22.5, duracion: 0.5 },
  ]);
  assert.deepEqual(earlyAndLate, { start: 8 * 60 + 15, end: 23 * 60 });

  const slots = agendaDaySlots(earlyAndLate.start, earlyAndLate.end);
  assert.equal(formatAgendaTime(slots[0]), "08:15");
  assert.equal(formatAgendaTime(slots[1]), "08:30");
  assert.equal(formatAgendaTime(slots.at(-2)), "22:30");
  assert.equal(formatAgendaTime(slots.at(-1)), "23:00");

  const pastClose = agendaDayRange("09:30 - 23:00", [{ horaInicio: 22.75, duracion: 0.5 }]);
  assert.deepEqual(pastClose, { start: 570, end: 23 * 60 + 15 });
  const lateSlots = agendaDaySlots(pastClose.start, pastClose.end);
  assert.equal(formatAgendaTime(lateSlots.at(-2)), "23:00");
  assert.equal(formatAgendaTime(lateSlots.at(-1)), "23:15");
});

test("agendaWeek devuelve 7 dias de lunes a domingo incluso partiendo de domingo", () => {
  const sunday = new Date("2026-05-10T12:00:00");
  const week = agendaWeek(sunday);
  assert.equal(week.length, 7);
  assert.equal(week[0].getDay(), 1);
  assert.equal(week[6].getDay(), 0);
  assert.equal(week[6].getDate(), 10);
});
