import { z } from 'zod'
import { env } from '../env'
import { ApiError } from './api'
import { withTimeout } from './http'
import { detectBrand, digitsOnly, maskedLastFour, parseExpiry, type CardBrand } from './card'

export interface CardInput {
  number: string
  holder: string
  /** MM/YY */
  expiry: string
  cvc: string
}

export interface CardToken {
  token: string
  brand: CardBrand
  lastFour: string
}

const tokenSchema = z.object({
  data: z.object({ id: z.string().min(1) }),
})

/**
 * Tokeniza la tarjeta DIRECTAMENTE contra la pasarela con la llave pública. El número y el CVC
 * nunca pasan por nuestro backend ni se guardan en Redux, localStorage ni logs: solo viaja el token.
 */
export async function tokenizeCard(card: CardInput, signal?: AbortSignal): Promise<CardToken> {
  const expiry = parseExpiry(card.expiry)
  if (!expiry) throw new ApiError(422, 'CARD_INVALID')

  const timed = withTimeout(signal)
  let response: Response
  try {
    response = await fetch(`${env.paymentApiUrl}/tokens/cards`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.paymentPublicKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        number: digitsOnly(card.number),
        cvc: card.cvc,
        exp_month: expiry.month,
        exp_year: expiry.year,
        card_holder: card.holder.trim(),
      }),
      signal: timed.signal,
    })
  } catch (error) {
    timed.dispose()
    if (signal?.aborted) throw error
    throw new ApiError(0, 'GATEWAY_UNAVAILABLE')
  }

  if (response.status === 422 || response.status === 400) {
    timed.dispose()
    throw new ApiError(422, 'CARD_INVALID')
  }
  if (!response.ok) {
    timed.dispose()
    throw new ApiError(502, 'GATEWAY_UNAVAILABLE')
  }

  const body: unknown = await response.json().catch(() => null)
  timed.dispose()
  const parsed = tokenSchema.safeParse(body)
  if (!parsed.success) throw new ApiError(502, 'GATEWAY_UNAVAILABLE')

  return {
    token: parsed.data.data.id,
    brand: detectBrand(card.number),
    lastFour: maskedLastFour(card.number),
  }
}
