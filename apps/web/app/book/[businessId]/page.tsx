"use client";

import { useState, useEffect, useRef } from "react";
import { BookingCalendar } from "@/components/booking/booking-calendar";
import { RewardCatalog, type Reward } from "@/components/rewards/reward-program";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ApiError, apiFetch } from "@/lib/api";
import { salonPaymentMethods } from "@/lib/salon-payment";
import { useAuth } from "@/lib/auth-context";
import {
  bookingAccentStyle,
  bookingThemeForDisplay,
  type BookingTheme,
} from "@/lib/business-branding";
import {
  Calendar,
  Clock,
  User,
  Scissors,
  Check,
  ChevronRight,
  ArrowLeft,
  Phone,
} from "lucide-react";

interface ServiceEmployeeOverride {
  employeeId: string;
  customDuration: number | null;
  customPrice: number | null;
  isActive: boolean;
}

interface EmployeeServiceOverride {
  serviceId: string;
  customDuration: number | null;
  customPrice: number | null;
  isActive: boolean;
}

interface Service {
  id: string;
  name: string;
  price: number;
  duration: number;
  description?: string;
  employeeServices?: ServiceEmployeeOverride[];
}

interface Employee {
  id: string;
  name: string;
  role?: string;
  avatarUrl?: string;
  employeeServices?: EmployeeServiceOverride[];
}

function resolveServiceOffer(service: Service | undefined, employeeId: string) {
  if (!service) return { allowed: false, duration: 0, price: 0 };
  const active = (service.employeeServices ?? []).filter((entry) => entry.isActive);
  if (active.length === 0) {
    return { allowed: true, duration: service.duration, price: service.price };
  }
  const match = active.find((entry) => entry.employeeId === employeeId);
  if (!match) {
    return { allowed: false, duration: service.duration, price: service.price };
  }
  return {
    allowed: true,
    duration: match.customDuration ?? service.duration,
    price: match.customPrice ?? service.price,
  };
}

interface TimeSlot {
  startTime: string;
  endTime: string;
}

interface BusinessProfile {
  id: string;
  name: string;
  services?: Service[];
  employees?: Employee[];
  bookingTheme?: Partial<BookingTheme>;
}

