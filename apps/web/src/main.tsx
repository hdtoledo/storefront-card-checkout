import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Provider } from 'react-redux'
import App from './App'
import { createPersistedStore } from './app/store'
import { ConfigErrorScreen } from './components/ConfigErrorScreen'
import { configError } from './env'
import './index.css'

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    {configError ? (
      <ConfigErrorScreen />
    ) : (
      <Provider store={createPersistedStore()}>
        <App />
      </Provider>
    )}
  </StrictMode>,
)
