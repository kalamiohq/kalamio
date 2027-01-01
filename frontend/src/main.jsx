import React from 'react'
import ReactDOM from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from './common/queryClient'
import App from './App.jsx'
import ErrorBoundary from './components/error-boundary.component.jsx'
import './index.css'
import {BrowserRouter} from 'react-router'
import './i18n'
import { registerChunkReloadListener } from './common/chunk-reload';
registerChunkReloadListener();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
)
