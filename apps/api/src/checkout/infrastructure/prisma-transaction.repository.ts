import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import type {
  FinalizeCommand,
  NewCheckout,
  TransactionRepository,
} from '../application/ports/transaction.repository';
import type { TransactionDetails } from '../domain/transaction';

const TX_OPTIONS = { maxWait: 5000, timeout: 10000 } as const;

const include = {
  product: { select: { id: true, name: true, imageUrl: true } },
  customer: true,
  delivery: true,
} satisfies Prisma.TransactionInclude;

type TransactionRow = Prisma.TransactionGetPayload<{ include: typeof include }>;

class InsufficientStock extends Error {}

function toDetails(row: TransactionRow): TransactionDetails {
  if (!row.delivery) {
    throw new Error(`La transacción ${row.id} no tiene entrega asociada`);
  }
  const { product, customer, delivery, ...transaction } = row;
  return {
    transaction: {
      id: transaction.id,
      reference: transaction.reference,
      productId: transaction.productId,
      customerId: transaction.customerId,
      quantity: transaction.quantity,
      productAmountCents: transaction.productAmountCents,
      baseFeeCents: transaction.baseFeeCents,
      deliveryFeeCents: transaction.deliveryFeeCents,
      totalCents: transaction.totalCents,
      status: transaction.status,
      statusMessage: transaction.statusMessage,
      gatewayTransactionId: transaction.gatewayTransactionId,
      stockReserved: transaction.stockReserved,
      chargeAttemptedAt: transaction.chargeAttemptedAt,
      createdAt: transaction.createdAt,
    },
    customer: {
      id: customer.id,
      fullName: customer.fullName,
      email: customer.email,
      phone: customer.phone,
    },
    delivery: {
      id: delivery.id,
      transactionId: delivery.transactionId,
      productId: delivery.productId,
      quantity: delivery.quantity,
      address: delivery.address,
      city: delivery.city,
      region: delivery.region,
      phone: delivery.phone,
      status: delivery.status,
    },
    product,
  };
}

@Injectable()
export class PrismaTransactionRepository implements TransactionRepository {
  private readonly logger = new Logger(PrismaTransactionRepository.name);

  constructor(private readonly prisma: PrismaService) {}

