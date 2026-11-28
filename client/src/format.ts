// Money display rule (UI-specs.md v2.0, "Typography" and "Colors"): two decimals, thousands separators,
// and a true minus sign (U+2212) for negative values. Colour is applied separately and never carries meaning alone.
const moneyFormatter = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatMoney(value: string | number | null | undefined): string {
  const amount = Number(value ?? 0);
  if (!Number.isFinite(amount)) return "0.00";
  const formatted = moneyFormatter.format(Math.abs(amount));
  return amount < 0 && formatted !== "0.00" ? `−${formatted}` : formatted;
}

export function toNumber(value: string | number | null | undefined): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount : 0;
}

export function calendarDate(isoDate: string | null | undefined): string {
  return isoDate ? isoDate.slice(0, 10) : "";
}
