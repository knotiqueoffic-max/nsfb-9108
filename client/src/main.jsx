import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'react-hot-toast'
import App from './App.jsx'
import './index.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000,
      retry: 1,
    },
  },
})

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 4000,
            style: {
              background: '#142F28',
              color: '#F7F6F1',
              borderRadius: '12px',
              border: '1px solid rgba(220, 232, 220, 0.18)',
              fontSize: '13.5px',
              padding: '10px 14px',
              boxShadow: '0 10px 25px -5px rgba(20, 47, 40, 0.25)',
            },
            success: { iconTheme: { primary: '#78947D', secondary: '#FFFFFF' } },
            error: { iconTheme: { primary: '#D97757', secondary: '#FFFFFF' } },
          }}
        />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
)
