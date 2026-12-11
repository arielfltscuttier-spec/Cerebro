import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { format, parseISO } from 'date-fns';
import { db } from './firebase';
import { formatGs, formatMoney, normalizeCurrency, toPYG } from './format';
import type {
  Account,
  Budget,
  Card,
  Debt,
  FxRates,
  RecurringPayment,
  SavingsGoal,
  Transaction,
} from '../types';

function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function fetchUserCollection<T extends { id: string }>(
  collectionName: string,
  uid: string
): Promise<T[]> {
  const snap = await getDocs(
    query(collection(db, collectionName), where('ownerId', '==', uid))
  );
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
}

const ACCOUNT_TYPE_LABELS: Record<Account['type'], string> = {
  bank: 'Banco',
  savings: 'Ahorro',
  wallet: 'Billetera',
  cash: 'Efectivo / Caja',
};

export async function exportUserDataToExcel(uid: string, fxRates: FxRates): Promise<void> {
  const [
    ExcelJSModule,
    transactions,
    accounts,
    cards,
    budgets,
    goals,
    debts,
    recurringPayments,
  ] = await Promise.all([
    import('exceljs'),
    fetchUserCollection<Transaction>('transactions', uid),
    fetchUserCollection<Account>('accounts', uid),
    fetchUserCollection<Card>('cards', uid),
    fetchUserCollection<Budget>('budgets', uid),
    fetchUserCollection<SavingsGoal>('savings_goals', uid),
    fetchUserCollection<Debt>('debts', uid),
    fetchUserCollection<RecurringPayment>('recurring_payments', uid),
  ]);

  const ExcelJS = ExcelJSModule.default || ExcelJSModule;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Mapa Maestro';
  workbook.created = new Date();

  const sourceNames = new Map<string, string>();
  for (const acc of accounts) sourceNames.set(acc.id, acc.name);
  for (const card of cards) sourceNames.set(card.id, `Tarjeta: ${card.name}`);

  const styleHeader = (sheet: { getRow: (n: number) => any }) => {
    const headerRow = sheet.getRow(1);
    headerRow.font = { bold: true };
  };

  // 1. Transacciones
  const txSheet = workbook.addWorksheet('Transacciones');
  txSheet.columns = [
    { header: 'Fecha', key: 'date', width: 14 },
    { header: 'Descripción', key: 'description', width: 34 },
    { header: 'Categoría', key: 'category', width: 18 },
    { header: 'Comercio', key: 'merchant', width: 20 },
    { header: 'Tipo', key: 'type', width: 12 },
    { header: 'Monto', key: 'amount', width: 16, style: { numFmt: '#,##0.##' } },
    { header: 'Moneda', key: 'currency', width: 10 },
    { header: 'Monto (PYG)', key: 'amountPyg', width: 18, style: { numFmt: '#,##0' } },
    { header: 'Cuenta / Tarjeta', key: 'account', width: 22 },
    { header: 'Etiquetas', key: 'tags', width: 20 },
  ];
  const sortedTxs = [...transactions].sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || ''))
  );
  for (const tx of sortedTxs) {
    const cur = normalizeCurrency(tx.currency);
    const amountNum = Number(tx.amount) || 0;
    const pygNum = Math.round(toPYG(amountNum, cur, fxRates));
    txSheet.addRow({
      date: typeof tx.date === 'string' ? tx.date.slice(0, 10) : '',
      description: tx.description || '',
      category: tx.category || '',
      merchant: tx.merchant || '',
      type: tx.type === 'income' ? 'Ingreso' : 'Gasto',
      amount: amountNum,
      currency: cur,
      amountPyg: pygNum,
      account: sourceNames.get(tx.accountId) || tx.accountId || '',
      tags: Array.isArray(tx.tags) ? tx.tags.join(', ') : '',
    });
  }
  styleHeader(txSheet);

  // 2. Cuentas
  const accSheet = workbook.addWorksheet('Cuentas');
  accSheet.columns = [
    { header: 'Nombre', key: 'name', width: 26 },
    { header: 'Tipo', key: 'type', width: 18 },
    { header: 'Saldo', key: 'balance', width: 18, style: { numFmt: '#,##0.##' } },
    { header: 'Moneda', key: 'currency', width: 10 },
    { header: 'Saldo (PYG)', key: 'balancePyg', width: 18, style: { numFmt: '#,##0' } },
  ];
  for (const acc of accounts) {
    const cur = normalizeCurrency(acc.currency);
    const balanceNum = Number(acc.balance) || 0;
    accSheet.addRow({
      name: acc.name || '',
      type: ACCOUNT_TYPE_LABELS[acc.type] || acc.type,
      balance: balanceNum,
      currency: cur,
      balancePyg: Math.round(toPYG(balanceNum, cur, fxRates)),
    });
  }
  styleHeader(accSheet);

  // 3. Tarjetas
  const cardSheet = workbook.addWorksheet('Tarjetas');
  cardSheet.columns = [
    { header: 'Nombre', key: 'name', width: 24 },
    { header: 'Límite', key: 'limit', width: 18, style: { numFmt: '#,##0.##' } },
    { header: 'Saldo Actual', key: 'currentBalance', width: 18, style: { numFmt: '#,##0.##' } },
    { header: 'Disponible', key: 'available', width: 18, style: { numFmt: '#,##0.##' } },
    { header: 'Moneda', key: 'currency', width: 10 },
    { header: 'Deuda (PYG)', key: 'debtPyg', width: 18, style: { numFmt: '#,##0' } },
    { header: 'Día Cierre', key: 'closingDay', width: 12 },
    { header: 'Día Vencimiento', key: 'dueDay', width: 16 },
    { header: 'Fecha Vencimiento', key: 'dueDate', width: 18 },
  ];
  for (const card of cards) {
    const cur = normalizeCurrency(card.currency);
    const limitNum = Number(card.limit) || 0;
    const balanceNum = Number(card.currentBalance) || 0;
    cardSheet.addRow({
      name: card.name || '',
      limit: limitNum,
      currentBalance: balanceNum,
      available: limitNum - balanceNum,
      currency: cur,
      debtPyg: Math.round(toPYG(balanceNum, cur, fxRates)),
      closingDay: typeof card.closingDay === 'number' ? card.closingDay : '',
      dueDay: typeof card.dueDay === 'number' ? card.dueDay : '',
      dueDate: card.dueDate || '',
    });
  }
  styleHeader(cardSheet);

  // 4. Presupuestos
  const budgetSheet = workbook.addWorksheet('Presupuestos');
  budgetSheet.columns = [
    { header: 'Categoría', key: 'category', width: 24 },
    { header: 'Límite Mensual (PYG)', key: 'monthlyLimit', width: 22, style: { numFmt: '#,##0' } },
  ];
  for (const budget of budgets) {
    budgetSheet.addRow({
      category: budget.category || '',
      monthlyLimit: Number(budget.monthlyLimit) || 0,
    });
  }
  styleHeader(budgetSheet);

  // 5. Metas
  const goalsSheet = workbook.addWorksheet('Metas');
  goalsSheet.columns = [
    { header: 'Nombre', key: 'name', width: 26 },
    { header: 'Ahorrado', key: 'currentAmount', width: 18, style: { numFmt: '#,##0.##' } },
    { header: 'Objetivo', key: 'targetAmount', width: 18, style: { numFmt: '#,##0.##' } },
    { header: 'Falta', key: 'remaining', width: 18, style: { numFmt: '#,##0.##' } },
    { header: 'Moneda', key: 'currency', width: 10 },
    { header: 'Fecha Objetivo', key: 'targetDate', width: 16 },
    { header: 'Cuenta Vinculada', key: 'account', width: 22 },
  ];
  for (const goal of goals) {
    const cur = normalizeCurrency(goal.currency);
    const currentNum = Number(goal.currentAmount) || 0;
    const targetNum = Number(goal.targetAmount) || 0;
    goalsSheet.addRow({
      name: goal.name || '',
      currentAmount: currentNum,
      targetAmount: targetNum,
      remaining: Math.max(0, targetNum - currentNum),
      currency: cur,
      targetDate: goal.targetDate || '',
      account: goal.accountId ? sourceNames.get(goal.accountId) || goal.accountId : '',
    });
  }
  styleHeader(goalsSheet);

  // 6. Deudas
  const debtsSheet = workbook.addWorksheet('Deudas');
  debtsSheet.columns = [
    { header: 'Nombre', key: 'name', width: 24 },
    { header: 'Tipo', key: 'direction', width: 18 },
    { header: 'Contraparte', key: 'counterparty', width: 22 },
    { header: 'Capital Inicial', key: 'principal', width: 18, style: { numFmt: '#,##0.##' } },
    { header: 'Saldo Pendiente', key: 'balance', width: 18, style: { numFmt: '#,##0.##' } },
    { header: 'Moneda', key: 'currency', width: 10 },
    { header: 'Saldo (PYG)', key: 'balancePyg', width: 18, style: { numFmt: '#,##0' } },
    { header: 'Tasa Anual (%)', key: 'interestRate', width: 15, style: { numFmt: '0.##' } },
    { header: 'Cuota', key: 'installmentAmount', width: 16, style: { numFmt: '#,##0.##' } },
    { header: 'Cuotas Pagadas', key: 'installmentsPaid', width: 15 },
    { header: 'Total Cuotas', key: 'installmentsTotal', width: 14 },
    { header: 'Día Venc.', key: 'dueDay', width: 12 },
    { header: 'Notas', key: 'notes', width: 28 },
  ];
  for (const debt of debts) {
    const cur = normalizeCurrency(debt.currency);
    const principalNum = Number(debt.principal) || 0;
    const balanceNum = Number(debt.balance) || 0;
    debtsSheet.addRow({
      name: debt.name || '',
      direction: debt.direction === 'i_owe' ? 'Lo que debo' : 'Me deben',
      counterparty: debt.counterparty || '',
      principal: principalNum,
      balance: balanceNum,
      currency: cur,
      balancePyg: Math.round(toPYG(balanceNum, cur, fxRates)),
      interestRate: typeof debt.interestRate === 'number' ? debt.interestRate : '',
      installmentAmount: typeof debt.installmentAmount === 'number' ? debt.installmentAmount : '',
      installmentsPaid: typeof debt.installmentsPaid === 'number' ? debt.installmentsPaid : '',
      installmentsTotal: typeof debt.installmentsTotal === 'number' ? debt.installmentsTotal : '',
      dueDay: typeof debt.dueDay === 'number' ? debt.dueDay : '',
      notes: debt.notes || '',
    });
  }
  styleHeader(debtsSheet);

  // 7. Pagos recurrentes
  const recSheet = workbook.addWorksheet('Pagos recurrentes');
  recSheet.columns = [
    { header: 'Nombre', key: 'name', width: 24 },
    { header: 'Categoría', key: 'category', width: 18 },
    { header: 'Monto', key: 'amount', width: 18, style: { numFmt: '#,##0.##' } },
    { header: 'Moneda', key: 'currency', width: 10 },
    { header: 'Monto (PYG)', key: 'amountPyg', width: 18, style: { numFmt: '#,##0' } },
    { header: 'Día Vencimiento', key: 'dueDay', width: 16 },
    { header: 'Activo', key: 'isActive', width: 10 },
    { header: 'Último Mes Pagado', key: 'lastPaidMonth', width: 18 },
    { header: 'Cuenta', key: 'account', width: 22 },
  ];
  for (const rp of recurringPayments) {
    const cur = normalizeCurrency(rp.currency);
    const amountNum = Number(rp.amount) || 0;
    recSheet.addRow({
      name: rp.name || '',
      category: rp.category || '',
      amount: amountNum,
      currency: cur,
      amountPyg: Math.round(toPYG(amountNum, cur, fxRates)),
      dueDay: Number(rp.dueDay) || 1,
      isActive: rp.isActive ? 'Sí' : 'No',
      lastPaidMonth: rp.lastPaidMonth || '',
      account: rp.accountId ? sourceNames.get(rp.accountId) || rp.accountId : '',
    });
  }
  styleHeader(recSheet);

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const dateStamp = format(new Date(), 'yyyy-MM-dd');
  triggerFileDownload(blob, `mapa-maestro-${dateStamp}.xlsx`);
}

