import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Precios en centavos de COP. Las imágenes viven en el front (public/products).
const products = [
  {
    name: 'Auriculares Nimbus ANC',
    description: 'Inalámbricos con cancelación activa de ruido y 40 horas de batería.',
    priceCents: 249_900_00,
    stock: 12,
    imageUrl: '/products/headphones.webp',
  },
  {
    name: 'Teclado mecánico Forge 75',
    description: 'Formato 75 %, switches lineales intercambiables y conexión triple.',
    priceCents: 389_000_00,
    stock: 8,
    imageUrl: '/products/keyboard.webp',
  },
  {
    name: 'Monitor Lumen 27" QHD',
    description: 'Panel IPS 165 Hz, cobertura sRGB 100 % y base ajustable en altura.',
    priceCents: 1_150_000_00,
    stock: 5,
    imageUrl: '/products/monitor.webp',
  },
  {
    name: 'Mouse Aero Pro',
    description: 'Ultraligero de 58 g, sensor de 26 000 DPI y 80 horas de autonomía.',
    priceCents: 169_900_00,
    stock: 20,
    imageUrl: '/products/mouse.webp',
  },
  {
    name: 'Webcam Vista 4K',
    description: 'Enfoque automático, corrección de luz y micrófono con reducción de eco.',
    priceCents: 299_000_00,
    stock: 3,
    imageUrl: '/products/webcam.webp',
  },
  {
    name: 'Hub USB-C Atlas 9 en 1',
    description: 'HDMI 4K, lector SD, Ethernet gigabit y carga de 100 W.',
    priceCents: 179_000_00,
    stock: 15,
    imageUrl: '/products/hub.webp',
  },
];

async function main(): Promise<void> {
  const existing = await prisma.product.count();
  if (existing > 0) {
    console.log(`Seed omitido: ya hay ${existing} productos.`);
    return;
  }
  await prisma.product.createMany({ data: products });
  console.log(`Seed completo: ${products.length} productos.`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
