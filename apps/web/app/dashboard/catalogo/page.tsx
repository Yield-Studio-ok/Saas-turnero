"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { ConfirmDeleteModal } from "@/components/ui/confirm-delete-modal";
import {
  RotateCcw,
  Trash2,
  Package,
  Scissors,
  Plus,
  Sparkles,
  Inbox,
  AlertCircle,
  Tag,
  Clock,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch } from "@/lib/api";

interface ServicioItem {
  id: string;
  nombre: string;
  duracion: number;
  precio: number;
}

interface ProductoItem {
  id: string;
  nombre: string;
  stock: number;
  precio: number;
}

interface PapeleraItem {
  id: string;
  nombre: string;
  tipo: "servicio" | "producto";
  precio: number;
  deletedAt: string;
}

interface CatalogEntry {
  id: string;
  name: string;
  price: number;
  deletedAt: string | null;
}

type ServiceEntry = CatalogEntry & { duration: number };
type ProductEntry = CatalogEntry & { stock: number };

export default function CatalogoPage() {
  const { user, token, loading } = useAuth();

  if (loading) return null;
  if (!user?.tenantId || !token) {
    return <p role="alert">Inicia sesión en un negocio para consultar su catálogo.</p>;
  }
  if (user.role === "employee") {
    return <p role="alert">Solo el dueño del local puede administrar el catálogo y el stock.</p>;
  }

  return <Catalogo key={user.tenantId} businessId={user.tenantId} token={token} />;
}

