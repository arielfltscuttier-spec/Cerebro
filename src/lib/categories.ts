export const CATEGORIES = [
  'Supermercado',
  'Combustible',
  'Restaurantes',
  'Salud',
  'Educación',
  'Servicios',
  'Transporte',
  'Ocio',
  'Ropa',
  'Hogar',
  'Transferencia',
  'Ahorro',
  'Deudas',
  'Salario',
  'Otros ingresos',
  'Varios',
] as const;

export type Category = (typeof CATEGORIES)[number];