export async function exportMonthlyPdfReport(
  uid: string,
  monthKey: string, // yyyy-MM
  fxRates: FxRates
): Promise<void> {
  const [{ jsPDF }, autoTableModule, transactions, budgets, accounts, cards] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    fetchUserCollection<Transaction>('transactions', uid),
    fetchUserCollection<Budget>('budgets', uid),
    fetchUserCollection<Account>('accounts', uid),
    fetchUserCollection<Card>('cards', uid),
  ]);

  const autoTable = autoTableModule.default ?? autoTableModule.autoTable;

  const sourceNames = new Map<string, string>();
  for (const acc of accounts) sourceNames.set(acc.id, acc.name);
  for (const card of cards) sourceNames.set(card.id, `Tarjeta: ${card.name}`);

  const monthTxs = transactions
    .filter((tx) => {
      if (typeof tx.date !== 'string') return false;
      if (tx.date.startsWith(monthKey)) return true;
      try {
        return format(parseISO(tx.date), 'yyyy-MM') === monthKey;
      } catch {
        return false;
      }
    })
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  let totalIncomePYG = 0;
  let totalExpensePYG = 0;
  const byCategory: Record<string, { expensePYG: number; count: number }> = {};

  for (const tx of monthTxs) {
    const cur = normalizeCurrency(tx.currency);
    const absPYG = toPYG(Math.abs(tx.amount), cur, fxRates);
    const isIncome = tx.type === 'income' || tx.amount > 0;
    if (isIncome) {
      totalIncomePYG += absPYG;
    } else {
      const cat = tx.category || 'Varios';
      if (cat.trim().toLowerCase() === 'ahorro') continue;
      totalExpensePYG += absPYG;
      if (!byCategory[cat]) byCategory[cat] = { expensePYG: 0, count: 0 };
      byCategory[cat].expensePYG += absPYG;
      byCategory[cat].count += 1;
    }
  }

  const netPYG = totalIncomePYG - totalExpensePYG;

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const [yearPart, monthPart] = monthKey.split('-');
  const displayMonth = monthPart && yearPart ? `${monthPart}/${yearPart}` : monthKey;

  // Title & Summary Header
  pdf.setFontSize(18);
  pdf.setTextColor(30, 41, 59);
  pdf.text(`Mapa Maestro - Resumen Mensual (${displayMonth})`, 14, 18);

  pdf.setFontSize(9);
  pdf.setTextColor(100, 116, 139);
  pdf.text(
    `Generado el ${format(new Date(), 'dd/MM/yyyy HH:mm')}  |  Tipo de cambio: USD ${formatGs(fxRates.USD)} · BRL ${formatGs(fxRates.BRL)}`,
    14,
    24
  );

  // Summary Table
  autoTable(pdf, {
    startY: 29,
    head: [['Ingresos del mes', 'Gastos del mes', 'Balance neto', 'Movimientos']],
    body: [
      [
        formatGs(Math.round(totalIncomePYG)),
        formatGs(Math.round(totalExpensePYG)),
        formatGs(Math.round(netPYG)),
        String(monthTxs.length),
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [79, 70, 229], textColor: 255, fontStyle: 'bold' },
    styles: { fontSize: 10, cellPadding: 3 },
  });

  const getNextY = (fallback: number): number => {
    const last = (pdf as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
    return (last?.finalY ?? fallback) + 8;
  };

  // Category Totals
  const categoryRows = Object.entries(byCategory)
    .sort((a, b) => b[1].expensePYG - a[1].expensePYG)
    .map(([category, info]) => {
      const share = totalExpensePYG > 0 ? `${Math.round((info.expensePYG / totalExpensePYG) * 100)}%` : '0%';
      return [category, String(info.count), formatGs(Math.round(info.expensePYG)), share];
    });

  let y = getNextY(48);
  pdf.setFontSize(12);
  pdf.setTextColor(30, 41, 59);
  pdf.text('Totales de Gasto por Categoría', 14, y);

  autoTable(pdf, {
    startY: y + 3,
    head: [['Categoría', 'Movimientos', 'Total (Gs)', '% del gasto']],
    body:
      categoryRows.length > 0
        ? categoryRows
        : [['Sin gastos registrados en este mes', '0', formatGs(0), '0%']],
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59], textColor: 255 },
    styles: { fontSize: 9 },
  });

  // Budgets Section
  if (budgets.length > 0) {
    y = getNextY(90);
    if (y > 250) {
      pdf.addPage();
      y = 18;
    }
    pdf.setFontSize(12);
    pdf.setTextColor(30, 41, 59);
    pdf.text('Presupuestos del Mes', 14, y);

    const budgetRows = budgets.map((b) => {
      const spent = byCategory[b.category]?.expensePYG ?? 0;
      const pct = b.monthlyLimit > 0 ? Math.round((spent / b.monthlyLimit) * 100) : 0;
      const status = pct >= 100 ? 'Excedido' : pct >= 80 ? 'Alerta' : 'En orden';
      return [
        b.category,
        formatGs(Math.round(spent)),
        formatGs(Math.round(b.monthlyLimit)),
        `${pct}%`,
        status,
      ];
    });

    autoTable(pdf, {
      startY: y + 3,
      head: [['Categoría', 'Gastado', 'Límite Mensual', 'Uso', 'Estado']],
      body: budgetRows,
      theme: 'striped',
      headStyles: { fillColor: [30, 41, 59], textColor: 255 },
      styles: { fontSize: 9 },
    });
  }

  // Transactions List
  y = getNextY(130);
  if (y > 245) {
    pdf.addPage();
    y = 18;
  }
  pdf.setFontSize(12);
  pdf.setTextColor(30, 41, 59);
  pdf.text('Lista de Movimientos', 14, y);

  const txRows = monthTxs.map((tx) => {
    const cur = normalizeCurrency(tx.currency);
    const absOrig = Math.abs(tx.amount);
    const absPyg = Math.round(toPYG(absOrig, cur, fxRates));
    const isIncome = tx.type === 'income' || tx.amount > 0;
    const sign = isIncome ? '+' : '-';
    const amountLabel =
      cur !== 'PYG'
        ? `${sign} ${formatGs(absPyg)} (${formatMoney(absOrig, cur)})`
        : `${sign} ${formatGs(absPyg)}`;
    return [
      typeof tx.date === 'string' ? tx.date.slice(0, 10) : '',
      tx.description || '',
      tx.merchant || '-',
      tx.category || 'Varios',
      sourceNames.get(tx.accountId) || '-',
      amountLabel,
    ];
  });

  autoTable(pdf, {
    startY: y + 3,
    head: [['Fecha', 'Descripción', 'Comercio', 'Categoría', 'Cuenta/Tarjeta', 'Monto']],
    body:
      txRows.length > 0
        ? txRows
        : [['-', 'No hay movimientos registrados en el mes seleccionado.', '-', '-', '-', '-']],
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59], textColor: 255 },
    styles: { fontSize: 8, cellPadding: 2 },
    columnStyles: {
      0: { cellWidth: 22 },
      5: { halign: 'right' },
    },
  });

  pdf.save(`resumen-mensual-${monthKey}.pdf`);
}

