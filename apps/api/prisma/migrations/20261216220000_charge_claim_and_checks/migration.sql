-- Un cliente por compra: el email deja de ser único y pasa a índice.
DROP INDEX "Customer_email_key";
CREATE INDEX "Customer_email_idx" ON "Customer"("email");

-- Reclamo atómico del intento de cobro (evita doble cobro en pagos concurrentes).
ALTER TABLE "Transaction" ADD COLUMN "chargeAttemptedAt" TIMESTAMP(3);

-- Invariantes a nivel de base de datos.
ALTER TABLE "Product" ADD CONSTRAINT "Product_stock_non_negative" CHECK ("stock" >= 0);
ALTER TABLE "Product" ADD CONSTRAINT "Product_price_positive" CHECK ("priceCents" > 0);
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_total_positive" CHECK ("totalCents" > 0);
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_quantity_positive" CHECK ("quantity" > 0);
