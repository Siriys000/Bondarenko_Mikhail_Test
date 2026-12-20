export type ItemStatus = 'matched' | 'pending';

export type OrderProcessingStatus =
  | 'received'
  | 'in_review'
  | 'awaiting_approval'
  | 'ready_for_payment'
  | 'in_fulfillment'
  | 'completed';

export type PaymentStatus = 'not_billed' | 'unpaid' | 'partially_paid' | 'paid';

export interface PayerInfo {
  name: string;
  inn: string;
  kpp: string;
  address: string;
  email: string;
  isFictional: boolean;
  note: string;
}

export interface InvoiceInfo {
  number: string;
  filename: string;
  url: string;
  isTraining: boolean;
  note: string;
}

export interface OrderItem {
  id: number;
  clientName: string;
  supplierName: string | null;
  supplierSku: string | null;
  quantity: number;
  unit: string;
  unitPriceKopecks: number | null;
  lineTotalKopecks: number | null;
  shippingEta: string | null;
  status: ItemStatus;
}

export interface OrderData {
  number: string;
  paymentStatus: PaymentStatus;
  processedCount: number;
  totalCount: number;
  currency: string;
  totalKopecks: number;
  payer: PayerInfo;
  invoice: InvoiceInfo;
  items: OrderItem[];
  processingNote: string;
}

export interface OrderStatusDefinition {
  id: OrderProcessingStatus;
  step: number;
  label: string;
  shortLabel: string;
  badgeTone: 'slate' | 'blue' | 'amber' | 'indigo' | 'emerald';
  title: string;
  summary: string;
  buyerActionRequired: boolean;
  buyerActionTitle: string | null;
  buyerActionDescription: string | null;
  nextStepHint: string;
  defaultPaymentStatus: PaymentStatus;
  invoiceHint: string;
  primaryCtaLabel: string;
  secondaryCtaLabel?: string;
}

export interface PaymentStatusDefinition {
  id: PaymentStatus;
  label: string;
  shortLabel: string;
  description: string;
  tone: 'slate' | 'amber' | 'blue' | 'emerald';
}
