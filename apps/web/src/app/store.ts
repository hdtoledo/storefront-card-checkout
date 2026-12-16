import { configureStore } from '@reduxjs/toolkit'
import catalogReducer from '../features/catalog/catalogSlice'
import checkoutReducer, {
  stateFromPersisted,
  toPersisted,
  type CheckoutState,
} from '../features/checkout/checkoutSlice'
import { isLocal } from '../env'
import { clearPersisted, loadPersisted, savePersisted } from '../lib/storage'

export function createAppStore(preloadedCheckout?: CheckoutState) {
  const store = configureStore({
    reducer: { catalog: catalogReducer, checkout: checkoutReducer },
    // Sin DevTools en producción: el historial de acciones expondría token y datos del comprador.
    devTools: isLocal,
    preloadedState: preloadedCheckout ? { checkout: preloadedCheckout } : undefined,
  })
  return store
}

export type AppStore = ReturnType<typeof createAppStore>
export type RootState = ReturnType<AppStore['getState']>
export type AppDispatch = AppStore['dispatch']

/**
 * Persiste el progreso del comprador (lista blanca de campos) para sobrevivir a una recarga.
 * Al volver a la tienda se borra: no queda ningún dato del comprador ni token almacenado.
 */
export function persistCheckout(store: AppStore): () => void {
  let last: CheckoutState = store.getState().checkout
  return store.subscribe(() => {
    const current = store.getState().checkout
    if (current === last) return
    last = current
    if (current.step === 'catalog') clearPersisted()
    else savePersisted(toPersisted(current))
  })
}

export function createPersistedStore(): AppStore {
  const store = createAppStore(stateFromPersisted(loadPersisted()))
  persistCheckout(store)
  return store
}