export default function BookAppointmentPage() {
  const { businessId } = useParams<{ businessId: string }>();
  const router = useRouter();
  const { user, token, loading: authLoading, logout } = useAuth();
  const isCustomer = Boolean(token && user?.role === "user" && user.email);
  const bookingPath = `/book/${encodeURIComponent(businessId)}`;
  const draftKey = `booking-draft:${businessId}`;

  const [selectedOffer, setSelectedOffer] = useState<{
    accountId: string;
    businessId: string;
    reward: Reward;
  } | null>(null);
  const chosenReward =
    selectedOffer &&
    selectedOffer.businessId === businessId &&
    selectedOffer.accountId === user?.uid
      ? selectedOffer.reward
      : null;
  const [rewardAttempt, setRewardAttempt] = useState(0);
  const [step, setStep] = useState(1);
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const theme = bookingThemeForDisplay(profile?.bookingTheme);
  const [profileError, setProfileError] = useState(false);
  const [profileAttempt, setProfileAttempt] = useState(0);
  const services = profile?.services ?? [];
  const employees = profile?.employees ?? [];

  const [availableSlots, setAvailableSlots] = useState<TimeSlot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState(false);
  const [slotsAttempt, setSlotsAttempt] = useState(0);
  const [selectedService, setSelectedService] = useState("");
  const [selectedEmployee, setSelectedEmployee] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedTime, setSelectedTime] = useState<TimeSlot | null>(null);
  const resumeTime = useRef<string | null>(null);
  const [customerPhone, setCustomerPhone] = useState("");
  const [expectedPaymentMethod, setExpectedPaymentMethod] = useState("efectivo");
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submission = useRef(false);
  const [bookingError, setBookingError] = useState("");
  const [confirmedId, setConfirmedId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setProfileError(false);
    apiFetch<BusinessProfile>(`/businesses/public/${encodeURIComponent(businessId)}`, {
      signal: controller.signal,
    })
      .then(async (data) => {
        const professionals =
          data.employees ??
          (await apiFetch<Employee[]>(`/employees?businessId=${encodeURIComponent(data.id)}`, {
            signal: controller.signal,
          }));
        if (controller.signal.aborted) return;
        const params = new URLSearchParams(window.location.search);
        const savedDraft = params.has("resume") ? sessionStorage.getItem(draftKey) : null;
        const draft = savedDraft
          ? (JSON.parse(savedDraft) as {
              serviceId: string;
              employeeId: string;
              date: string;
              startTime: string;
              phone: string;
              expectedPaymentMethod?: string;
              whatsappOptIn?: boolean;
            })
          : null;
        if (savedDraft) sessionStorage.removeItem(draftKey);

        const normalizedServices = (data.services ?? []).map((service) => {
          if (service.employeeServices !== undefined) return service;
          const fromEmployees: ServiceEmployeeOverride[] = professionals.flatMap((employee) =>
            (employee.employeeServices ?? [])
              .filter((entry) => entry.isActive && entry.serviceId === service.id)
              .map((entry) => ({
                employeeId: employee.id,
                customDuration: entry.customDuration,
                customPrice: entry.customPrice,
                isActive: entry.isActive,
              })),
          );
          return { ...service, employeeServices: fromEmployees };
        });

        const serviceId = draft?.serviceId ?? params.get("serviceId");
        const employeeId = draft?.employeeId ?? params.get("employeeId");
        const matchedService = serviceId
          ? normalizedServices.find((service) => service.id === serviceId)
          : undefined;
        if (matchedService) {
          setSelectedService(matchedService.id);
          setStep(2);
          if (
            employeeId &&
            professionals.some((employee) => employee.id === employeeId) &&
            resolveServiceOffer(matchedService, employeeId).allowed
          ) {
            setSelectedEmployee(employeeId);
            setStep(3);
            if (draft) {
              setSelectedDate(draft.date);
              setCustomerPhone(draft.phone);
              const payment = salonPaymentMethods.find(
                ({ value }) => value === draft.expectedPaymentMethod,
              );
              if (payment) setExpectedPaymentMethod(payment.value);
              setWhatsappOptIn(Boolean(draft.whatsappOptIn));
              resumeTime.current = draft.startTime;
            }
          }
        }
        setProfile({ ...data, services: normalizedServices, employees: professionals });
      })
      .catch(() => {
        if (!controller.signal.aborted) setProfileError(true);
      });
    return () => controller.abort();
  }, [businessId, draftKey, profileAttempt]);

  useEffect(() => {
    if (!selectedDate || !selectedEmployee || !selectedService) return;

    const controller = new AbortController();
    setAvailableSlots([]);
    setSlotsLoading(true);
    setSlotsError(false);
    const query = new URLSearchParams({
      date: selectedDate,
      employeeId: selectedEmployee,
      serviceId: selectedService,
    });
    apiFetch<TimeSlot[]>(`/appointments/available-slots?${query}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((slots) => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(slots)) throw new Error("Invalid time slots");
        setAvailableSlots(slots);

        if (resumeTime.current) {
          const slot = slots.find(({ startTime }) => startTime === resumeTime.current);
          resumeTime.current = null;
          if (slot) {
            setSelectedTime(slot);
            setStep(4);
          } else {
            setBookingError("El horario elegido ya no está disponible. Seleccioná otro.");
          }
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setSlotsError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setSlotsLoading(false);
      });
    return () => controller.abort();
  }, [selectedDate, selectedEmployee, selectedService, slotsAttempt]);

  const handleNextStep = () => setStep((s) => s + 1);
  const handlePrevStep = () => setStep((s) => Math.max(1, s - 1));

  const handleLogin = () => {
    if (!selectedTime) return;
    sessionStorage.setItem(
      draftKey,
      JSON.stringify({
        serviceId: selectedService,
        employeeId: selectedEmployee,
        date: selectedDate,
        startTime: selectedTime.startTime,
        phone: customerPhone,
        expectedPaymentMethod,
        whatsappOptIn,
      }),
    );
    if (user) logout();
    router.push(`/login?callbackUrl=${encodeURIComponent(`${bookingPath}?resume=1`)}`);
  };

  const handleConfirm = async () => {
    if (!profile || !selectedTime || !isCustomer || !token || submission.current || confirmedId) {
      return;
    }

    submission.current = true;
    setSubmitting(true);
    setBookingError("");
    try {
      const appointment = await apiFetch<{ id: string }>("/appointments", {
        token,
        method: "POST",
        body: JSON.stringify({
          businessId: profile.id,
          employeeId: selectedEmployee,
          serviceId: selectedService,
          date: selectedDate,
          startTime: selectedTime.startTime,
          endTime: selectedTime.endTime,
          rewardId: chosenReward?.id,
          quotedRewardCost: chosenReward?.cost,
          customerPhone: customerPhone.trim() || undefined,
          expectedPaymentMethod,
          whatsappOptIn: whatsappOptIn && Boolean(customerPhone.trim()),
        }),
      });
      if (typeof appointment?.id !== "string" || !appointment.id.trim()) {
        throw new Error("Missing appointment ID");
      }
      setConfirmedId(appointment.id);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setBookingError("El horario elegido ya no está disponible. Seleccioná otro.");
        setSelectedTime(null);
        setAvailableSlots([]);
        setSlotsAttempt((attempt) => attempt + 1);
        setStep(3);
      } else if (error instanceof ApiError && error.status === 422) {
        setBookingError(error.message);
        setSelectedOffer(null);
        setRewardAttempt((attempt) => attempt + 1);
      } else if (error instanceof ApiError && error.status === 400) {
        setBookingError(error.message);
      } else if (error instanceof ApiError && error.status === 401) {
        setBookingError("Tu sesión venció. Iniciá sesión para confirmar el turno.");
      } else {
        setBookingError("No pudimos confirmar tu turno. Volvé a intentarlo.");
      }
    } finally {
      submission.current = false;
      setSubmitting(false);
    }
  };

  const isDark = theme.themeMode === "dark";
  const { fill: accentStyle, ink: accentInk } = bookingAccentStyle(theme.primaryColor, isDark);
  const chosenService = services.find((s) => s.id === selectedService);
  const eligibleEmployees = chosenService
    ? employees.filter((emp) => resolveServiceOffer(chosenService, emp.id).allowed)
    : employees;
  const chosenEmployee = eligibleEmployees.find((e) => e.id === selectedEmployee);
  const effectiveOffer = resolveServiceOffer(chosenService, selectedEmployee);
  const focusRing =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2";
  const secondaryButtonClass = `min-h-11 px-5 py-2.5 rounded-xl text-sm font-semibold border flex items-center gap-2 cursor-pointer transition disabled:cursor-not-allowed disabled:opacity-60 ${focusRing} ${
    isDark
      ? "border-slate-700 text-slate-200 hover:bg-slate-800"
      : "border-slate-300 text-slate-700 hover:bg-slate-50"
  }`;
  const primaryButtonClass = `min-h-11 px-6 py-2.5 rounded-xl font-bold shadow-md transition flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed disabled:shadow-none ${focusRing} ${
    isDark
      ? "disabled:bg-slate-800 disabled:text-slate-400"
      : "disabled:bg-slate-200 disabled:text-slate-600"
  }`;

  const stepsList = [
    { num: 1, label: "Servicio" },
    { num: 2, label: "Profesional" },
    { num: 3, label: "Fecha y Hora" },
    { num: 4, label: "Confirmación" },
  ];

  return (
    <div
      style={{ backgroundColor: theme.backgroundColor ?? undefined }}
      className={`min-h-screen py-5 px-3 sm:py-8 sm:px-4 transition-colors duration-300 ${
        isDark ? "bg-slate-950 text-slate-100" : "bg-slate-100 text-slate-900"
      }`}
    >
      <div className="max-w-2xl mx-auto">
        {/* HERO CARD CON BANNER Y LOGOTIPO PERSONALIZADO */}
        <div
          className={`rounded-2xl overflow-hidden shadow-lg border mb-6 transition ${
            isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200"
          }`}
        >
          {/* Banner */}
          <div className="h-44 relative overflow-hidden bg-slate-800">
            <img
              src={theme.bannerUrl}
              alt="Banner del local"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
          </div>

          {/* Info del local con Logo */}
          <div className="p-5 sm:p-6 pt-0 relative flex flex-col sm:flex-row items-center sm:items-end gap-4 sm:gap-5">
            <div className="relative -mt-14 z-10 shrink-0">
              <img
                src={theme.logoUrl}
                alt="Logo del negocio"
                className="w-24 h-24 rounded-2xl object-cover border-4 border-white shadow-xl bg-white"
              />
            </div>
            <div className="min-w-0 flex-1 text-center sm:text-left pt-2 sm:pt-4">
              <h1 className="text-2xl font-extrabold tracking-tight break-words">
                {profile?.name ?? "Reservar turno"}
              </h1>
              <p
                className={`text-sm mt-1 max-w-md ${isDark ? "text-slate-300" : "text-slate-600"}`}
              >
                {theme.slogan || "Agenda tu cita online en simples pasos y sin esperas."}
              </p>
            </div>
          </div>

          {/* WIDGET DE PASOS */}
          <ol
            aria-label="Progreso de la reserva"
            className={`grid grid-cols-4 gap-1 border-t px-2 py-3 text-xs font-semibold sm:flex sm:items-center sm:justify-between sm:px-6 ${
              isDark ? "border-slate-800 bg-slate-900/50" : "border-slate-100 bg-slate-50/50"
            }`}
          >
            {stepsList.map((st) => (
              <li
                key={st.num}
                aria-current={step === st.num ? "step" : undefined}
                className="flex min-w-0 flex-col items-center gap-1 text-center sm:flex-row sm:gap-2 sm:text-left"
              >
                <span
                  aria-hidden="true"
                  style={step >= st.num ? accentStyle : undefined}
                  className={`w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-[11px] transition ${
                    step >= st.num
                      ? "font-bold shadow-xs"
                      : isDark
                        ? "bg-slate-800 text-slate-300"
                        : "bg-slate-200 text-slate-700"
                  }`}
                >
                  {step > st.num ? <Check className="w-3.5 h-3.5" /> : st.num}
                </span>
                <span
                  className={`text-[11px] sm:text-xs ${
                    step === st.num
                      ? isDark
                        ? "text-white font-bold"
                        : "text-slate-900 font-bold"
                      : isDark
                        ? "text-slate-300"
                        : "text-slate-600"
                  }`}
                >
                  {st.label}
                </span>
                {st.num < 4 && (
                  <ChevronRight
                    aria-hidden="true"
                    className={`hidden h-4 w-4 shrink-0 sm:mx-1 sm:block ${isDark ? "text-slate-700" : "text-slate-300"}`}
                  />
                )}
              </li>
            ))}
          </ol>
        </div>

        {/* CONTENEDOR PRINCIPAL DEL PASO */}
        <div
          className={`rounded-2xl p-4 sm:p-8 shadow-sm border transition ${
            isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200"
          }`}
        >
          {bookingError && (
            <p
              role="alert"
              className={`mb-4 rounded-xl border px-4 py-3 text-sm font-medium ${
                isDark
                  ? "border-rose-500/40 bg-rose-950/60 text-rose-200"
                  : "border-rose-200 bg-rose-50 text-rose-800"
              }`}
            >
              {bookingError}
            </p>
          )}
          {confirmedId && (
            <div
              role="status"
              className={`space-y-3 rounded-2xl border p-5 ${
                isDark
                  ? "border-emerald-500/30 bg-emerald-950/40 text-emerald-100"
                  : "border-emerald-200 bg-emerald-50/70 text-slate-900"
              }`}
            >
              <h2 className="text-xl font-bold">¡Tu turno está confirmado!</h2>
              <p className="text-sm">
                {chosenService?.name} con {chosenEmployee?.name} el {selectedDate} a las{" "}
                {selectedTime?.startTime} hs.
              </p>
              <p className="text-sm font-medium">Código de reserva: {confirmedId}</p>
              {chosenReward && (
                <p className="text-sm">
                  Beneficio reservado: {chosenReward.name} · {chosenReward.cost} puntos
                </p>
              )}
              <Link
                className={`inline-block rounded-lg text-sm font-semibold underline ${focusRing}`}
                href={`/review?businessId=${encodeURIComponent(profile?.id || businessId)}&appointmentId=${encodeURIComponent(confirmedId)}`}
              >
                Guardar el enlace de reseña para después de la visita
              </Link>
            </div>
          )}
          {profileError && (
            <div
              role="alert"
              className={`space-y-3 rounded-xl border p-4 text-sm ${
                isDark
                  ? "border-rose-500/40 bg-rose-950/60 text-rose-200"
                  : "border-rose-200 bg-rose-50 text-rose-800"
              }`}
            >
              <p className="font-medium">No pudimos cargar los datos del local.</p>
              <button
                type="button"
                className={`min-h-10 cursor-pointer rounded-lg border px-4 py-2 text-sm font-semibold underline ${focusRing} ${
                  isDark ? "border-rose-400/50 bg-rose-950" : "border-rose-300 bg-white"
                }`}
                onClick={() => setProfileAttempt((attempt) => attempt + 1)}
              >
                Reintentar
              </button>
            </div>
          )}
          {!profile && !profileError && (
            <p
              role="status"
              className={`py-4 text-sm font-medium ${isDark ? "text-slate-300" : "text-slate-600"}`}
            >
              Cargando el local…
            </p>
          )}
          {/* PASO 1: SELECCIONAR SERVICIO */}
          {profile && step === 1 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 mb-2">
                <Scissors
                  aria-hidden="true"
                  className="w-5 h-5 shrink-0"
                  style={{ color: accentInk }}
                />
                <h2 className="text-xl font-bold">1. Selecciona un Servicio</h2>
              </div>
              <p className={`text-sm ${isDark ? "text-slate-300" : "text-slate-600"} mb-4`}>
                Elige el tratamiento o corte que deseas realizarte:
              </p>

              <div className="space-y-3">
                {services.length === 0 && (
                  <p
                    className={`rounded-xl border p-4 text-sm ${
                      isDark
                        ? "border-slate-800 bg-slate-800/40 text-slate-300"
                        : "border-slate-200 bg-slate-50 text-slate-700"
                    }`}
                  >
                    Este local aún no ofrece servicios para reservar.
                  </p>
                )}
                {services.map((srv) => {
                  const isSelected = selectedService === srv.id;
                  return (
                    <button
                      key={srv.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        setSelectedService(srv.id);
                        if (
                          selectedEmployee &&
                          !resolveServiceOffer(srv, selectedEmployee).allowed
                        ) {
                          setSelectedEmployee("");
                        }
                        setSelectedTime(null);
                        setBookingError("");
                      }}
                      style={{
                        borderColor: isSelected ? accentInk : undefined,
                      }}
                      className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex w-full items-center justify-between gap-3 text-left ${focusRing} ${
                        isSelected
                          ? isDark
                            ? "bg-slate-800/80 shadow-md scale-[1.01]"
                            : "bg-blue-50/40 shadow-md scale-[1.01]"
                          : isDark
                            ? "border-slate-800 hover:border-slate-700 bg-slate-900/50"
                            : "border-slate-200 hover:border-slate-300 bg-white"
                      }`}
                    >
                      <span className="min-w-0 space-y-1">
                        <span className="block font-bold text-base break-words">{srv.name}</span>
                        {srv.description && (
                          <span
                            className={`block break-words text-xs ${
                              isDark ? "text-slate-300" : "text-slate-600"
                            }`}
                          >
                            {srv.description}
                          </span>
                        )}
                        <span className="flex items-center gap-3 pt-1 text-xs">
                          <span className="flex items-center gap-1 font-medium">
                            <Clock
                              aria-hidden="true"
                              className={`w-3.5 h-3.5 ${isDark ? "text-slate-300" : "text-slate-600"}`}
                            />
                            {srv.duration} min
                          </span>
                        </span>
                      </span>

                      <span className="shrink-0 text-right">
                        <span className="text-lg font-black tracking-tight block">
                          ${srv.price.toLocaleString("es-AR")}
                        </span>
                        <span
                          aria-hidden="true"
                          style={isSelected ? accentStyle : undefined}
                          className={`w-5 h-5 rounded-full border ml-auto mt-1 flex items-center justify-center transition ${
                            isSelected
                              ? "border-transparent"
                              : isDark
                                ? "border-slate-700"
                                : "border-slate-300"
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3" />}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-6 flex justify-end">
                <button
                  type="button"
                  disabled={!selectedService}
                  onClick={handleNextStep}
                  style={selectedService ? accentStyle : undefined}
                  className={primaryButtonClass}
                >
                  Continuar
                  <ChevronRight aria-hidden="true" className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* PASO 2: SELECCIONAR PROFESIONAL */}
          {step === 2 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 mb-2">
                <User
                  aria-hidden="true"
                  className="w-5 h-5 shrink-0"
                  style={{ color: accentInk }}
                />
                <h2 className="text-xl font-bold">2. Elige a tu Profesional</h2>
              </div>
              <p className={`text-sm ${isDark ? "text-slate-300" : "text-slate-600"} mb-4`}>
                Selecciona con quién deseas atenderte:
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {eligibleEmployees.length === 0 && (
                  <p
                    className={`col-span-full rounded-xl border p-4 text-sm ${
                      isDark
                        ? "border-slate-800 bg-slate-800/40 text-slate-300"
                        : "border-slate-200 bg-slate-50 text-slate-700"
                    }`}
                  >
                    No hay profesionales habilitados para este servicio.
                  </p>
                )}
                {eligibleEmployees.map((emp) => {
                  const isSelected = selectedEmployee === emp.id;
                  const offer = resolveServiceOffer(chosenService, emp.id);
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        setSelectedEmployee(emp.id);
                        setSelectedTime(null);
                        setBookingError("");
                      }}
                      style={{
                        borderColor: isSelected ? accentInk : undefined,
                      }}
                      className={`p-4 rounded-2xl border-2 transition cursor-pointer flex w-full items-center gap-3.5 text-left ${focusRing} ${
                        isSelected
                          ? isDark
                            ? "bg-slate-800/80 shadow-md"
                            : "bg-blue-50/40 shadow-md"
                          : isDark
                            ? "border-slate-800 hover:border-slate-700 bg-slate-900/50"
                            : "border-slate-200 hover:border-slate-300 bg-white"
                      }`}
                    >
                      <img
                        src={
                          emp.avatarUrl ||
                          "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=256&q=80"
                        }
                        alt={emp.name}
                        className="w-12 h-12 rounded-xl object-cover border border-slate-300 shrink-0"
                      />
                      <span className="flex-1 min-w-0">
                        <span className="block font-bold text-sm truncate">{emp.name}</span>
                        <span
                          className={`block text-xs truncate ${
                            isDark ? "text-slate-300" : "text-slate-600"
                          }`}
                        >
                          {emp.role || "Especialista"}
                        </span>
                        {chosenService && (
                          <span className="block text-xs font-semibold mt-1">
                            {offer.duration} min · ${offer.price.toLocaleString("es-AR")}
                          </span>
                        )}
                      </span>
                      <span
                        aria-hidden="true"
                        style={isSelected ? accentStyle : undefined}
                        className={`w-5 h-5 rounded-full border flex items-center justify-center transition shrink-0 ${
                          isSelected
                            ? "border-transparent"
                            : isDark
                              ? "border-slate-700"
                              : "border-slate-300"
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-6 flex flex-wrap items-center justify-between gap-3">
                <button type="button" onClick={handlePrevStep} className={secondaryButtonClass}>
                  <ArrowLeft aria-hidden="true" className="w-4 h-4" />
                  Volver
                </button>
                <button
                  type="button"
                  disabled={!selectedEmployee}
                  onClick={handleNextStep}
                  style={selectedEmployee ? accentStyle : undefined}
                  className={primaryButtonClass}
                >
                  Continuar
                  <ChevronRight aria-hidden="true" className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* PASO 3: SELECCIONAR FECHA Y HORA */}
          {step === 3 && (
            <div className="space-y-5">
              <div className="flex items-center gap-2 mb-2">
                <Calendar
                  aria-hidden="true"
                  className="w-5 h-5 shrink-0"
                  style={{ color: accentInk }}
                />
                <h2 className="text-xl font-bold">3. Elige Fecha y Horario</h2>
              </div>

              <BookingCalendar
                value={selectedDate}
                isDark={isDark}
                accent={accentStyle}
                accentInk={accentInk}
                onChange={(date) => {
                  if (date === selectedDate) return;
                  setSelectedDate(date);
                  setSelectedTime(null);
                  setAvailableSlots([]);
                  setBookingError("");
                  resumeTime.current = null;
                }}
              />

              {selectedDate && (
                <div>
                  <h3 className="mb-2.5 text-sm font-semibold capitalize">
                    Horarios para{" "}
                    {new Intl.DateTimeFormat("es-AR", {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                      timeZone: "UTC",
                    }).format(Date.parse(selectedDate))}
                  </h3>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 max-h-56 overflow-y-auto p-1">
                    {slotsLoading ? (
                      <p
                        role="status"
                        className={`col-span-full py-2 text-sm ${
                          isDark ? "text-slate-300" : "text-slate-600"
                        }`}
                      >
                        Consultando horarios…
                      </p>
                    ) : slotsError ? (
                      <div
                        role="alert"
                        className={`col-span-full space-y-2 rounded-xl border p-3 text-sm ${
                          isDark
                            ? "border-rose-500/40 bg-rose-950/60 text-rose-200"
                            : "border-rose-200 bg-rose-50 text-rose-800"
                        }`}
                      >
                        <p className="font-medium">No pudimos consultar los horarios.</p>
                        <button
                          type="button"
                          className={`min-h-9 cursor-pointer rounded-lg border px-3 py-1 text-xs font-semibold underline ${focusRing} ${
                            isDark ? "border-rose-400/50 bg-rose-950" : "border-rose-300 bg-white"
                          }`}
                          onClick={() => setSlotsAttempt((attempt) => attempt + 1)}
                        >
                          Reintentar
                        </button>
                      </div>
                    ) : availableSlots.length > 0 ? (
                      availableSlots.map((slot) => {
                        const isSlotSelected = selectedTime?.startTime === slot.startTime;
                        return (
                          <button
                            key={slot.startTime}
                            type="button"
                            aria-pressed={isSlotSelected}
                            onClick={() => {
                              setSelectedTime(slot);
                              setBookingError("");
                            }}
                            style={isSlotSelected ? accentStyle : undefined}
                            className={`min-h-11 px-2 rounded-xl text-sm font-bold border transition text-center cursor-pointer ${focusRing} ${
                              isSlotSelected
                                ? "border-transparent shadow-xs"
                                : isDark
                                  ? "border-slate-700 bg-slate-800/80 hover:bg-slate-800 text-slate-200"
                                  : "border-slate-200 bg-white hover:bg-slate-50 text-slate-800"
                            }`}
                          >
                            {slot.startTime}
                          </button>
                        );
                      })
                    ) : (
                      <p
                        className={`col-span-full rounded-xl border p-3 text-sm ${
                          isDark
                            ? "border-slate-800 bg-slate-800/40 text-slate-300"
                            : "border-slate-200 bg-slate-50 text-slate-700"
                        }`}
                      >
                        No hay turnos disponibles para este día. Probá con otra fecha.
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="pt-6 flex flex-wrap items-center justify-between gap-3">
                <button type="button" onClick={handlePrevStep} className={secondaryButtonClass}>
                  <ArrowLeft aria-hidden="true" className="w-4 h-4" />
                  Volver
                </button>
                <button
                  type="button"
                  disabled={!selectedDate || !selectedTime || slotsLoading || slotsError}
                  onClick={handleNextStep}
                  style={
                    selectedDate && selectedTime && !slotsLoading && !slotsError
                      ? accentStyle
                      : undefined
                  }
                  className={primaryButtonClass}
                >
                  Continuar
                  <ChevronRight aria-hidden="true" className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* PASO 4: DATOS DEL CLIENTE Y CONFIRMACIÓN */}
          {step === 4 && !confirmedId && (
            <div className="space-y-6">
              <div className="flex items-center gap-2 mb-2">
                <User
                  aria-hidden="true"
                  className="w-5 h-5 shrink-0"
                  style={{ color: accentInk }}
                />
                <h2 className="text-xl font-bold">4. Confirma tus Datos</h2>
              </div>

              {/* Resumen del Turno */}
              <div
                className={`p-4 rounded-2xl border space-y-2 text-sm ${
                  isDark ? "bg-slate-800/60 border-slate-700" : "bg-slate-50 border-slate-200"
                }`}
              >
                <div className="flex justify-between gap-3">
                  <span className={isDark ? "text-slate-300" : "text-slate-600"}>Servicio:</span>
                  <span className="font-bold text-right break-words">{chosenService?.name}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className={isDark ? "text-slate-300" : "text-slate-600"}>
                    Especialista:
                  </span>
                  <span className="font-bold text-right break-words">{chosenEmployee?.name}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className={isDark ? "text-slate-300" : "text-slate-600"}>
                    Fecha y Hora:
                  </span>
                  <span className="font-bold text-right">
                    {selectedDate} a las {selectedTime?.startTime} hs
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className={isDark ? "text-slate-300" : "text-slate-600"}>Duración:</span>
                  <span className="font-bold text-right">{effectiveOffer.duration} min</span>
                </div>
                <div
                  className={`flex justify-between gap-3 pt-2 border-t border-dashed ${
                    isDark ? "border-slate-700" : "border-slate-300"
                  }`}
                >
                  <span className="font-bold">Total a abonar:</span>
                  <span className="font-black text-base" style={{ color: accentInk }}>
                    ${effectiveOffer.price.toLocaleString("es-AR")}
                  </span>
                </div>
              </div>

              {isCustomer && (
                <div className="space-y-3">
                  <p className="text-sm break-words">
                    Reservás como <strong>{user?.name || user?.email}</strong>
                    {user?.name && <span> ({user.email})</span>}
                  </p>
                  <div>
                    <label
                      htmlFor="booking-phone"
                      className="block text-xs font-semibold uppercase tracking-wider mb-1"
                    >
                      Teléfono / WhatsApp (Opcional)
                    </label>
                    <div className="relative">
                      <input
                        id="booking-phone"
                        type="tel"
                        disabled={submitting}
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="+54 9 11 9876-5432"
                        className={`w-full py-3 pl-3 pr-10 rounded-xl border text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 ${
                          isDark
                            ? "bg-slate-800 border-slate-700 text-white placeholder:text-slate-400"
                            : "bg-white border-slate-300 text-slate-900 placeholder:text-slate-500"
                        }`}
                      />
                      <Phone
                        aria-hidden="true"
                        className={`w-4 h-4 absolute right-3.5 top-3.5 pointer-events-none ${
                          isDark ? "text-slate-300" : "text-slate-500"
                        }`}
                      />
                      {process.env.NEXT_PUBLIC_WHATSAPP_AUTOMATION_ENABLED === "true" &&
                        customerPhone.trim() && (
                          <label className="mt-2 flex items-start gap-2 text-sm">
                            <input
                              type="checkbox"
                              checked={whatsappOptIn}
                              onChange={(event) => setWhatsappOptIn(event.target.checked)}
                              className="mt-1"
                            />
                            Quiero recibir la confirmación y el recordatorio de este turno por
                            WhatsApp.
                          </label>
                        )}
                    </div>
                  </div>
                </div>
              )}
              <label className="block space-y-1 text-sm">
                <span className="font-semibold">Medio de pago previsto</span>
                <select
                  value={expectedPaymentMethod}
                  onChange={(event) => setExpectedPaymentMethod(event.target.value)}
                  disabled={submitting}
                  className={`w-full rounded-xl border p-3 transition focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 ${
                    isDark
                      ? "border-slate-700 bg-slate-800 text-white"
                      : "border-slate-300 bg-white text-slate-900"
                  }`}
                >
                  {salonPaymentMethods.map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <span className={`block text-xs ${isDark ? "text-slate-300" : "text-slate-600"}`}>
                  El pago se realiza en el local. Podés elegir otro medio al abonar.
                </span>
              </label>
              {profile && (
                <RewardCatalog
                  key={`${profile.id}/${user?.uid}/${rewardAttempt}`}
                  businessId={profile.id}
                  token={isCustomer && token ? token : undefined}
                  value={chosenReward}
                  onChange={(reward) =>
                    setSelectedOffer(
                      reward && user ? { accountId: user.uid, businessId, reward } : null,
                    )
                  }
                />
              )}
              {!authLoading && !isCustomer && (
                <p className={`text-sm ${isDark ? "text-slate-300" : "text-slate-700"}`}>
                  Iniciá sesión con una cuenta de cliente para confirmar.
                </p>
              )}
              <div className="pt-6 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handlePrevStep}
                  className={secondaryButtonClass}
                >
                  <ArrowLeft aria-hidden="true" className="w-4 h-4" />
                  Volver
                </button>
                <button
                  type="button"
                  disabled={authLoading || submitting}
                  onClick={isCustomer ? handleConfirm : handleLogin}
                  style={authLoading || submitting ? undefined : accentStyle}
                  className={primaryButtonClass}
                >
                  {submitting
                    ? "Confirmando…"
                    : authLoading
                      ? "Comprobando sesión…"
                      : isCustomer
                        ? "Confirmar Mi Turno"
                        : "Iniciar sesión"}
                  <Check aria-hidden="true" className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
