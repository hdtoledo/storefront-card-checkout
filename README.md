# Storefront Card Checkout

Tienda de un solo producto-a-la-vez con **pago con tarjeta** contra una pasarela de pagos en modo sandbox: producto → tarjeta y entrega → resumen → resultado → de vuelta a la tienda con el stock actualizado.

| | |
|---|---|
| **Aplicación desplegada (AWS)** | https://d2olm6w7hj1ixk.cloudfront.net |
| **API** | https://d2olm6w7hj1ixk.cloudfront.net/api/v1 (salud: `/api/v1/health`) |
| **Colección Postman** | [`docs/postman/`](docs/postman) (colección + entorno apuntando al despliegue) |
| **Tarjetas de prueba** | `4242 4242 4242 4242` aprobada · `4111 1111 1111 1111` rechazada · cualquier fecha futura, CVC `123` |

> El pago aprobado tarda entre 5 y 20 s en el sandbox: la API sondea a la pasarela hasta tener un resultado definitivo.

## Capturas

| Catálogo (escritorio) | Ruta inexistente: 404 real con página de la marca |
|---|---|
| ![Catálogo](docs/screenshots/catalogo-escritorio.jpg) | ![404](docs/screenshots/pagina-404.jpg) |

El diseño es mobile-first (probado a 375 px, el ancho de un iPhone SE, sin desbordes horizontales): una columna en móvil, dos en tablet y tres en escritorio.

## Stack

- **Frontend:** React 19 + TypeScript, **Redux Toolkit** (Flux), Vite, Tailwind CSS v4, Lucide, Zod. Jest + Testing Library.
- **Backend:** NestJS 11 + TypeScript, **arquitectura hexagonal (puertos y adaptadores)** con **Railway Oriented Programming** en los casos de uso, Prisma 6, PostgreSQL 17, Zod. Jest.
- **Infraestructura (AWS, Terraform):** CloudFront + S3 (front), ALB + ECS Fargate (API), RDS PostgreSQL, ECR, SSM Parameter Store (secretos).

## Arquitectura

```mermaid
flowchart LR
  B[Navegador] -- HTTPS --> CF[CloudFront<br/>CSP · HSTS · headers]
  CF -- "/ y /config.js" --> S3[(S3 privado)]
  CF -- "/api/*" --> ALB[ALB<br/>solo desde CloudFront]
  ALB --> API[ECS Fargate<br/>NestJS]
  API --> DB[(RDS PostgreSQL<br/>privada, cifrada)]
  API -- cobro / consulta --> PG[Pasarela de pagos<br/>sandbox]
  B -- "tokeniza la tarjeta<br/>(llave pública)" --> PG
```

### Backend: hexagonal + ROP

```
apps/api/src
├── shared/            Result<T,E> (ROP: ok, err, andThen, map, mapErr) y errores de dominio
├── catalog/           productos y stock
│   ├── domain/  application/(ports, casos de uso)  infrastructure/(Prisma)  interface/(controlador)
└── checkout/          cotizar, crear transacción, pagar, consultar
    ├── domain/            reglas puras: montos, estados, plan de cierre (sin dependencias de framework)
    ├── application/       casos de uso + puertos (TransactionRepository, PaymentGateway, Sleeper)
    ├── infrastructure/    adaptadores: PrismaTransactionRepository, HttpPaymentGateway
    └── interface/         controladores, DTO (Zod), vistas
```

- El dominio y los casos de uso **no importan Nest ni Prisma**: dependen de puertos. Los adaptadores se inyectan en los módulos.
- Cada caso de uso es una cadena de pasos `Result` (`andThen`): el primer error corta el carril y se traduce a HTTP en el borde (`unwrapResult` + filtro global).
- Los controladores no tienen lógica de negocio: validan la entrada (Zod) y delegan.

### Frontend

- `catalogSlice` y `checkoutSlice` con uniones discriminadas (`loading | success | error`), thunks con `AbortController` y tiempo máximo de 15 s.
- Un **skeleton propio por componente**, con la misma geometría que el real.
- **Recupera el progreso tras recargar** (producto, datos, token de tarjeta vigente y transacción) desde `localStorage` con lista blanca de campos, validación Zod, caducidad de 30 min y borrado al volver a la tienda.
- Mobile-first (probado a 375 px), accesibilidad AA: foco gestionado, `aria-*`, contraste, `prefers-reduced-motion`.

## Modelo de datos