function Catalogo({ businessId, token }: { businessId: string; token: string }) {
  const [activeTab, setActiveTab] = useState<"servicios" | "productos" | "papelera">("servicios");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("seccion") === "productos") {
      setActiveTab("productos");
    }
  }, []);
  const [loading, setLoading] = useState(true);
  const [serviceEntries, setServiceEntries] = useState<ServiceEntry[] | null>(null);
  const [productEntries, setProductEntries] = useState<ProductEntry[] | null>(null);
  const [readErrors, setReadErrors] = useState({ servicios: false, productos: false });
  const readRequest = useRef<AbortController | null>(null);
  const writing = useRef(false);

  const servicios = (serviceEntries ?? [])
    .filter((entry) => entry.deletedAt === null)
    .map((entry) => ({
      id: entry.id,
      nombre: entry.name,
      duracion: entry.duration,
      precio: entry.price,
    }));
  const productos = (productEntries ?? [])
    .filter((entry) => entry.deletedAt === null)
    .map((entry) => ({
      id: entry.id,
      nombre: entry.name,
      stock: entry.stock,
      precio: entry.price,
    }));
  const papelera: PapeleraItem[] = [];
  for (const entry of serviceEntries ?? []) {
    if (entry.deletedAt) {
      papelera.push({
        id: entry.id,
        nombre: entry.name,
        tipo: "servicio",
        precio: entry.price,
        deletedAt: entry.deletedAt,
      });
    }
  }
  for (const entry of productEntries ?? []) {
    if (entry.deletedAt) {
      papelera.push({
        id: entry.id,
        nombre: entry.name,
        tipo: "producto",
        precio: entry.price,
        deletedAt: entry.deletedAt,
      });
    }
  }

  // Modales de creación/edición
  const [showServicioModal, setShowServicioModal] = useState(false);
  const [showProductoModal, setShowProductoModal] = useState(false);
  const [servicioFormData, setServicioFormData] = useState({ nombre: "", duracion: 30, precio: 0 });
  const [productoFormData, setProductoFormData] = useState({ nombre: "", stock: 0, precio: 0 });
  const [editingId, setEditingId] = useState<string | null>(null);

  // Modales de Confirmación de Borrado
  const [itemToDelete, setItemToDelete] = useState<{
    id: string;
    tipo: "servicio" | "producto";
    nombre: string;
  } | null>(null);

  const [itemToPermanentDelete, setItemToPermanentDelete] = useState<PapeleraItem | null>(null);

  const [notification, setNotification] = useState<{ message: string; error?: boolean } | null>(
    null,
  );
  const notificationTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const triggerNotification = (message: string, error = false) => {
    clearTimeout(notificationTimer.current);
    setNotification({ message, error });
    notificationTimer.current = setTimeout(() => setNotification(null), error ? 6000 : 3000);
  };

  const loadData = useCallback(async () => {
    readRequest.current?.abort();
    const request = new AbortController();
    readRequest.current = request;
    setLoading(true);

    const query = `businessId=${encodeURIComponent(businessId)}&includeTrashed=true`;
    const options = { token, signal: request.signal, cache: "no-store" as const };
    const [services, products] = await Promise.allSettled([
      apiFetch<ServiceEntry[]>(`/services?${query}`, options),
      apiFetch<ProductEntry[]>(`/products?${query}`, options),
    ]);

    if (request.signal.aborted) return;

    const validServices = services.status === "fulfilled" && Array.isArray(services.value);
    const validProducts = products.status === "fulfilled" && Array.isArray(products.value);
    if (validServices) setServiceEntries(services.value);
    if (validProducts) setProductEntries(products.value);
    setReadErrors({ servicios: !validServices, productos: !validProducts });
    setLoading(false);
  }, [businessId, token]);

  useEffect(() => {
    void loadData();
    return () => {
      readRequest.current?.abort();
      clearTimeout(notificationTimer.current);
    };
  }, [loadData]);

  const runMutation = async (action: () => Promise<void>, errorMessage: string) => {
    if (writing.current) return;
    writing.current = true;
    try {
      await action();
      await loadData();
    } catch (error) {
      const detail = error instanceof Error ? error.message : "";
      triggerNotification(detail ? `${errorMessage} ${detail}` : errorMessage, true);
    } finally {
      writing.current = false;
    }
  };

  // --- SERVICIOS ---
  const handleOpenServicioModal = (servicio?: ServicioItem) => {
    if (servicio) {
      setServicioFormData(servicio);
      setEditingId(servicio.id);
    } else {
      setServicioFormData({ nombre: "", duracion: 30, precio: 0 });
      setEditingId(null);
    }
    setShowServicioModal(true);
  };

  const handleSaveServicio = (event: React.FormEvent) => {
    event.preventDefault();
    void runMutation(async () => {
      await apiFetch(editingId ? `/services/${editingId}` : "/services", {
        method: editingId ? "PATCH" : "POST",
        token,
        body: JSON.stringify({
          name: servicioFormData.nombre,
          duration: servicioFormData.duracion,
          price: servicioFormData.precio,
          ...(editingId ? {} : { businessId }),
        }),
      });
      triggerNotification(
        editingId ? "Servicio actualizado con éxito." : "Nuevo servicio añadido al catálogo.",
      );
      setShowServicioModal(false);
    }, "No se pudo guardar el servicio.");
  };

  // --- PRODUCTOS ---
  const handleOpenProductoModal = (producto?: ProductoItem) => {
    if (producto) {
      setProductoFormData(producto);
      setEditingId(producto.id);
    } else {
      setProductoFormData({ nombre: "", stock: 0, precio: 0 });
      setEditingId(null);
    }
    setShowProductoModal(true);
  };

  const handleSaveProducto = (event: React.FormEvent) => {
    event.preventDefault();
    void runMutation(async () => {
      await apiFetch(editingId ? `/products/${editingId}` : "/products", {
        method: editingId ? "PATCH" : "POST",
        token,
        body: JSON.stringify({
          name: productoFormData.nombre,
          stock: productoFormData.stock,
          price: productoFormData.precio,
          ...(editingId ? {} : { businessId }),
        }),
      });
      triggerNotification(
        editingId ? "Producto actualizado con éxito." : "Nuevo producto añadido al inventario.",
      );
      setShowProductoModal(false);
    }, "No se pudo guardar el producto.");
  };

  const handleRequestSoftDelete = (id: string, tipo: "servicio" | "producto", nombre: string) => {
    setItemToDelete({ id, tipo, nombre });
  };

  const handleConfirmSoftDelete = () => {
    if (!itemToDelete) return;

    const { id, nombre, tipo } = itemToDelete;
    const resource = tipo === "servicio" ? "services" : "products";
    void runMutation(async () => {
      await apiFetch(`/${resource}/${id}/trash`, { method: "PATCH", token });
      triggerNotification(`"${nombre}" se movió a la papelera.`);
      setItemToDelete(null);
    }, "No se pudo mover el elemento a la papelera.");
  };

  const handleRestoreFromPapelera = ({ id, nombre, tipo }: PapeleraItem) => {
    const resource = tipo === "servicio" ? "services" : "products";
    void runMutation(async () => {
      await apiFetch(`/${resource}/${id}/restore`, { method: "PATCH", token });
      triggerNotification(`"${nombre}" se restauró.`);
    }, "No se pudo restaurar el elemento.");
  };

  const handleConfirmPermanentDelete = () => {
    if (!itemToPermanentDelete) return;

    const { id, nombre, tipo } = itemToPermanentDelete;
    const resource = tipo === "servicio" ? "services" : "products";
    void runMutation(async () => {
      await apiFetch(`/${resource}/${id}?trashed=true`, { method: "DELETE", token });
      triggerNotification(`"${nombre}" se eliminó definitivamente.`);
      setItemToPermanentDelete(null);
    }, "No se pudo eliminar el elemento definitivamente.");
  };

  const failedSections =
    activeTab === "papelera"
      ? (["servicios", "productos"] as const).filter((section) => readErrors[section])
      : readErrors[activeTab]
        ? [activeTab]
        : [];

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
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Catálogo y Stock</h2>
          <p className="text-slate-500 text-sm mt-0.5">
            Administra tus prestaciones de servicios profesionales y productos de venta al público.
          </p>
        </div>

        {activeTab !== "papelera" && (
          <button
            onClick={() =>
              activeTab === "servicios" ? handleOpenServicioModal() : handleOpenProductoModal()
            }
            className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-medium px-4 py-2.5 rounded-xl shadow-sm shadow-blue-600/20 transition-all text-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Agregar {activeTab === "servicios" ? "Servicio" : "Producto"}</span>
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-x-2 border-b border-slate-200">
        <button
          className={`flex items-center gap-1.5 py-3 px-2 sm:px-4 text-sm font-semibold border-b-2 transition-colors ${
            activeTab === "servicios"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
          onClick={() => setActiveTab("servicios")}
        >
          <Scissors className="w-4 h-4" />
          <span>Servicios</span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 ml-1">
            {servicios.length}
          </span>
        </button>

        <button
          className={`flex items-center gap-1.5 py-3 px-2 sm:px-4 text-sm font-semibold border-b-2 transition-colors ${
            activeTab === "productos"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
          onClick={() => setActiveTab("productos")}
        >
          <Package className="w-4 h-4" />
          <span>Productos</span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 ml-1">
            {productos.length}
          </span>
        </button>

        <button
          className={`flex items-center gap-1.5 py-3 px-2 sm:px-4 text-sm font-semibold border-b-2 transition-colors ${
            activeTab === "papelera"
              ? "border-rose-600 text-rose-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
          onClick={() => setActiveTab("papelera")}
        >
          <Trash2 className="w-4 h-4" />
          <span>Papelera de Reciclaje</span>
          {papelera.length > 0 && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 ml-1 font-bold">
              {papelera.length}
            </span>
          )}
        </button>
      </div>

      {failedSections.length > 0 && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="h-4 w-4" />
          <p>
            No se pudieron cargar{" "}
            {activeTab === "papelera" ? "los elementos en papelera de " : "los "}
            {failedSections.join(" y ")}.
          </p>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="font-semibold underline disabled:opacity-50"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Tab Contents */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        {activeTab === "servicios" && (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Servicios">
            {loading && serviceEntries === null ? (
              <div className="p-12 text-center text-slate-400">
                <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                <p className="text-sm">Cargando servicios...</p>
              </div>
            ) : serviceEntries === null ? null : servicios.length === 0 ? (
              <div className="p-12 text-center text-slate-400">
                <Scissors className="w-12 h-12 mx-auto stroke-1 text-slate-300 mb-3" />
                <p className="font-medium text-slate-600">No hay servicios registrados</p>
                <p className="text-sm text-slate-400 mt-1">
                  Agrega los servicios que ofreces a tus clientes para habilitar reservas.
                </p>
              </div>
            ) : (
              <table className="min-w-full divide-y divide-slate-100">
                <thead className="bg-slate-50/75">
                  <tr>
                    <th className="px-6 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Servicio
                    </th>
                    <th className="px-6 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Duración
                    </th>
                    <th className="px-6 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Precio
                    </th>
                    <th className="px-6 py-3.5 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {servicios.map((servicio) => (
                    <tr key={servicio.id} className="hover:bg-slate-50/60 transition">
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold text-xs">
                            <Scissors className="w-4 h-4" />
                          </div>
                          <span className="text-sm font-semibold text-slate-900">
                            {servicio.nombre}
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium">
                          <Clock className="w-3.5 h-3.5 text-slate-500" />
                          {servicio.duracion} min
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-slate-900">
                        ${servicio.precio.toLocaleString()}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right text-sm">
                        <button
                          onClick={() => handleOpenServicioModal(servicio)}
                          className="text-blue-600 hover:text-blue-800 font-medium mr-4 transition"
                        >
                          Editar
                        </button>
                        <button
                          onClick={() =>
                            handleRequestSoftDelete(servicio.id, "servicio", servicio.nombre)
                          }
                          className="text-rose-600 hover:text-rose-800 font-medium transition"
                        >
                          Eliminar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {activeTab === "productos" && (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Productos">
            {loading && productEntries === null ? (
              <div className="p-12 text-center text-slate-400">
                <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                <p className="text-sm">Cargando productos...</p>
              </div>
            ) : productEntries === null ? null : productos.length === 0 ? (
              <div className="p-12 text-center text-slate-400">
                <Package className="w-12 h-12 mx-auto stroke-1 text-slate-300 mb-3" />
                <p className="font-medium text-slate-600">No hay productos en inventario</p>
                <p className="text-sm text-slate-400 mt-1">
                  Registra productos de venta al público en el mostrador.
                </p>
              </div>
            ) : (
              <table className="min-w-full divide-y divide-slate-100">
                <thead className="bg-slate-50/75">
                  <tr>
                    <th className="px-6 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Producto
                    </th>
                    <th className="px-6 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Stock
                    </th>
                    <th className="px-6 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Precio
                    </th>
                    <th className="px-6 py-3.5 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {productos.map((producto) => (
                    <tr key={producto.id} className="hover:bg-slate-50/60 transition">
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold text-xs">
                            <Package className="w-4 h-4" />
                          </div>
                          <span className="text-sm font-semibold text-slate-900">
                            {producto.nombre}
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium ${
                            producto.stock > 0
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {producto.stock > 0 ? `${producto.stock} unidades` : "Agotado"}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-slate-900">
                        ${producto.precio.toLocaleString()}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right text-sm">
                        <button
                          onClick={() => handleOpenProductoModal(producto)}
                          className="text-blue-600 hover:text-blue-800 font-medium mr-4 transition"
                        >
                          Editar
                        </button>
                        <button
                          onClick={() =>
                            handleRequestSoftDelete(producto.id, "producto", producto.nombre)
                          }
                          className="text-rose-600 hover:text-rose-800 font-medium transition"
                        >
                          Eliminar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Papelera de Reciclaje */}
        {activeTab === "papelera" && (
          <div
            className="overflow-x-auto"
            tabIndex={0}
            role="region"
            aria-label="Elementos en papelera"
          >
            {loading && (serviceEntries === null || productEntries === null) ? (
              <p className="p-12 text-center text-sm text-slate-400">Cargando papelera...</p>
            ) : papelera.length === 0 &&
              (serviceEntries === null || productEntries === null) ? null : papelera.length ===
              0 ? (
              <div className="p-12 text-center text-slate-400">
                <Inbox className="w-12 h-12 mx-auto stroke-1 text-slate-300 mb-3" />
                <p className="font-medium text-slate-600">La papelera está vacía</p>
                <p className="text-sm text-slate-400 mt-1">
                  Los servicios y productos que elimines aparecerán aquí temporalmente para que
                  puedas recuperarlos si es necesario.
                </p>
              </div>
            ) : (
              <div>
                <div className="p-4 bg-amber-50/70 border-b border-amber-200/60 flex items-center gap-3 text-amber-800 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                  <span>
                    Los elementos en la papelera no se muestran a los clientes ni en la agenda.
                    Puedes restaurarlos a su pestaña original en cualquier momento o eliminarlos
                    permanentemente.
                  </span>
                </div>
                <table className="min-w-full divide-y divide-slate-100">
                  <thead className="bg-slate-50/75">
                    <tr>
                      <th className="px-6 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Elemento
                      </th>
                      <th className="px-6 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Tipo
                      </th>
                      <th className="px-6 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Precio
                      </th>
                      <th className="px-6 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Fecha Eliminado
                      </th>
                      <th className="px-6 py-3.5 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Acciones
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {papelera.map((item) => (
                      <tr
                        key={`${item.tipo}-${item.id}`}
                        className="hover:bg-slate-50/60 transition"
                      >
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className="text-sm font-semibold text-slate-900 line-through text-slate-500">
                            {item.nombre}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                              item.tipo === "servicio"
                                ? "bg-blue-100 text-blue-700"
                                : "bg-emerald-100 text-emerald-700"
                            }`}
                          >
                            <Tag className="w-3 h-3" />
                            {item.tipo === "servicio" ? "Servicio" : "Producto"}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-slate-700">
                          ${item.precio.toLocaleString()}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-xs text-slate-400">
                          {new Date(item.deletedAt).toLocaleString("es-AR", {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-right text-sm">
                          <button
                            onClick={() => handleRestoreFromPapelera(item)}
                            className="inline-flex items-center gap-1.5 text-blue-600 hover:text-blue-800 font-semibold mr-4 transition"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Restaurar</span>
                          </button>
                          <button
                            onClick={() => setItemToPermanentDelete(item)}
                            className="inline-flex items-center gap-1.5 text-rose-600 hover:text-rose-800 font-semibold transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Eliminar definitivo</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal Confirmar Soft Delete (Mover a Papelera) */}
      <ConfirmDeleteModal
        isOpen={Boolean(itemToDelete)}
        title={`¿Mover "${itemToDelete?.nombre}" a la papelera?`}
        description="El elemento ya no estará visible en la agenda pública ni en tu catálogo activo, pero podrás restaurarlo en cualquier momento desde la pestaña Papelera."
        confirmText="Mover a papelera"
        cancelText="Cancelar"
        isDestructive={false}
        onConfirm={handleConfirmSoftDelete}
        onCancel={() => setItemToDelete(null)}
      />

      {/* Modal Confirmar Borrado Permanente */}
      <ConfirmDeleteModal
        isOpen={Boolean(itemToPermanentDelete)}
        title={`¿Eliminar definitivamente "${itemToPermanentDelete?.nombre}"?`}
        description="Esta acción es irreversible y eliminará permanentemente el registro de la base de datos sin posibilidad de recuperación."
        confirmText="Eliminar para siempre"
        cancelText="Cancelar"
        isDestructive={true}
        onConfirm={handleConfirmPermanentDelete}
        onCancel={() => setItemToPermanentDelete(null)}
      />

      {/* Modal Servicio */}
      {showServicioModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-4 sm:p-6 max-w-md w-full max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain shadow-2xl border border-slate-100">
            <h3 className="text-lg font-bold text-slate-900 mb-4">
              {editingId ? "Editar Servicio" : "Nuevo Servicio"}
            </h3>
            <form onSubmit={handleSaveServicio} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">Nombre</label>
                <input
                  type="text"
                  required
                  value={servicioFormData.nombre}
                  onChange={(e) =>
                    setServicioFormData({ ...servicioFormData, nombre: e.target.value })
                  }
                  className="mt-1 block w-full rounded-xl border-slate-200 shadow-sm focus:border-blue-500 focus:ring-blue-500 border p-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">
                  Duración (minutos)
                </label>
                <input
                  type="number"
                  required
                  min="5"
                  step="5"
                  value={servicioFormData.duracion}
                  onChange={(e) =>
                    setServicioFormData({ ...servicioFormData, duracion: Number(e.target.value) })
                  }
                  className="mt-1 block w-full rounded-xl border-slate-200 shadow-sm focus:border-blue-500 focus:ring-blue-500 border p-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Precio</label>
                <input
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  value={servicioFormData.precio}
                  onChange={(e) =>
                    setServicioFormData({ ...servicioFormData, precio: Number(e.target.value) })
                  }
                  className="mt-1 block w-full rounded-xl border-slate-200 shadow-sm focus:border-blue-500 focus:ring-blue-500 border p-2.5 text-sm"
                />
              </div>
              <div className="flex justify-end gap-3 mt-6 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowServicioModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-sm font-medium transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 text-sm font-semibold transition shadow-sm shadow-blue-600/20"
                >
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Producto */}
      {showProductoModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-4 sm:p-6 max-w-md w-full max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain shadow-2xl border border-slate-100">
            <h3 className="text-lg font-bold text-slate-900 mb-4">
              {editingId ? "Editar Producto" : "Nuevo Producto"}
            </h3>
            <form onSubmit={handleSaveProducto} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">Nombre</label>
                <input
                  type="text"
                  required
                  value={productoFormData.nombre}
                  onChange={(e) =>
                    setProductoFormData({ ...productoFormData, nombre: e.target.value })
                  }
                  className="mt-1 block w-full rounded-xl border-slate-200 shadow-sm focus:border-blue-500 focus:ring-blue-500 border p-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Stock (unidades)</label>
                <input
                  type="number"
                  required
                  min="0"
                  step="1"
                  value={productoFormData.stock}
                  onChange={(e) =>
                    setProductoFormData({ ...productoFormData, stock: Number(e.target.value) })
                  }
                  className="mt-1 block w-full rounded-xl border-slate-200 shadow-sm focus:border-blue-500 focus:ring-blue-500 border p-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700">Precio</label>
                <input
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  value={productoFormData.precio}
                  onChange={(e) =>
                    setProductoFormData({ ...productoFormData, precio: Number(e.target.value) })
                  }
                  className="mt-1 block w-full rounded-xl border-slate-200 shadow-sm focus:border-blue-500 focus:ring-blue-500 border p-2.5 text-sm"
                />
              </div>
              <div className="flex justify-end gap-3 mt-6 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowProductoModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-sm font-medium transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 text-sm font-semibold transition shadow-sm shadow-blue-600/20"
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
