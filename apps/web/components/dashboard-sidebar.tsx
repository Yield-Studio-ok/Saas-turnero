"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home,
  CalendarDays,
  BookOpen,
  Star,
  Store,
  TrendingUp,
  LogOut,
  Moon,
  Sun,
  ChevronRight,
  Clock,
  ShoppingBag,
  User,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";

const navItems = [
  { name: "Inicio", href: "/dashboard", icon: Home },
  { name: "Turnos", href: "/dashboard/turnos", icon: CalendarDays },
  { name: "Catálogo", href: "/dashboard/catalogo", icon: BookOpen },
  { name: "Reseñas", href: "/dashboard/reviews", icon: Star },
  { name: "Perfil del Local", href: "/dashboard/perfil", icon: Store },
];

const employeeNavItems = [
  { name: "Inicio", href: "/dashboard", icon: Home },
  { name: "Mis Turnos", href: "/dashboard/turnos", icon: CalendarDays },
  { name: "Disponibilidad", href: "/dashboard/disponibilidad", icon: Clock },
  { name: "Venta de Mostrador", href: "/dashboard/ventas", icon: ShoppingBag },
  { name: "Reseñas Mutuas", href: "/dashboard/reviews", icon: Star },
  { name: "Mi Perfil", href: "/dashboard/perfil", icon: User },
];

const ownerItems = [
  { name: "Venta de Mostrador", href: "/dashboard/ventas", icon: ShoppingBag },
  { name: "Equipo", href: "/dashboard/empleados", icon: Users },
  { name: "Disponibilidad", href: "/dashboard/disponibilidad", icon: Clock },
  { name: "Finanzas", href: "/dashboard/finanzas", icon: TrendingUp },
  { name: "Recompensas", href: "/dashboard/recompensas", icon: Star },
  { name: "Legal", href: "/dashboard/legal", icon: BookOpen },
];

export type DashboardTheme = "light" | "dark";

export function DashboardSidebar({
  theme,
  onToggleTheme,
  onClose,
}: {
  theme: DashboardTheme;
  onToggleTheme: () => void;
  onClose?: () => void;
}) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const isEmployee = user?.role === "employee";
  const isOwner = user?.role === "owner" || user?.role === "superadmin";

  const currentNavItems = isEmployee ? employeeNavItems : navItems;

  return (
    <aside className="w-full md:w-72 h-full min-h-0 bg-white text-slate-700 flex flex-col border-r border-slate-200 transition-all duration-300 print:hidden">
      {/* Brand Header */}
      <div className="h-16 shrink-0 flex items-center justify-between px-6 border-b border-slate-200 bg-slate-50">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white font-bold shadow-lg shadow-blue-500/20">
            T
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">Turnero</h2>
            <p className="text-[10px] uppercase tracking-wider text-blue-700 font-semibold mt-0.5">
              {isEmployee ? "Portal Empleado" : "Workspace"}
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="md:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition"
            aria-label="Cerrar menú"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Main Navigation */}
      <nav className="flex-1 min-h-0 px-4 py-6 space-y-1.5 overflow-y-auto overscroll-contain custom-scrollbar">
        <p className="px-3 text-xs font-semibold text-slate-500 uppercase tracking-wider mb-4">
          {isEmployee ? "Panel de Operaciones" : "Menú Principal"}
        </p>

        {currentNavItems.map((item) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => onClose?.()}
              className={`group flex items-center justify-between px-3 py-2.5 rounded-xl transition-all duration-200 ${
                isActive
                  ? "bg-blue-50 text-blue-700 font-medium"
                  : "hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <div className="flex items-center gap-3">
                <Icon
                  className={`w-5 h-5 transition-colors ${isActive ? "text-blue-500" : "text-slate-600"}`}
                />
                <span>{item.name}</span>
              </div>
              {isActive && <ChevronRight className="w-4 h-4 text-blue-500" />}
            </Link>
          );
        })}

        {!isEmployee && isOwner && (
          <div className="pt-4">
            <div className="px-3 flex items-center gap-2 mb-2">
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Gestión</p>
            </div>
            {ownerItems.map((item) => {
              const isActive = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => onClose?.()}
                  className={`group flex items-center justify-between px-3 py-2.5 rounded-xl transition-all duration-200 ${isActive ? "bg-blue-50 text-blue-700 font-medium" : "hover:bg-slate-100 hover:text-slate-900"}`}
                >
                  <div className="flex items-center gap-3">
                    <Icon
                      className={`w-5 h-5 transition-colors ${isActive ? "text-blue-500" : "text-slate-600"}`}
                    />
                    <span>{item.name}</span>
                  </div>
                  {isActive && <ChevronRight className="w-4 h-4 text-blue-500" />}
                </Link>
              );
            })}
          </div>
        )}
      </nav>

      {/* Footer / User Profile */}
      <div className="p-4 shrink-0 border-t border-slate-200 bg-slate-50 space-y-1">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label="Tema oscuro"
          aria-pressed={theme === "dark"}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-slate-700 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          {theme === "dark" ? (
            <Moon aria-hidden="true" className="size-5" />
          ) : (
            <Sun aria-hidden="true" className="size-5" />
          )}
          <span className="font-medium">{theme === "dark" ? "Modo oscuro" : "Modo claro"}</span>
        </button>
        <button
          onClick={() => {
            onClose?.();
            logout();
          }}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-all duration-200 cursor-pointer"
        >
          <LogOut className="w-5 h-5" />
          <span className="font-medium">Cerrar Sesión</span>
        </button>
      </div>
    </aside>
  );
}
