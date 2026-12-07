import { businessImageUrl } from "./api";

export interface BookingTheme {
  logoUrl: string;
  bannerUrl: string;
  slogan: string;
  primaryColor: string;
  backgroundColor: string | null;
  themeMode: "light" | "dark";
}

export const DEFAULT_BOOKING_THEME: BookingTheme = {
  logoUrl:
    "https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=200&q=80",
  bannerUrl:
    "https://images.unsplash.com/photo-1585747860715-2ba37e788b70?auto=format&fit=crop&w=1200&q=80",
  slogan: "Agenda tu cita online en simples pasos y sin esperas.",
  primaryColor: "#2563eb",
  backgroundColor: null,
  themeMode: "light",
};

const isHexColor = (color?: string | null): color is string =>
  typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color);

function luminance(hex: string) {
  const channels = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

export function bookingAccentStyle(hex: string, isDark = false) {
  const accent = luminance(hex);
  const surface = luminance(isDark ? "#1e293b" : "#f8fafc");
  const contrast = (Math.max(accent, surface) + 0.05) / (Math.min(accent, surface) + 0.05);
  const ink = contrast >= 4.5 ? hex : isDark ? "#f1f5f9" : "#0f172a";
  return {
    fill: { backgroundColor: hex, color: (accent + 0.05) / 0.05 >= 4.6 ? "#000" : "#fff" },
    ink,
  };
}

export function bookingThemeForDisplay(theme?: Partial<BookingTheme>) {
  return {
    ...DEFAULT_BOOKING_THEME,
    ...theme,
    primaryColor: isHexColor(theme?.primaryColor)
      ? theme.primaryColor
      : DEFAULT_BOOKING_THEME.primaryColor,
    backgroundColor: isHexColor(theme?.backgroundColor) ? theme.backgroundColor : null,
    logoUrl: businessImageUrl(theme?.logoUrl || DEFAULT_BOOKING_THEME.logoUrl),
    bannerUrl: businessImageUrl(theme?.bannerUrl || DEFAULT_BOOKING_THEME.bannerUrl),
  };
}
