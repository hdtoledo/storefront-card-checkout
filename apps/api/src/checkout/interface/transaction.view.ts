import type { DeliveryStatus, TransactionDetails, TransactionStatus } from '../domain/transaction';

export interface TransactionView {
  id: string;
  reference: string;
  status: TransactionStatus;
  statusMessage: string | null;
  quantity: number;
  amounts: {
    productCents: number;
    baseFeeCents: number;
    deliveryFeeCents: number;
    totalCents: number;
  };
  product: { id: string; name: string; imageUrl: string };
  customer: { fullName: string; email: string };
  delivery: {
    id: string;
    status: DeliveryStatus;
    address: string;
    city: string;
    region: string;
  };
  createdAt: string;
}

export interface DeliveryView {
  id: string;
  transactionId: string;
  status: DeliveryStatus;
  productId: string;
  quantity: number;
  address: string;
  city: string;
  region: string;
}

/** a***@dominio.com: el correo completo no se devuelve en consultas por id. */
export function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  return `${local.slice(0, 1)}***@${domain}`;
}

export function toTransactionView({
  transaction,
  customer,
  delivery,
  product,
}: TransactionDetails): TransactionView {
  return {
    id: transaction.id,
    reference: transaction.reference,
    status: transaction.status,
    statusMessage: transaction.statusMessage,
    quantity: transaction.quantity,
    amounts: {
      productCents: transaction.productAmountCents,
      baseFeeCents: transaction.baseFeeCents,
      deliveryFeeCents: transaction.deliveryFeeCents,
      totalCents: transaction.totalCents,
    },
    product,
    customer: { fullName: customer.fullName, email: maskEmail(customer.email) },
    delivery: {
      id: delivery.id,
      status: delivery.status,
      address: delivery.address,
      city: delivery.city,
      region: delivery.region,
    },
    createdAt: transaction.createdAt.toISOString(),
  };
}

export function toDeliveryView({ delivery }: TransactionDetails): DeliveryView {
  return {
    id: delivery.id,
    transactionId: delivery.transactionId,
    status: delivery.status,
    productId: delivery.productId,
    quantity: delivery.quantity,
    address: delivery.address,
    city: delivery.city,
    region: delivery.region,
  };
}
