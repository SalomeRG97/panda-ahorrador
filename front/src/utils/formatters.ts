const copFormatter = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function toSafeNumber(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  const num = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(num) ? num : 0;
}

export function formatCurrency(value: number | string | null | undefined): string {
  if (value == null || value === '') return '$\u00A00';
  const num = toSafeNumber(value);
  return copFormatter.format(num).replace(/\s/g, '\u00A0');
}

/**
 * Devuelve la fecha actual en formato YYYY-MM-DD en la zona horaria America/Bogota (UTC-5),
 * evitando el desfase al día siguiente que ocurría después de las 19:00 con toISOString().
 */
export function getBogotaTodayISO(referenceDate: Date = new Date()): string {
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(referenceDate);
    return formatted.slice(0, 10);
  } catch {
    const bogota = new Date(referenceDate.getTime() - 5 * 60 * 60 * 1000);
    const y = bogota.getUTCFullYear();
    const m = String(bogota.getUTCMonth() + 1).padStart(2, '0');
    const d = String(bogota.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}

export const EXPENSES_UPDATED_EVENT = 'panda:expenses-updated';

export function notifyExpensesChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EXPENSES_UPDATED_EVENT));
  }
}