const BACKUP_COLLECTIONS = [
  'accounts',
  'transactions',
  'pending_transactions',
  'cards',
  'envelopes',
  'benefits',
  'recurring_payments',
  'budgets',
  'assets',
  'net_worth_snapshots',
  'savings_goals',
  'debts',
  'grocery_receipts',
  'documents',
] as const;

export async function downloadJsonBackup(uid: string): Promise<number> {
  const [userSnap, ...collectionResults] = await Promise.all([
    getDoc(doc(db, 'users', uid)),
    ...BACKUP_COLLECTIONS.map(async (colName) => {
      const snap = await getDocs(
        query(collection(db, colName), where('ownerId', '==', uid))
      );
      return [
        colName,
        snap.docs.map((d) => ({ id: d.id, ...d.data() })),
      ] as const;
    }),
  ]);

  const collections: Record<string, Array<Record<string, unknown>>> = {};
  let totalDocs = userSnap.exists() ? 1 : 0;

  for (const [colName, docs] of collectionResults) {
    collections[colName] = docs;
    totalDocs += docs.length;
  }

  const backupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    uid,
    profile: userSnap.exists() ? { id: userSnap.id, ...userSnap.data() } : null,
    collections,
  };

  const jsonString = JSON.stringify(backupPayload, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
  const dateStamp = format(new Date(), 'yyyy-MM-dd');
  triggerFileDownload(blob, `respaldo-mapa-maestro-${dateStamp}.json`);

  return totalDocs;
}
