import { addMonths, type Month, monthOf } from "@/shared/month";

// Mesma regra do Nossas Contas (modules/finance/cards.ts). Se mudar lá, mude aqui.
const daysIn = (month: Month) => new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();

/** Sugestão para cartão sem dia de fechamento: uns 7 dias antes de vencer. */
export const defaultClosing = (dueDay: number) => (dueDay > 7 ? dueDay - 7 : dueDay + 23);

/** Mês em que vence a fatura da compra. No dia do fechamento já vai para a seguinte. */
export function firstBill(boughtOn: string, dueDay: number, closingDay: number): Month {
  const month = monthOf(boughtOn);
  const closed = Number(boughtOn.slice(8, 10)) >= Math.min(closingDay, daysIn(month)) ? 1 : 0;
  return addMonths(month, closed + (closingDay < dueDay ? 0 : 1));
}