```mermaid
erDiagram
  Product ||--o{ Transaction : "se compra en"
  Customer ||--o{ Transaction : "realiza"
  Transaction ||--|| Delivery : "genera"
  Customer ||--o{ Delivery : "recibe"
  Product {
    uuid id PK
    string name
    string description
    int priceCents
    int stock "CHECK stock >= 0"
    string imageUrl
  }
  Customer {
    uuid id PK
    string fullName
    string email "índice"
    string phone
  }
  Transaction {
    uuid id PK
    string reference UK
    string idempotencyKey UK
    uuid productId FK
    uuid customerId FK
    int quantity
    int productAmountCents
    int baseFeeCents
    int deliveryFeeCents
    int totalCents "CHECK > 0"
    enum status "PENDING APPROVED DECLINED ERROR"
    string gatewayTransactionId UK
    bool stockReserved
    datetime chargeAttemptedAt "reclamo del cobro"
    int version
  }
  Delivery {
    uuid id PK
    uuid transactionId FK,UK
    uuid customerId FK
    uuid productId FK
    int quantity
    string address
    string city
    string region
    string phone
    enum status "AWAITING_PAYMENT READY_TO_SHIP CANCELLED"
  }
```

Montos en **centavos enteros**; ids **UUIDv7** (no adivinables); índices en claves foráneas y en `(status, createdAt)`; migraciones versionadas en `apps/api/prisma/migrations`.

## API

Base: `/api/v1`. Colección completa en [`docs/postman`](docs/postman).

| Método y ruta | Descripción |
|---|---|
| `GET /products` · `GET /products/:id` | Catálogo y stock |
| `GET /quotes?productId&quantity` | Producto + tarifa base + envío, **calculados en el servidor** |
| `POST /transactions` | Crea la transacción `PENDING` (cliente + entrega). Cabecera `Idempotency-Key` (UUID) obligatoria: reintentar devuelve la misma |
| `POST /transactions/:id/payment` | Reserva stock, cobra con el `cardToken`, sondea a la pasarela y cierra (asigna la entrega o repone el stock) |
| `GET /transactions/:id` | Estado; si sigue `PENDING` lo concilia con la pasarela |
| `GET /deliveries/by-transaction/:id` | Entrega asociada |
| `GET /health` | Liveness (sin base de datos) |

Errores en formato estándar: `{ success:false, statusCode, error, message, code, timestamp, path, fieldErrors? }`. Nunca se devuelve `error.message` interno ni stack.

## Flujo de pago y decisiones de seguridad

1. **El navegador tokeniza la tarjeta directo contra la pasarela** con la llave pública. El número y el CVC **nunca pasan por el backend** ni se guardan en Redux, `localStorage` o logs; solo viaja el token.
2. **Los montos los calcula el servidor**; el navegador solo los muestra. La firma de integridad se calcula solo en el servidor.
3. **Idempotencia:** `Idempotency-Key` en la creación; una transacción ya enviada a la pasarela solo se consulta, nunca se cobra de nuevo.
4. **Sin doble cobro ni sobreventa bajo concurrencia:**
   - Reserva de stock con `UPDATE` condicional atómico.
   - **Reclamo atómico del cobro** (`chargeAttemptedAt`): solo la solicitud que lo gana llama a la pasarela.
   - Si un intento queda incierto (timeout), se busca el cobro en la pasarela por la referencia antes de cobrar otra vez.
5. **Consistencia:** el resultado real lo decide la pasarela (no la URL de retorno). Un barrido periódico y la consulta concilian las `PENDING`; las abandonadas expiran con un cierre **condicional en la base** y devuelven el stock.
6. **Verificado contra Postgres real y la pasarela sandbox:** 4 compradores concurrentes por 2 unidades aprueban exactamente 2; dos pagos simultáneos de una misma transacción producen **un solo cobro**; 15 carreras entre reclamo y expiración tienen siempre un único ganador.

### Alineación con OWASP

