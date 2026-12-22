"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  ShoppingBag,
  CheckCircle2,
  AlertTriangle,
  Receipt,
  CreditCard,
  Banknote,
  Smartphone,
  PackageCheck,
  Search,
} from "lucide-react";
import { CustomSelect } from "@/components/ui/custom-select";
import { useAuth } from "@/lib/auth-context";
import { apiFetch } from "@/lib/api";

export interface CounterProduct {
  id: string;
  name: string;
  price: number;
  available: boolean;
  category?: string;
}

export interface CounterSale {
  id: string;
  productId: string | null;
  productName: string;
  quantity: number;
  unitPrice: number;
  total: number;
  paymentMethod: "efectivo" | "tarjeta" | "transferencia";
  clientName?: string;
  timestamp: string;
  employeeName?: string;
}

type CounterProductResponse = {
  id: string;
  name: string;
  price: number;
  stock: number;
  description?: string;
};

type CounterSaleResponse = Omit<CounterSale, "paymentMethod" | "timestamp" | "productName"> & {
  productName?: string | null;
  product?: { name: string };
  paymentMethod: string;
  createdAt: string;
};

function toCounterSale(sale: CounterSaleResponse): CounterSale {
  const paymentMethod =
    sale.paymentMethod === "card" || sale.paymentMethod === "tarjeta"
      ? "tarjeta"
      : sale.paymentMethod === "transfer" || sale.paymentMethod === "transferencia"
        ? "transferencia"
        : "efectivo";
  return {
    ...sale,
    productName: sale.productName || sale.product?.name || "Producto",
    paymentMethod,
    timestamp: new Date(sale.createdAt).toLocaleTimeString("es-AR", {
      hour: "2-digit",
      minute: "2-digit",
    }),
  };
}

