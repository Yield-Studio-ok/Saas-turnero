"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch } from "@/lib/api";
import { auth } from "@/lib/firebase";
import { sendPasswordResetEmail } from "firebase/auth";
import { Users, Plus, Mail, Phone, Clock, Sparkles, AlertCircle, Scissors } from "lucide-react";
import { ConfirmDeleteModal } from "@/components/ui/confirm-delete-modal";

interface EmployeeServiceEntry {
  id: string;
  serviceId: string;
  customDuration: number | null;
  customPrice: number | null;
  isActive: boolean;
}

interface ServiceSummary {
  id: string;
  name: string;
  duration: number;
  price: number;
  employeeServices?: { employeeId: string; isActive: boolean }[];
}

interface EmpleadoItem {
  id: string;
  nombre: string;
  email: string;
  telefono: string;
  isClockedIn: boolean;
  employeeServices: EmployeeServiceEntry[];
}

interface EmployeeEntry {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  shifts: { id: string }[];
  employeeServices?: EmployeeServiceEntry[];
}

interface ServiceAssignmentDraft {
  serviceId: string;
  name: string;
  baseDuration: number;
  basePrice: number;
  isActive: boolean;
  hadAssignment: boolean;
  otherActiveCount: number;
  customDuration: string;
  customPrice: string;
}

export default function EmpleadosPage() {
  const { user, token, loading } = useAuth();

  if (loading) return null;
  if (!user?.tenantId || !token) {
    return <p role="alert">Inicia sesión en un negocio para consultar su equipo.</p>;
  }

  return <Empleados key={user.tenantId} businessId={user.tenantId} token={token} />;
}

