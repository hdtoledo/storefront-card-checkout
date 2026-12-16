import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { Provider } from 'react-redux'
import { createAppStore } from '../app/store'
import type { CheckoutState } from '../features/checkout/checkoutSlice'

/** Renderiza con un store real de la app (opcionalmente con el checkout precargado). */
export function renderWithStore(ui: ReactElement, preloadedCheckout?: CheckoutState) {
  const store = createAppStore(preloadedCheckout)
  const utils = render(<Provider store={store}>{ui}</Provider>)
  return { store, ...utils }
}
