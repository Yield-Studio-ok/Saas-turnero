import { businessImageUrl } from "./api";

export interface BookingTheme {
  logoUrl: string;
  bannerUrl: string;
  slogan: string;
  primaryColor: string;
  themeMode: "light" | "dark";
}

export const DEFAULT_BOOKING_THEME: BookingTheme = {
  logoUrl:
    "https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=200&q=80",
  bannerUrl:
    "https://images.unsplash.com/photo-1585747860715-2ba37e788b70?auto=format&fit=crop&w=1200&q=80",
  slogan: "Agenda tu cita online en simples pasos y sin esperas.",
  primaryColor: "#2563eb",
  themeMode: "light",
};

export function bookingThemeForDisplay(theme?: Partial<BookingTheme>) {
  return {
    ...DEFAULT_BOOKING_THEME,
    ...theme,
    logoUrl: businessImageUrl(theme?.logoUrl || DEFAULT_BOOKING_THEME.logoUrl),
    bannerUrl: businessImageUrl(theme?.bannerUrl || DEFAULT_BOOKING_THEME.bannerUrl),
  };
}
