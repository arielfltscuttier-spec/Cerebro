import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const pyCurrencyFormatter = new Intl.NumberFormat('es-PY', {
  maximumFractionDigits: 0,
});

export function formatGs(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Gs ${pyCurrencyFormatter.format(safe)}`;
}

export function parseStrictAmount(
  raw: FormDataEntryValue | string | null,
  options: { allowZero?: boolean; allowNegative?: boolean } = {}
): number | null {
  if (raw === null) return null;
  const str = String(raw).trim();
  if (str === '') return null;
  const num = Number(str);
  if (!Number.isFinite(num)) return null;
  if (!options.allowZero && num === 0) return null;
  if (!options.allowNegative && num < 0) return null;
  return num;
}