  async createIfAbsent(input: NewCheckout) {
    const existing = await this.findByIdempotencyKey(input.idempotencyKey);
    if (existing) return { details: existing, created: false };

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        // Un cliente por compra: no se reescriben los datos de otra compra con el mismo email.
        const customer = await tx.customer.create({ data: input.customer });
        return tx.transaction.create({
          data: {
            reference: input.reference,
            idempotencyKey: input.idempotencyKey,
            productId: input.productId,
            customerId: customer.id,
            quantity: input.quantity,
            ...input.amounts,
            delivery: {
              create: {
                customerId: customer.id,
                productId: input.productId,
                quantity: input.quantity,
                ...input.delivery,
              },
            },
          },
          include,
        });
      }, TX_OPTIONS);
      return { details: toDetails(created), created: true };
    } catch (error) {
      // Carrera de dos solicitudes con la misma clave: gana una, la otra devuelve la ganadora.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const winner = await this.findByIdempotencyKey(input.idempotencyKey);
        if (winner) return { details: winner, created: false };
      }
      throw error;
    }
  }

  async findById(id: string): Promise<TransactionDetails | null> {
    const row = await this.prisma.transaction.findUnique({ where: { id }, include });
    return row ? toDetails(row) : null;
  }

  async findStale(olderThan: Date, limit: number): Promise<TransactionDetails[]> {
    // Usa el índice (status, createdAt); el límite acota el lote.
    const rows = await this.prisma.transaction.findMany({
      where: { status: 'PENDING', createdAt: { lt: olderThan } },
      // updatedAt: lo que ya se intentó reconciliar pasa al final, así el barrido rota.
      orderBy: { updatedAt: 'asc' },
      take: limit,
      include,
    });
    return rows.map(toDetails);
  }

  async claimCharge(transactionId: string, staleBefore: Date): Promise<boolean> {
    // UPDATE condicional: solo una solicitud concurrente obtiene count = 1.
    const claimed = await this.prisma.transaction.updateMany({
      where: {
        id: transactionId,
        status: 'PENDING',
        OR: [{ chargeAttemptedAt: null }, { chargeAttemptedAt: { lt: staleBefore } }],
      },
      data: { chargeAttemptedAt: new Date(), version: { increment: 1 } },
    });
    return claimed.count === 1;
  }

  async reserveStock(transactionId: string): Promise<boolean> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        // El UPDATE condicional serializa solicitudes concurrentes: solo una "reclama" la reserva.
        const claimed = await tx.transaction.updateMany({
          where: { id: transactionId, stockReserved: false, status: 'PENDING' },
          data: { stockReserved: true, version: { increment: 1 } },
        });
        if (claimed.count === 0) {
          const current = await tx.transaction.findUnique({
            where: { id: transactionId },
            select: { stockReserved: true },
          });
          return current?.stockReserved === true;
        }

        const { productId, quantity } = await tx.transaction.findUniqueOrThrow({
          where: { id: transactionId },
          select: { productId: true, quantity: true },
        });
        const decremented = await tx.product.updateMany({
          where: { id: productId, stock: { gte: quantity } },
          data: { stock: { decrement: quantity } },
        });
        if (decremented.count === 0) throw new InsufficientStock();
        return true;
      }, TX_OPTIONS);
    } catch (error) {
      if (error instanceof InsufficientStock) return false; // la transacción se revirtió completa
      throw error;
    }
  }

  async attachGatewayTransaction(transactionId: string, gatewayTransactionId: string): Promise<void> {
    await this.prisma.transaction.updateMany({
      where: { id: transactionId, gatewayTransactionId: null },
      data: { gatewayTransactionId },
    });
  }

  async finalize(command: FinalizeCommand): Promise<TransactionDetails> {
    await this.prisma.$transaction(async (tx) => {
      const cutoff = command.onlyIfStaleBefore;
      const closed = await tx.transaction.updateMany({
        where: {
          id: command.transactionId,
          status: 'PENDING',
          // Expiración: la misma fila decide; un cobro reclamado o registrado después bloquea el cierre.
          ...(cutoff && {
            gatewayTransactionId: null,
            OR: [
              { chargeAttemptedAt: null, createdAt: { lt: cutoff } },
              { chargeAttemptedAt: { lt: cutoff } },
            ],
          }),
        },
        data: {
          status: command.status,
          statusMessage: command.statusMessage,
          version: { increment: 1 },
        },
      });
      if (closed.count === 0) {
        await this.warnIfLateApproval(tx, command);
        return; // ya cerrada por otra solicitud: no repetir efectos
      }

      await tx.delivery.update({
        where: { transactionId: command.transactionId },
        data: { status: command.deliveryStatus },
      });

      if (command.releaseStock) {
        const { productId, quantity, stockReserved } = await tx.transaction.findUniqueOrThrow({
          where: { id: command.transactionId },
          select: { productId: true, quantity: true, stockReserved: true },
        });
        if (stockReserved) {
          await tx.product.update({
            where: { id: productId },
            data: { stock: { increment: quantity } },
          });
          await tx.transaction.update({
            where: { id: command.transactionId },
            data: { stockReserved: false },
          });
        }
      }
    }, TX_OPTIONS);

    const details = await this.findById(command.transactionId);
    if (!details) throw new Error(`La transacción ${command.transactionId} no existe`);
    return details;
  }

  async markReconcileAttempt(transactionId: string): Promise<void> {
    await this.prisma.transaction.updateMany({
      where: { id: transactionId, status: 'PENDING' },
      data: { updatedAt: new Date() },
    });
  }

  /** Un cobro aprobado sobre una transacción ya cerrada otra vez exige revisión (reembolso). */
  private async warnIfLateApproval(
    tx: Prisma.TransactionClient,
    command: FinalizeCommand,
  ): Promise<void> {
    if (command.status !== 'APPROVED') return;
    const current = await tx.transaction.findUnique({
      where: { id: command.transactionId },
      select: { status: true, gatewayTransactionId: true },
    });
    if (current && current.status !== 'APPROVED') {
      this.logger.error(
        `Cobro APPROVED sobre una transacción ya ${current.status}: requiere revisión/reembolso ` +
          `(transactionId=${command.transactionId}, gatewayTransactionId=${current.gatewayTransactionId ?? 'n/d'})`,
      );
    }
  }

  async findByIdempotencyKey(idempotencyKey: string): Promise<TransactionDetails | null> {
    const row = await this.prisma.transaction.findUnique({ where: { idempotencyKey }, include });
    return row ? toDetails(row) : null;
  }
}
