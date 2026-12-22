"use client";

import { useState, useEffect, useRef } from "react";
import { RewardCatalog, type Reward } from "@/components/rewards/reward-program";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { bookingThemeForDisplay, type BookingTheme } from "@/lib/business-branding";
import {
  Calendar,
  Clock,
  User,
  Scissors,
  Check,
  ChevronRight,
  ArrowLeft,
  Sparkles,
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
  const chosenService = services.find((s) => s.id === selectedService);
  const eligibleEmployees = chosenService
    ? employees.filter((emp) => resolveServiceOffer(chosenService, emp.id).allowed)
    : employees;
  const chosenEmployee = eligibleEmployees.find((e) => e.id === selectedEmployee);
  const effectiveOffer = resolveServiceOffer(chosenService, selectedEmployee);

  const stepsList = [
    { num: 1, label: "Servicio" },
    { num: 2, label: "Profesional" },
    { num: 3, label: "Fecha y Hora" },
    { num: 4, label: "Confirmación" },
  ];

  return (
    <div
      className={`min-h-screen py-8 px-4 transition-colors duration-300 ${
        isDark ? "bg-slate-950 text-slate-100" : "bg-slate-100 text-slate-900"
      }`}
    >
      <div className="max-w-2xl mx-auto">
        {/* HERO CARD CON BANNER Y LOGOTIPO PERSONALIZADO */}
        <div
          className={`rounded-3xl overflow-hidden shadow-lg border mb-6 transition ${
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
          <div className="p-6 pt-0 relative flex flex-col sm:flex-row items-center sm:items-end gap-5">
            <div className="relative -mt-14 z-10 shrink-0">
              <img
                src={theme.logoUrl}
                alt="Logo del negocio"
                className="w-24 h-24 rounded-2xl object-cover border-4 border-white shadow-xl bg-white"
              />
            </div>
            <div className="flex-1 text-center sm:text-left pt-2 sm:pt-4">
              <div className="flex items-center justify-center sm:justify-start gap-2">
                <h1 className="text-2xl font-extrabold tracking-tight">
                  {profile?.name ?? "Reservar turno"}
                </h1>
                <span className="p-1 rounded-full bg-blue-500/10 text-blue-500">
                  <Sparkles className="w-4 h-4" />
                </span>
              </div>
              <p
                className={`text-sm mt-1 max-w-md ${isDark ? "text-slate-400" : "text-slate-600"}`}
              >
                {theme.slogan || "Agenda tu cita online en simples pasos y sin esperas."}
              </p>
            </div>
          </div>

          {/* WIDGET DE PASOS */}
          <div
            className={`px-6 py-3 border-t flex items-center justify-between overflow-x-auto text-xs font-semibold ${
              isDark ? "border-slate-800 bg-slate-900/50" : "border-slate-100 bg-slate-50/50"
            }`}
          >
            {stepsList.map((st) => (
              <div key={st.num} className="flex items-center gap-2">
                <span
                  style={{
                    backgroundColor: step >= st.num ? theme.primaryColor : undefined,
                  }}
                  className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] transition ${
                    step >= st.num
                      ? "text-white font-bold shadow-xs"
                      : isDark
                        ? "bg-slate-800 text-slate-400"
                        : "bg-slate-200 text-slate-500"
                  }`}
                >
                  {step > st.num ? <Check className="w-3.5 h-3.5" /> : st.num}
                </span>
                <span
                  className={`${
                    step === st.num
                      ? isDark
                        ? "text-white font-bold"
                        : "text-slate-900 font-bold"
                      : isDark
                        ? "text-slate-400"
                        : "text-slate-500"
                  }`}
                >
                  {st.label}
                </span>
                {st.num < 4 && (
                  <ChevronRight
                    className={`w-4 h-4 mx-1 ${isDark ? "text-slate-700" : "text-slate-300"}`}
                  />
                )}
              </div>
            ))}
          </div>
        </div>

        {/* CONTENEDOR PRINCIPAL DEL PASO */}
        <div
          className={`rounded-3xl p-6 sm:p-8 shadow-sm border transition ${
            isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200"
          }`}
        >
          {bookingError && (
            <p role="alert" className="mb-4 text-sm text-rose-600">
              {bookingError}
            </p>
          )}
          {confirmedId && (
            <div role="status" className="space-y-3">
              <h2 className="text-xl font-bold">¡Tu turno está confirmado!</h2>
              <p>
                {chosenService?.name} con {chosenEmployee?.name} el {selectedDate} a las{" "}
                {selectedTime?.startTime} hs.
              </p>
              <p className="text-sm">Código de reserva: {confirmedId}</p>
              {chosenReward && (
                <p>
                  Beneficio reservado: {chosenReward.name} · {chosenReward.cost} puntos
                </p>
              )}
              <Link
                className="text-sm underline"
                href={`/review?businessId=${encodeURIComponent(businessId)}&appointmentId=${encodeURIComponent(confirmedId)}`}
              >
                Reseñar este turno después de la visita
              </Link>
            </div>
          )}
          {profileError && (
            <div role="alert" className="space-y-3">
              <p>No pudimos cargar los datos del local.</p>
              <button
                type="button"
                className="underline"
                onClick={() => setProfileAttempt((attempt) => attempt + 1)}
              >
                Reintentar
              </button>
            </div>
          )}
          {!profile && !profileError && <p role="status">Cargando el local…</p>}
          {/* PASO 1: SELECCIONAR SERVICIO */}
          {profile && step === 1 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 mb-2">
                <Scissors className="w-5 h-5" style={{ color: theme.primaryColor }} />
                <h2 className="text-xl font-bold">1. Selecciona un Servicio</h2>
              </div>
              <p className={`text-sm ${isDark ? "text-slate-400" : "text-slate-500"} mb-4`}>
                Elige el tratamiento o corte que deseas realizarte:
              </p>

              <div className="space-y-3">
                {services.length === 0 && <p>Este local aún no ofrece servicios para reservar.</p>}
                {services.map((srv) => {
                  const isSelected = selectedService === srv.id;
                  return (
                    <div
                      key={srv.id}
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
                        borderColor: isSelected ? theme.primaryColor : undefined,
                      }}
                      className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex items-center justify-between ${
                        isSelected
                          ? isDark
                            ? "bg-slate-800/80 shadow-md scale-[1.01]"
                            : "bg-blue-50/40 shadow-md scale-[1.01]"
                          : isDark
                            ? "border-slate-800 hover:border-slate-700 bg-slate-900/50"
                            : "border-slate-200 hover:border-slate-300 bg-white"
                      }`}
                    >
                      <div className="space-y-1">
                        <h3 className="font-bold text-base">{srv.name}</h3>
                        {srv.description && (
                          <p
                            className={`text-xs line-clamp-1 ${
                              isDark ? "text-slate-400" : "text-slate-500"
                            }`}
                          >
                            {srv.description}
                          </p>
                        )}
                        <div className="flex items-center gap-3 pt-1 text-xs">
                          <span className="flex items-center gap-1 font-medium">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            {srv.duration} min
                          </span>
                        </div>
                      </div>

                      <div className="text-right">
                        <span className="text-lg font-black tracking-tight block">
                          ${srv.price.toLocaleString("es-AR")}
                        </span>
                        <div
                          style={{
                            backgroundColor: isSelected ? theme.primaryColor : undefined,
                          }}
                          className={`w-5 h-5 rounded-full border ml-auto mt-1 flex items-center justify-center transition ${
                            isSelected
                              ? "text-white border-transparent"
                              : isDark
                                ? "border-slate-700"
                                : "border-slate-300"
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3" />}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-6 flex justify-end">
                <button
                  disabled={!selectedService}
                  onClick={handleNextStep}
                  style={{ backgroundColor: selectedService ? theme.primaryColor : undefined }}
                  className="px-6 py-3 text-white rounded-xl font-bold shadow-md transition disabled:bg-slate-300 disabled:cursor-not-allowed cursor-pointer flex items-center gap-2"
                >
                  Continuar
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* PASO 2: SELECCIONAR PROFESIONAL */}
          {step === 2 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 mb-2">
                <User className="w-5 h-5" style={{ color: theme.primaryColor }} />
                <h2 className="text-xl font-bold">2. Elige a tu Profesional</h2>
              </div>
              <p className={`text-sm ${isDark ? "text-slate-400" : "text-slate-500"} mb-4`}>
                Selecciona con quién deseas atenderte:
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {eligibleEmployees.length === 0 && (
                  <p>No hay profesionales habilitados para este servicio.</p>
                )}
                {eligibleEmployees.map((emp) => {
                  const isSelected = selectedEmployee === emp.id;
                  const offer = resolveServiceOffer(chosenService, emp.id);
                  return (
                    <div
                      key={emp.id}
                      onClick={() => {
                        setSelectedEmployee(emp.id);
                        setSelectedTime(null);
                        setBookingError("");
                      }}
                      style={{
                        borderColor: isSelected ? theme.primaryColor : undefined,
                      }}
                      className={`p-4 rounded-2xl border-2 transition cursor-pointer flex items-center gap-3.5 ${
                        isSelected
                          ? isDark
                            ? "bg-slate-800/80 shadow-md"
                            : "bg-blue-50/40 shadow-md"
                          : isDark
                            ? "border-slate-800 hover:border-slate-700"
                            : "border-slate-200 hover:border-slate-300"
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
                      <div className="flex-1 min-w-0">
                        <h3 className="font-bold text-sm truncate">{emp.name}</h3>
                        <p
                          className={`text-xs truncate ${
                            isDark ? "text-slate-400" : "text-slate-500"
                          }`}
                        >
                          {emp.role || "Especialista"}
                        </p>
                        {chosenService && (
                          <p className="text-xs font-semibold mt-1">
                            {offer.duration} min · ${offer.price.toLocaleString("es-AR")}
                          </p>
                        )}
                      </div>
                      <div
                        style={{
                          backgroundColor: isSelected ? theme.primaryColor : undefined,
                        }}
                        className={`w-5 h-5 rounded-full border flex items-center justify-center transition shrink-0 ${
                          isSelected
                            ? "text-white border-transparent"
                            : isDark
                              ? "border-slate-700"
                              : "border-slate-300"
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" />}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-6 flex justify-between">
                <button
                  onClick={handlePrevStep}
                  className={`px-5 py-2.5 rounded-xl text-sm font-semibold border flex items-center gap-2 cursor-pointer ${
                    isDark
                      ? "border-slate-700 text-slate-300 hover:bg-slate-800"
                      : "border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <ArrowLeft className="w-4 h-4" />
                  Volver
                </button>
                <button
                  disabled={!selectedEmployee}
                  onClick={handleNextStep}
                  style={{ backgroundColor: selectedEmployee ? theme.primaryColor : undefined }}
                  className="px-6 py-2.5 text-white rounded-xl font-bold shadow-md transition disabled:bg-slate-300 disabled:cursor-not-allowed cursor-pointer flex items-center gap-2"
                >
                  Continuar
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* PASO 3: SELECCIONAR FECHA Y HORA */}
          {step === 3 && (
            <div className="space-y-5">
              <div className="flex items-center gap-2 mb-2">
                <Calendar className="w-5 h-5" style={{ color: theme.primaryColor }} />
                <h2 className="text-xl font-bold">3. Elige Fecha y Horario</h2>
              </div>

              <div>
                <label
                  htmlFor="booking-date"
                  className="block text-xs font-semibold uppercase tracking-wider mb-2"
                >
                  Selecciona el día
                </label>
                <input
                  id="booking-date"
                  type="date"
                  value={selectedDate}
                  min={new Date().toISOString().split("T")[0]}
                  onChange={(e) => {
                    setSelectedDate(e.target.value);
                    setSelectedTime(null);
                    setAvailableSlots([]);
                    setBookingError("");
                    resumeTime.current = null;
                  }}
                  className={`w-full p-3 rounded-xl border text-sm font-medium transition focus:outline-none ${
                    isDark
                      ? "bg-slate-800 border-slate-700 text-white"
                      : "bg-white border-slate-300 text-slate-900"
                  }`}
                />
              </div>

              {selectedDate && (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider mb-2.5">
                    Horarios Disponibles para {selectedDate}
                  </label>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 max-h-56 overflow-y-auto p-1">
                    {slotsLoading ? (
                      <p role="status" className="col-span-full text-sm">
                        Consultando horarios…
                      </p>
                    ) : slotsError ? (
                      <div role="alert" className="col-span-full text-sm">
                        <p>No pudimos consultar los horarios.</p>
                        <button
                          type="button"
                          className="underline"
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
                            onClick={() => {
                              setSelectedTime(slot);
                              setBookingError("");
                            }}
                            style={{
                              backgroundColor: isSlotSelected ? theme.primaryColor : undefined,
                            }}
                            className={`py-2 px-3 rounded-xl text-xs font-bold border transition text-center cursor-pointer ${
                              isSlotSelected
                                ? "text-white border-transparent shadow-xs"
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
                      <p className="col-span-3 text-sm text-slate-400 py-3">
                        No hay turnos disponibles para este día. Prueba con otra fecha.
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="pt-6 flex justify-between">
                <button
                  onClick={handlePrevStep}
                  className={`px-5 py-2.5 rounded-xl text-sm font-semibold border flex items-center gap-2 cursor-pointer ${
                    isDark
                      ? "border-slate-700 text-slate-300 hover:bg-slate-800"
                      : "border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <ArrowLeft className="w-4 h-4" />
                  Volver
                </button>
                <button
                  disabled={!selectedDate || !selectedTime || slotsLoading || slotsError}
                  onClick={handleNextStep}
                  style={{
                    backgroundColor: selectedDate && selectedTime ? theme.primaryColor : undefined,
                  }}
                  className="px-6 py-2.5 text-white rounded-xl font-bold shadow-md transition disabled:bg-slate-300 disabled:cursor-not-allowed cursor-pointer flex items-center gap-2"
                >
                  Continuar
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* PASO 4: DATOS DEL CLIENTE Y CONFIRMACIÓN */}
          {step === 4 && !confirmedId && (
            <div className="space-y-6">
              <div className="flex items-center gap-2 mb-2">
                <User className="w-5 h-5" style={{ color: theme.primaryColor }} />
                <h2 className="text-xl font-bold">4. Confirma tus Datos</h2>
              </div>

              {/* Resumen del Turno */}
              <div
                className={`p-4 rounded-2xl border space-y-2 text-sm ${
                  isDark ? "bg-slate-800/60 border-slate-700" : "bg-slate-50 border-slate-200"
                }`}
              >
                <div className="flex justify-between">
                  <span className={isDark ? "text-slate-400" : "text-slate-500"}>Servicio:</span>
                  <span className="font-bold">{chosenService?.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className={isDark ? "text-slate-400" : "text-slate-500"}>
                    Especialista:
                  </span>
                  <span className="font-bold">{chosenEmployee?.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className={isDark ? "text-slate-400" : "text-slate-500"}>
                    Fecha y Hora:
                  </span>
                  <span className="font-bold">
                    {selectedDate} a las {selectedTime?.startTime} hs
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className={isDark ? "text-slate-400" : "text-slate-500"}>Duración:</span>
                  <span className="font-bold">{effectiveOffer.duration} min</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-dashed border-slate-300 dark:border-slate-700">
                  <span className="font-bold">Total a abonar:</span>
                  <span className="font-black text-base" style={{ color: theme.primaryColor }}>
                    ${effectiveOffer.price.toLocaleString("es-AR")}
                  </span>
                </div>
              </div>

              {isCustomer && (
                <div className="space-y-3">
                  <p className="text-sm">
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
                        className={`w-full p-3 rounded-xl border text-sm font-medium transition focus:outline-none ${
                          isDark
                            ? "bg-slate-800 border-slate-700 text-white"
                            : "bg-white border-slate-300 text-slate-900"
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
                      <Phone className="w-4 h-4 absolute right-3.5 top-3.5 text-slate-400 pointer-events-none" />
                    </div>
                  </div>
                </div>
              )}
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
                <p className="text-sm">Iniciá sesión con una cuenta de cliente para confirmar.</p>
              )}
              <div className="pt-6 flex justify-between">
                <button
                  disabled={submitting}
                  onClick={handlePrevStep}
                  className={`px-5 py-2.5 rounded-xl text-sm font-semibold border flex items-center gap-2 cursor-pointer ${
                    isDark
                      ? "border-slate-700 text-slate-300 hover:bg-slate-800"
                      : "border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <ArrowLeft className="w-4 h-4" />
                  Volver
                </button>
                <button
                  disabled={authLoading || submitting}
                  onClick={isCustomer ? handleConfirm : handleLogin}
                  style={{
                    backgroundColor: authLoading || submitting ? undefined : theme.primaryColor,
                  }}
                  className="px-6 py-2.5 text-white rounded-xl font-bold shadow-md transition disabled:bg-slate-300 disabled:cursor-not-allowed cursor-pointer flex items-center gap-2"
                >
                  {submitting
                    ? "Confirmando…"
                    : authLoading
                      ? "Comprobando sesión…"
                      : isCustomer
                        ? "Confirmar Mi Turno"
                        : "Iniciar sesión"}
                  <Check className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
