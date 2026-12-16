import { createAsyncThunk, createSlice } from '@reduxjs/toolkit'
import { api } from '../../lib/api'
import { codeOf, isAbort, notifyError } from '../../lib/errors'
import type { Product } from '../../lib/schemas'

/** Unión discriminada: nunca `isLoading` e `isError` a la vez. Conserva los productos al recargar. */
export type CatalogState =
  | { status: 'idle'; products: Product[] }
  | { status: 'loading'; products: Product[] }
  | { status: 'success'; products: Product[] }
  | { status: 'error'; products: Product[]; code: string }

const initialState: CatalogState = { status: 'idle', products: [] }

export const fetchProducts = createAsyncThunk<Product[], void, { rejectValue: string }>(
  'catalog/fetchProducts',
  async (_arg, { signal, rejectWithValue }) => {
    try {
      return await api.listProducts(signal)
    } catch (error) {
      if (isAbort(error)) return rejectWithValue('ABORTED')
      const code = codeOf(error)
      notifyError(code)
      return rejectWithValue(code)
    }
  },
)

const catalogSlice = createSlice({
  name: 'catalog',
  initialState: initialState as CatalogState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchProducts.pending, (state) => ({ status: 'loading', products: state.products }))
      .addCase(fetchProducts.fulfilled, (_state, action) => ({
        status: 'success',
        products: action.payload,
      }))
      .addCase(fetchProducts.rejected, (state, action) =>
        // Una cancelación no es un error: el estado anterior se conserva.
        action.payload === 'ABORTED'
          ? state
          : { status: 'error', products: state.products, code: action.payload ?? 'UNKNOWN_ERROR' },
      )
  },
})

export default catalogSlice.reducer