function Empleados({ businessId, token }: { businessId: string; token: string }) {
  const [empleados, setEmpleados] = useState<EmpleadoItem[] | null>(null);
  const [servicios, setServicios] = useState<ServiceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [readError, setReadError] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState({ nombre: "", email: "", telefono: "" });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [servicesModalEmployee, setServicesModalEmployee] = useState<EmpleadoItem | null>(null);
  const [serviceDrafts, setServiceDrafts] = useState<ServiceAssignmentDraft[]>([]);
  const [savingServices, setSavingServices] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<EmpleadoItem | null>(null);
  const [notification, setNotification] = useState<{ message: string; error?: boolean } | null>(
    null,
  );
  const notificationTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const readRequest = useRef<AbortController | null>(null);
  const writing = useRef(false);

  const triggerNotification = (message: string, error = false) => {
    clearTimeout(notificationTimer.current);
    setNotification({ message, error });
    notificationTimer.current = setTimeout(() => setNotification(null), error ? 6000 : 3000);
  };

  const loadEmpleados = useCallback(async () => {
    readRequest.current?.abort();
    const request = new AbortController();
    readRequest.current = request;
    setLoading(true);

    try {
      const [employeesData, servicesData] = await Promise.all([
        apiFetch<EmployeeEntry[]>(
          `/employees/manage?businessId=${encodeURIComponent(businessId)}`,
          {
            token,
            signal: request.signal,
            cache: "no-store",
          },
        ),
        apiFetch<ServiceSummary[]>(`/services?businessId=${encodeURIComponent(businessId)}`, {
          token,
          signal: request.signal,
          cache: "no-store",
        }).catch(() => []),
      ]);
      if (request.signal.aborted) return;
      if (!Array.isArray(employeesData)) throw new Error("Invalid employee list");

      setEmpleados(
        employeesData.map((employee) => ({
          id: employee.id,
          nombre: employee.name,
          email: employee.email ?? "",
          telefono: employee.phone ?? "",
          isClockedIn: employee.shifts.length > 0,
          employeeServices: employee.employeeServices ?? [],
        })),
      );
      if (Array.isArray(servicesData)) setServicios(servicesData);
      setReadError(false);
    } catch {
      if (!request.signal.aborted) setReadError(true);
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }, [businessId, token]);

  useEffect(() => {
    void loadEmpleados();
    return () => {
      readRequest.current?.abort();
      clearTimeout(notificationTimer.current);
    };
  }, [loadEmpleados]);

  const runMutation = async (action: () => Promise<void>, errorMessage: string) => {
    if (writing.current) return;
    writing.current = true;
    try {
      await action();
      await loadEmpleados();
    } catch (error) {
      const detail = error instanceof Error ? error.message : "";
      triggerNotification(detail ? `${errorMessage} ${detail}` : errorMessage, true);
    } finally {
      writing.current = false;
    }
  };

  const handleOpenModal = (empleado?: EmpleadoItem) => {
    if (empleado) {
      setFormData({
        nombre: empleado.nombre,
        email: empleado.email,
        telefono: empleado.telefono,
      });
      setEditingId(empleado.id);
    } else {
      setFormData({ nombre: "", email: "", telefono: "" });
      setEditingId(null);
    }
    setShowModal(true);
  };

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    void runMutation(async () => {
      await apiFetch(editingId ? `/employees/${editingId}` : "/employees", {
        method: editingId ? "PATCH" : "POST",
        token,
        body: JSON.stringify({
          name: formData.nombre,
          email: formData.email.trim(),
          phone: formData.telefono.trim(),
          ...(editingId ? {} : { businessId }),
        }),
      });
      triggerNotification(
        editingId ? "Empleado actualizado con éxito." : "Empleado añadido al equipo.",
      );
      setShowModal(false);
    }, "No se pudo guardar el empleado.");
  };

  const handleConfirmDelete = () => {
    if (!itemToDelete) return;

    const { id, nombre } = itemToDelete;
    void runMutation(async () => {
      await apiFetch(`/employees/${id}`, { method: "DELETE", token });
      triggerNotification(`Empleado "${nombre}" eliminado.`);
      setItemToDelete(null);
    }, "No se pudo eliminar el empleado.");
  };

  const handleInvite = (id: string) => {
    void runMutation(async () => {
      const { email } = await apiFetch<{ email: string }>(`/employees/${id}/invite`, {
        method: "POST",
        token,
      });
      await sendPasswordResetEmail(auth, email, {
        url: new URL("/login?employee=1", window.location.origin).href,
      });
      triggerNotification(`Invitación enviada a ${email}.`);
    }, "No se pudo enviar la invitación.");
  };

  const handleToggleShift = (id: string) => {
    void runMutation(async () => {
      await apiFetch(`/employees/${id}/shift`, { method: "POST", token });
      triggerNotification("Estado de fichaje actualizado.");
    }, "No se pudo actualizar el estado de fichaje.");
  };

  const handleOpenServicesModal = (empleado: EmpleadoItem) => {
    const byService = new Map(empleado.employeeServices.map((es) => [es.serviceId, es]));
    setServiceDrafts(
      servicios.map((service) => {
        const existing = byService.get(service.id);
        const otherActiveCount = (service.employeeServices ?? []).filter(
          (es) => es.isActive && es.employeeId !== empleado.id,
        ).length;
        return {
          serviceId: service.id,
          name: service.name,
          baseDuration: service.duration,
          basePrice: service.price,
          isActive: Boolean(existing?.isActive),
          hadAssignment: Boolean(existing),
          otherActiveCount,
          customDuration: existing?.customDuration != null ? String(existing.customDuration) : "",
          customPrice: existing?.customPrice != null ? String(existing.customPrice) : "",
        };
      }),
    );
    setServicesModalEmployee(empleado);
  };

  const handleSaveServices = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!servicesModalEmployee || savingServices) return;

    const assignments: {
      serviceId: string;
      isActive: boolean;
      customDuration: number | null;
      customPrice: number | null;
    }[] = [];

    for (const draft of serviceDrafts) {
      if (!draft.isActive && !draft.hadAssignment) continue;
      let customDuration: number | null = null;
      if (draft.customDuration.trim() !== "") {
        const parsed = Number(draft.customDuration);
        if (!Number.isInteger(parsed) || parsed < 5 || parsed > 720) {
          triggerNotification(
            `La duración personalizada de "${draft.name}" debe ser un entero entre 5 y 720 minutos.`,
            true,
          );
          return;
        }
        customDuration = parsed;
      }
      let customPrice: number | null = null;
      if (draft.customPrice.trim() !== "") {
        const parsed = Number(draft.customPrice);
        if (!Number.isFinite(parsed) || parsed < 0) {
          triggerNotification(
            `El precio personalizado de "${draft.name}" debe ser mayor o igual a 0.`,
            true,
          );
          return;
        }
        customPrice = parsed;
      }
      assignments.push({
        serviceId: draft.serviceId,
        isActive: draft.isActive,
        customDuration,
        customPrice,
      });
    }

    setSavingServices(true);
    try {
      await apiFetch(`/employees/${encodeURIComponent(servicesModalEmployee.id)}/services`, {
        method: "PUT",
        token,
        body: JSON.stringify({ assignments }),
      });
      await loadEmpleados();
      triggerNotification(`Servicios de "${servicesModalEmployee.nombre}" actualizados.`);
      setServicesModalEmployee(null);
    } catch (error) {
      const detail = error instanceof Error ? error.message : "";
      triggerNotification(
        detail
          ? `No se pudieron guardar los servicios. ${detail}`
          : "No se pudieron guardar los servicios.",
        true,
      );
    } finally {
      setSavingServices(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Toast Notification */}
      {notification && (
        <div
          role={notification.error ? "alert" : "status"}
          className="fixed top-4 left-4 right-4 sm:left-auto sm:top-6 sm:right-6 sm:max-w-md z-[60] bg-slate-900 text-white px-4 py-3 rounded-xl shadow-xl flex items-center gap-2 text-sm border border-slate-700 animate-in fade-in slide-in-from-top-4"
        >
          {notification.error ? (
            <AlertCircle className="w-4 h-4 text-rose-400" />
          ) : (
            <Sparkles className="w-4 h-4 text-emerald-400" />
          )}
          <span>{notification.message}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Gestión de Empleados</h2>
          <p className="text-slate-500 text-sm mt-0.5">
            Administrá tu equipo e invitá a cada persona con su correo.
          </p>
        </div>
        <button
          onClick={() => handleOpenModal()}
          className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-medium px-4 py-2.5 rounded-xl shadow-sm shadow-blue-600/20 transition-all text-sm cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Agregar Empleado</span>
        </button>
      </div>

      {readError && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="h-4 w-4" />
          <p>No se pudo cargar el equipo de trabajo.</p>
          <button
            type="button"
            onClick={() => void loadEmpleados()}
            disabled={loading}
            className="font-semibold underline disabled:opacity-50"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        {loading && empleados === null ? (
          <div className="p-12 text-center text-slate-400">
            <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm">Cargando equipo de trabajo...</p>
          </div>
        ) : empleados === null ? null : empleados.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            <Users className="w-12 h-12 mx-auto stroke-1 text-slate-300 mb-3" />
            <p className="font-medium text-slate-600">No hay empleados registrados</p>
            <p className="text-sm text-slate-400 mt-1">
              Agregá a tus profesionales para poder invitarlos al equipo.
            </p>
          </div>
        ) : (
          <div
            className="overflow-x-auto"
            tabIndex={0}
            role="region"
            aria-label="Lista de empleados"
          >
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50/75">
                <tr>
                  <th className="px-6 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Profesional
                  </th>
                  <th className="px-6 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Correo de acceso
                  </th>
                  <th className="px-6 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Teléfono
                  </th>
                  <th className="px-6 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Servicios
                  </th>
                  <th className="px-6 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Fichaje
                  </th>
                  <th className="px-6 py-3.5 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {empleados.map((empleado) => (
                  <tr key={empleado.id} className="hover:bg-slate-50/60 transition">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold text-xs uppercase">
                          {empleado.nombre.slice(0, 2)}
                        </div>
                        <span className="text-sm font-semibold text-slate-900">
                          {empleado.nombre}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600">
                      {empleado.email ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium">
                          <Mail className="w-3.5 h-3.5 text-slate-500" />
                          {empleado.email}
                        </span>
                      ) : (
                        <span className="text-xs text-amber-600 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                          Sin correo asignado
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600">
                      {empleado.telefono ? (
                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                          <Phone className="w-3.5 h-3.5 text-slate-400" />
                          {empleado.telefono}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">-</span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm">
                      {(() => {
                        const activeCount = empleado.employeeServices.filter(
                          (es) => es.isActive,
                        ).length;
                        return (
                          <button
                            type="button"
                            onClick={() => handleOpenServicesModal(empleado)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
                              activeCount > 0
                                ? "bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100"
                                : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                            }`}
                          >
                            <Scissors className="w-3.5 h-3.5" />
                            <span>
                              {activeCount > 0
                                ? `${activeCount} ${activeCount === 1 ? "servicio" : "servicios"}`
                                : "Configurar"}
                            </span>
                          </button>
                        );
                      })()}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm">
                      <button
                        onClick={() => handleToggleShift(empleado.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                          empleado.isClockedIn
                            ? "bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                            : "bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>{empleado.isClockedIn ? "Fichar Salida" : "Fichar Entrada"}</span>
                      </button>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm">
                      {empleado.email && (
                        <button
                          type="button"
                          onClick={() => handleInvite(empleado.id)}
                          className="mr-4 font-medium text-blue-600 hover:text-blue-800 cursor-pointer"
                        >
                          Enviar invitación
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleOpenServicesModal(empleado)}
                        className="text-slate-700 hover:text-blue-700 font-medium mr-4 transition cursor-pointer"
                      >
                        Servicios
                      </button>
                      <button
                        onClick={() => handleOpenModal(empleado)}
                        className="text-blue-600 hover:text-blue-800 font-medium mr-4 transition cursor-pointer"
                      >
                        Editar
                      </button>
                      <button
                        onClick={() => setItemToDelete(empleado)}
                        className="text-rose-600 hover:text-rose-800 font-medium transition cursor-pointer"
                      >
                        Eliminar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Confirmar Borrado */}
      <ConfirmDeleteModal
        isOpen={Boolean(itemToDelete)}
        title={`¿Eliminar a "${itemToDelete?.nombre}"?`}
        description="Esta acción removerá al empleado de tu equipo y eliminará sus accesos al portal del empleado."
        confirmText="Eliminar"
        cancelText="Cancelar"
        isDestructive={true}
        onConfirm={handleConfirmDelete}
        onCancel={() => setItemToDelete(null)}
      />

      {/* Modal Servicios por Profesional */}
      {servicesModalEmployee && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 max-w-2xl w-full shadow-2xl border border-slate-100 max-h-[85vh] flex flex-col">
            <div className="mb-4">
              <h3 className="text-lg font-bold text-slate-900">
                Servicios de {servicesModalEmployee.nombre}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Marcá qué servicios realiza este profesional y, si corresponde, definí una duración
                o precio distintos a los del catálogo base. Si un servicio no tiene ningún
                profesional asignado, sigue disponible para todo el equipo con sus valores base.
              </p>
            </div>

            <form onSubmit={handleSaveServices} className="flex-1 flex flex-col min-h-0 space-y-4">
              <div className="overflow-y-auto space-y-3 pr-1">
                {serviceDrafts.length === 0 ? (
                  <p className="text-sm text-slate-500 py-6 text-center">
                    Todavía no hay servicios cargados en el catálogo.
                  </p>
                ) : (
                  serviceDrafts.map((draft, index) => (
                    <div
                      key={draft.serviceId}
                      className={`rounded-xl border p-3.5 transition ${
                        draft.isActive
                          ? "border-blue-200 bg-blue-50/40"
                          : "border-slate-200 bg-slate-50/40"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex items-center gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={draft.isActive}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setServiceDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === index ? { ...item, isActive: checked } : item,
                                ),
                              );
                            }}
                            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                          <span className="text-sm font-semibold text-slate-900">{draft.name}</span>
                        </label>
                        <span className="text-xs text-slate-500">
                          Base: {draft.baseDuration} min · $
                          {draft.basePrice.toLocaleString("es-AR")}
                        </span>
                      </div>

                      {!draft.isActive && (
                        <p className="text-[11px] text-slate-500 mt-1.5 pl-6">
                          {draft.otherActiveCount > 0
                            ? "Restringido a otros profesionales habilitados."
                            : "Sin asignación exclusiva: disponible para todo el equipo con valores base."}
                        </p>
                      )}

                      {draft.isActive && (
                        <div className="mt-3 pl-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">
                              Duración personalizada (min)
                            </label>
                            <input
                              type="number"
                              min={5}
                              max={720}
                              step={5}
                              placeholder={`${draft.baseDuration} (usa base)`}
                              value={draft.customDuration}
                              onChange={(e) => {
                                const value = e.target.value;
                                setServiceDrafts((prev) =>
                                  prev.map((item, i) =>
                                    i === index ? { ...item, customDuration: value } : item,
                                  ),
                                );
                              }}
                              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">
                              Precio personalizado ($)
                            </label>
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              placeholder={`${draft.basePrice} (usa base)`}
                              value={draft.customPrice}
                              onChange={(e) => {
                                const value = e.target.value;
                                setServiceDrafts((prev) =>
                                  prev.map((item, i) =>
                                    i === index ? { ...item, customPrice: value } : item,
                                  ),
                                );
                              }}
                              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingServices}
                  onClick={() => setServicesModalEmployee(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-sm font-medium transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingServices || serviceDrafts.length === 0}
                  className="px-5 py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 disabled:opacity-50 text-sm font-semibold transition shadow-sm shadow-blue-600/20 cursor-pointer"
                >
                  {savingServices ? "Guardando..." : "Guardar servicios"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Empleado */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-4 sm:p-6 max-w-md w-full max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain shadow-2xl border border-slate-100 animate-in fade-in zoom-in-95 duration-150">
            <h3 className="text-lg font-bold text-slate-900 mb-4">
              {editingId ? "Editar Empleado" : "Nuevo Empleado"}
            </h3>
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">Nombre Completo</label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Juan Pérez"
                  value={formData.nombre}
                  onChange={(e) => setFormData({ ...formData, nombre: e.target.value })}
                  className="mt-1 block w-full rounded-xl border-slate-200 shadow-sm focus:border-blue-500 focus:ring-blue-500 border p-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">Correo de acceso</label>
                <div className="relative mt-1">
                  <Mail className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
                  <input
                    type="email"
                    required
                    placeholder="empleado@ejemplo.com"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="block w-full pl-9 rounded-xl border-slate-200 shadow-sm focus:border-blue-500 focus:ring-blue-500 border p-2.5 text-sm"
                  />
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  El empleado puede usar Google o configurar su contraseña desde el correo de
                  invitación.
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Teléfono (opcional)
                </label>
                <div className="relative mt-1">
                  <Phone className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
                  <input
                    type="text"
                    placeholder="+54 9 11 1234-5678"
                    value={formData.telefono}
                    onChange={(e) => setFormData({ ...formData, telefono: e.target.value })}
                    className="block w-full pl-9 rounded-xl border-slate-200 shadow-sm focus:border-blue-500 focus:ring-blue-500 border p-2.5 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 mt-6 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-sm font-medium transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 text-sm font-semibold transition shadow-sm shadow-blue-600/20 cursor-pointer"
                >
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