| Riesgo | Medida |
|---|---|
| Inyección / validación | Zod estricto en cada entrada y respuesta; Prisma parametrizado; sin SQL crudo |
| Exposición de datos | Sin PAN/CVC en el sistema; email enmascarado en consultas; ids no adivinables; secretos en SSM, `.env` fuera de Git |
| Configuración insegura | `helmet`, CORS por lista, validación de entorno que falla cerrada, https obligatorio en producción, CSP/HSTS/`X-Frame-Options`/`Referrer-Policy`/`Permissions-Policy` en CloudFront |
| Fallos de diseño | Montos del servidor, idempotencia, reclamo atómico, máquina de estados sin retrocesos |
| Manejo de errores y rutas | API: 404/400/413/422/429/5xx en JSON estándar sin detalles internos. Front: rutas desconocidas responden un **404 real** con página de la marca (CloudFront Function, no el XML crudo de S3); `/.env`, `/admin` y similares dan 404. Pantallas de error y de configuración inválida en la app |
| Control de acceso / abuso | Rate limiting (60/min global, 10/min en escrituras de dinero), ALB accesible solo desde CloudFront, RDS privada |
| Componentes vulnerables | Dependencias fijadas por `package-lock.json`; imagen sin root; escaneo de ECR al subir |

## Pruebas y cobertura (Jest)

| Paquete | Suites | Tests | Sentencias | Ramas | Funciones | Líneas |
|---|---|---|---|---|---|---|
| `apps/api` | 30 | 262 | 100 % | 98,31 % | 100 % | 100 % |
| `apps/web` | 31 | 277 | 99,72 % | 98,79 % | 100 % | 100 % |

Umbral duro del 80 % configurado en ambos `jest`; `npm run test:cov` falla si baja. Además de los tests unitarios se verificó a mano y con scripts el flujo real en el despliegue.

```bash
npm run test:cov -w apps/api
npm run test:cov -w apps/web
```

## Ejecutar en local

Requisitos: Node 22+, Docker. En Windows el puerto 5432 puede estar reservado: se usa `POSTGRES_PORT`.

```powershell
npm install
copy .env.example .env                    # completa las credenciales sandbox de la pasarela
docker compose up -d --wait               # PostgreSQL
cd apps/api; npx prisma migrate deploy; npx prisma db seed; cd ../..
copy apps\web\config.example.js apps\web\public\config.js   # URL de la API y llave PÚBLICA
npm run dev:api                           # http://localhost:3001/api/v1
npm run dev:web                           # http://localhost:5173
```

La configuración del front es en **tiempo de ejecución** (`/config.js`, solo valores públicos): el mismo build sirve para cualquier entorno y falla cerrado si es inválida.

## Despliegue (AWS)

Todo está como código en [`infra/`](infra) (Terraform): VPC por defecto, 3 grupos de seguridad encadenados, RDS, ECR, ECS Fargate, ALB cerrado a CloudFront con cabecera secreta, S3 privado con OAC, CloudFront con política de cabeceras de seguridad.

```powershell
cd infra; terraform init; terraform apply     # variables TF_VAR_* con las credenciales sandbox
.\infra\deploy-api.ps1 -Seed                  # imágenes → ECR, migraciones, seed, redeploy
.\infra\deploy-web.ps1                        # build, config.js, S3, invalidación
```

El `Dockerfile` de la API es multi-stage, sin root, con un objetivo `tools` para migraciones y seed.

## Uso de IA

Este proyecto se construyó con **Claude Code** como asistente de programación, bajo dirección y revisión humana:

- Diseño de la arquitectura hexagonal, del modelo de datos y de las defensas de concurrencia; implementación de los casos de uso, adaptadores, interfaz e infraestructura como código.
- Subagentes para escribir pruebas de adaptadores y de la interfaz, y para ejecutar lint, build y tests.
- **Revisiones de seguridad y de UI/accesibilidad por IA** sobre el código (pagos, concurrencia, almacenamiento en el navegador). Encontraron defectos reales que se corrigieron: carreras de doble cobro, expiración que podía cancelar un pago en curso, camino de doble cobro en el front, entre otros.
- Las decisiones se contrastaron con la documentación del proveedor y con pruebas reales contra el sandbox (acceptance token de un solo uso, búsqueda por referencia, CORS para tokenizar desde el navegador).
- **Imágenes de producto generadas con IA** (Antigravity/Gemini): son ilustrativas, sin marcas ni logotipos reales, por lo que no hay derechos de terceros. Se optimizan a WebP en dos tamaños (800 y 400 px, ~4-20 KB c/u) y se sirven con `srcset`.

## Limitaciones conocidas

- Solo hay entorno sandbox y no hay webhook de eventos: el resultado se concilia por consulta y por el barrido periódico.
- No hay reembolsos automáticos: un cobro aprobado sobre una transacción ya cerrada se registra como error en logs para revisión manual.
- El front usa el dominio por defecto de CloudFront (sin dominio propio).