export function EmpleadoVentas({ employeeName = "Juan Pérez" }: { employeeName?: string }) {
  const { user, token } = useAuth();
  const businessId = user?.tenantId || "";

  const [products, setProducts] = useState<CounterProduct[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [quantity, setQuantity] = useState<number>(1);
  const [paymentMethod, setPaymentMethod] = useState<"efectivo" | "tarjeta" | "transferencia">(
    "efectivo",
  );
  const [clientName, setClientName] = useState<string>("");
  const [searchTerm, setSearchTerm] = useState<string>("");

  const [salesHistory, setSalesHistory] = useState<CounterSale[]>([]);
  const [loadingSales, setLoadingSales] = useState<boolean>(true);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const ITEMS_PER_PAGE = 10;

  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cart, setCart] = useState<{ productId: string; quantity: number }[]>([]);
  const [saving, setSaving] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let isMounted = true;

    async function loadData() {
      if (!businessId || !token) {
        setLoadingSales(false);
        return;
      }

      setLoadingSales(true);
      const query = new URLSearchParams({ businessId });
      const [catalog, history] = await Promise.allSettled([
        apiFetch<CounterProductResponse[]>(`/products/counter?${query}`, { token }),
        apiFetch<CounterSaleResponse[]>(`/products/sales/shift?${query}`, { token }),
      ]);
      if (!isMounted) return;
      if (catalog.status === "fulfilled") {
        const mapped = catalog.value.map((product) => ({
          ...product,
          category: product.description,
          available: product.stock > 0,
        }));
        setProducts(mapped);
        setSelectedProductId((current) =>
          mapped.some((product) => product.id === current && product.available)
            ? current
            : mapped.find((product) => product.available)?.id || "",
        );
      } else {
        setProducts([]);
      }
      if (history.status === "fulfilled") setSalesHistory(history.value.map(toCounterSale));
      if (catalog.status === "rejected" || history.status === "rejected") {
        setError("No se pudo cargar el mostrador. Volvé a intentarlo.");
      }
      setLoadingSales(false);
    }

    void loadData();
    return () => {
      isMounted = false;
    };
  }, [businessId, token, refresh]);

  const selectedProduct = products.find((product) => product.id === selectedProductId);
  const cartTotal = cart.reduce(
    (total, item) =>
      total +
      (products.find((product) => product.id === item.productId)?.price ?? 0) * item.quantity,
    0,
  );

  function addToCart() {
    if (!selectedProduct?.available) return;
    const existing = cart.find((item) => item.productId === selectedProduct.id);
    setCart(
      existing
        ? cart.map((item) =>
            item === existing ? { ...item, quantity: item.quantity + quantity } : item,
          )
        : [...cart, { productId: selectedProduct.id, quantity }],
    );
    setQuantity(1);
  }

  async function handleRegisterSale(event: React.FormEvent) {
    event.preventDefault();
    if (!businessId || !token || !cart.length || saving) return;
    setSaving(true);
    setSuccessToast(null);
    setError(null);
    try {
      const rows = await apiFetch<CounterSaleResponse[]>("/products/sales/cart", {
        method: "POST",
        body: JSON.stringify({
          businessId,
          items: cart,
          paymentMethod,
          clientName: clientName.trim() || undefined,
        }),
        token,
      });
      const total = rows.reduce((sum, sale) => sum + sale.total, 0);
      setSalesHistory((previous) => [...rows.map(toCounterSale), ...previous]);
      setCurrentPage(1);
      setSuccessToast(`Venta registrada. Total: $${total.toLocaleString("es-AR")}`);
      setCart([]);
      setClientName("");
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo registrar la venta.");
    } finally {
      setRefresh((previous) => previous + 1);
      setSaving(false);
    }
  }

  const filteredProducts = products.filter(
    (p) =>
      p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (p.category && p.category.toLowerCase().includes(searchTerm.toLowerCase())),
  );

  const totalShiftSales = salesHistory.reduce((acc, s) => acc + s.total, 0);
  const totalShiftItems = salesHistory.reduce((acc, s) => acc + s.quantity, 0);

  const totalPages = Math.max(1, Math.ceil(salesHistory.length / ITEMS_PER_PAGE));
  const paginatedSales = salesHistory.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE,
  );

  return (
    <div className="space-y-8">
      {/* Shift Overview Banner */}
      <div className="bg-gradient-to-r from-blue-900 to-indigo-900 rounded-2xl p-4 sm:p-6 text-white shadow-md">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-6 h-6 shrink-0 text-blue-400" />
              <h1 className="text-xl md:text-2xl font-bold tracking-tight">
                Venta Rápida de Mostrador
              </h1>
            </div>
            <p className="text-blue-200 text-sm mt-1">
              Registro inmediato de productos adicionales vendidos por el personal de atención.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 sm:gap-6 bg-white/10 backdrop-blur-md px-4 sm:px-5 py-3 rounded-xl border border-white/10">
            <div>
              <p className="text-xs uppercase tracking-wider text-blue-200">Total en Turno</p>
              <p className="text-2xl font-bold text-white">
                ${totalShiftSales.toLocaleString("es-AR")}
              </p>
            </div>
            <div className="border-l border-white/20 pl-4 sm:pl-6">
              <p className="text-xs uppercase tracking-wider text-blue-200">Productos</p>
              <p className="text-2xl font-bold text-emerald-400">{totalShiftItems}</p>
            </div>
          </div>
        </div>
      </div>

      {successToast && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-between shadow-xs animate-in fade-in">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <p className="text-sm font-semibold">{successToast}</p>
          </div>
          <button
            type="button"
            onClick={() => setSuccessToast(null)}
            className="text-xs font-semibold underline"
          >
            Cerrar
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-700">
          {error}
        </p>
      )}

      {/* Main Grid: Form + Product Quick Selector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Form Column */}
        <div className="lg:col-span-5 min-w-0 bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-4">
            <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
              <Receipt className="w-5 h-5 text-blue-600" />
              <span>Registrar Venta</span>
            </h2>
            <span className="max-w-full truncate text-xs bg-slate-100 text-slate-600 px-2.5 py-1 rounded-md font-medium">
              Vendedor: {employeeName}
            </span>
          </div>

          <form onSubmit={handleRegisterSale} className="space-y-5">
            {/* Product Select */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Producto de Mostrador
              </label>
              <CustomSelect
                value={selectedProductId}
                onChange={(val) => setSelectedProductId(val as string)}
                options={products.map((p) => ({
                  value: p.id,
                  label: `${p.name} ($${p.price.toLocaleString("es-AR")}) - ${p.available ? "Disponible" : "Sin stock"}`,
                  disabled: !p.available,
                }))}
              />
              {/* Product Stock Badge Preview */}
              {selectedProduct && (
                <div className="mt-2.5 p-3 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                  <div className="text-xs text-slate-600">
                    <span className="font-medium text-slate-800">{selectedProduct.name}</span>
                    <p className="text-slate-500 mt-0.5">
                      ${selectedProduct.price.toLocaleString("es-AR")} c/u
                    </p>
                  </div>
                  <div>
                    {selectedProduct.available ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse"></span>
                        Disponible
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 border border-rose-200">
                        <AlertTriangle className="w-3 h-3 text-rose-600" />
                        Sin stock
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Quantity */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Cantidad</label>
                <div className="flex items-center border border-slate-300 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-blue-500">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="px-3.5 py-2.5 bg-slate-50 hover:bg-slate-100 text-slate-600 font-bold transition"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="1"
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-full text-center py-2.5 text-sm font-bold text-slate-800 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => q + 1)}
                    className="px-3.5 py-2.5 bg-slate-50 hover:bg-slate-100 text-slate-600 font-bold transition"
                  >
                    +
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={addToCart}
                disabled={!selectedProduct?.available || saving}
                className="self-end rounded-xl border border-blue-600 px-3 py-2.5 text-sm font-semibold text-blue-700 disabled:opacity-50"
              >
                Agregar al carrito
              </button>
            </div>

            <div className="space-y-2 rounded-xl border border-slate-200 p-3">
              <h3 className="font-semibold text-slate-800">Carrito</h3>
              {!cart.length && (
                <p className="text-sm text-slate-500">Agregá un producto para empezar.</p>
              )}
              {cart.map((item) => (
                <div
                  key={item.productId}
                  className="flex items-center justify-between gap-2 text-sm"
                >
                  <span>
                    {item.quantity} ×{" "}
                    {products.find((product) => product.id === item.productId)?.name || "Producto"}
                  </span>
                  <button
                    type="button"
                    disabled={saving}
                    className="text-rose-700 underline"
                    onClick={() =>
                      setCart((previous) =>
                        previous.filter((line) => line.productId !== item.productId),
                      )
                    }
                  >
                    Quitar
                  </button>
                </div>
              ))}
              <p className="font-bold text-slate-800">
                Total: ${cartTotal.toLocaleString("es-AR")}
              </p>
            </div>

            {/* Payment Method */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Método de Cobro
              </label>
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentMethod("efectivo")}
                  className={`flex flex-col items-center justify-center py-2.5 px-1 sm:px-2 rounded-xl border text-[11px] sm:text-xs font-semibold transition cursor-pointer ${
                    paymentMethod === "efectivo"
                      ? "border-blue-600 bg-blue-50/70 text-blue-700 shadow-xs ring-1 ring-blue-600"
                      : "border-slate-200 hover:bg-slate-50 text-slate-600"
                  }`}
                >
                  <Banknote className="w-4 h-4 mb-1" />
                  Efectivo
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod("tarjeta")}
                  className={`flex flex-col items-center justify-center py-2.5 px-1 sm:px-2 rounded-xl border text-[11px] sm:text-xs font-semibold transition cursor-pointer ${
                    paymentMethod === "tarjeta"
                      ? "border-blue-600 bg-blue-50/70 text-blue-700 shadow-xs ring-1 ring-blue-600"
                      : "border-slate-200 hover:bg-slate-50 text-slate-600"
                  }`}
                >
                  <CreditCard className="w-4 h-4 mb-1" />
                  Tarjeta
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod("transferencia")}
                  className={`flex flex-col items-center justify-center py-2.5 px-1 sm:px-2 rounded-xl border text-[11px] sm:text-xs font-semibold transition cursor-pointer ${
                    paymentMethod === "transferencia"
                      ? "border-blue-600 bg-blue-50/70 text-blue-700 shadow-xs ring-1 ring-blue-600"
                      : "border-slate-200 hover:bg-slate-50 text-slate-600"
                  }`}
                >
                  <Smartphone className="w-4 h-4 mb-1" />
                  Transferencia
                </button>
              </div>
            </div>

            {/* Client Name (Optional) */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Cliente o Turno Relacionado{" "}
                <span className="text-slate-400 font-normal">(Opcional)</span>
              </label>
              <input
                type="text"
                placeholder="Ej. Lucas Romero / Turno 15:30"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition"
              />
            </div>

            <button
              type="submit"
              disabled={!cart.length || saving || loadingSales || !token}
              className="w-full py-3.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-semibold rounded-xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <PackageCheck className="w-5 h-5" />
              <span>{saving ? "Registrando..." : "Registrar venta"}</span>
            </button>
          </form>
        </div>

        {/* Catalog List Column: Only Shows Available / Out of Stock (No Numeric Stock, No Margins) */}
        <div className="lg:col-span-7 min-w-0 space-y-4">
          <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-800">Catálogo de Mostrador</h3>
                {user?.role === "owner" && (
                  <Link
                    className="text-sm font-medium text-blue-700 underline"
                    href="/dashboard/catalogo?seccion=productos"
                  >
                    Administrar inventario
                  </Link>
                )}
              </div>
              <div className="relative w-full sm:w-56">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Buscar producto..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto custom-scrollbar">
              {!loadingSales && !filteredProducts.length && (
                <p className="py-4 text-sm text-slate-500">No hay productos para mostrar.</p>
              )}
              {filteredProducts.map((p) => {
                const isSelected = selectedProductId === p.id;
                return (
                  <div
                    key={p.id}
                    onClick={() => {
                      if (p.available) {
                        setSelectedProductId(p.id);
                      }
                    }}
                    className={`py-3 px-3 rounded-xl flex flex-wrap items-center justify-between gap-2 transition ${
                      isSelected
                        ? "bg-blue-50/80 border border-blue-200"
                        : p.available
                          ? "hover:bg-slate-50 cursor-pointer"
                          : "opacity-60 bg-slate-50/50 cursor-not-allowed"
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-800 break-words">
                          {p.name}
                        </span>
                        {p.category && (
                          <span className="text-[10px] text-slate-400 bg-slate-100 px-2 py-0.5 rounded">
                            {p.category}
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-bold text-blue-600">
                        ${p.price.toLocaleString("es-AR")}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2 sm:gap-3">
                      {/* Availability Badge: Only Verde (Disponible) or Rojo (Sin stock) */}
                      {p.available ? (
                        <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                          Disponible
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-rose-100 text-rose-800 border border-rose-200">
                          Sin stock
                        </span>
                      )}

                      {p.available && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedProductId(p.id);
                          }}
                          className={`text-xs px-2.5 py-1 rounded-lg font-medium transition ${
                            isSelected
                              ? "bg-blue-600 text-white"
                              : "bg-slate-100 text-slate-700 hover:bg-blue-600 hover:text-white"
                          }`}
                        >
                          {isSelected ? "Seleccionado" : "Elegir"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Shift Sales History */}
          <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-md font-bold text-slate-800 flex items-center gap-2">
                <Receipt className="w-4 h-4 text-slate-500" />
                <span>Ventas del Turno Registradas ({salesHistory.length})</span>
              </h3>
              {loadingSales && (
                <span className="text-xs text-slate-400 animate-pulse">Cargando ventas...</span>
              )}
            </div>

            {salesHistory.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">
                Aún no has registrado ventas en este turno.
              </p>
            ) : (
              <div className="space-y-3">
                <div
                  className="overflow-x-auto"
                  tabIndex={0}
                  role="region"
                  aria-label="Ventas del turno registradas"
                >
                  <table className="min-w-full text-left text-xs whitespace-nowrap">
                    <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider border-b">
                      <tr>
                        <th className="py-2.5 px-3">Hora</th>
                        <th className="py-2.5 px-3">Producto</th>
                        <th className="py-2.5 px-3">Cant.</th>
                        <th className="py-2.5 px-3">Total</th>
                        <th className="py-2.5 px-3">Pago</th>
                        <th className="py-2.5 px-3">Cliente</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {paginatedSales.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50/80">
                          <td className="py-2.5 px-3 font-medium text-slate-500">{s.timestamp}</td>
                          <td className="py-2.5 px-3 font-semibold text-slate-800">
                            {s.productName}
                          </td>
                          <td className="py-2.5 px-3 font-medium">{s.quantity}</td>
                          <td className="py-2.5 px-3 font-bold text-blue-600">
                            ${s.total.toLocaleString("es-AR")}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="capitalize px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                              {s.paymentMethod}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-500 truncate max-w-[120px]">
                            {s.clientName || "-"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Controls (10 items per page) */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-100">
                  <span className="text-xs text-slate-500">
                    Página <span className="font-semibold text-slate-700">{currentPage}</span> de{" "}
                    <span className="font-semibold text-slate-700">{totalPages}</span> (Total:{" "}
                    <span className="font-semibold text-slate-700">{salesHistory.length}</span>{" "}
                    ventas)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      disabled={currentPage <= 1}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
                    >
                      Anterior
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      disabled={currentPage >= totalPages}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
                    >
                      Siguiente
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default EmpleadoVentas;
