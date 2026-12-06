import React from 'react'
import ReactDOM from 'react-dom/client'
import { App as AntApp } from 'antd'
import '../App.css'
import StudentApp from '../StudentApp.jsx'
import ErrorBoundary from '../components/ErrorBoundary.jsx'
import AppLocaleProvider from '../shared/components/AppLocaleProvider.jsx'
import { installGlobalErrorHandlers } from '../shared/reportError'
// Ловит beforeinstallprompt Android — до React, иначе событие можно пропустить.
import './pwa/install'
import { registerStudentServiceWorker, installChunkRecovery } from './pwa/register'

installGlobalErrorHandlers()
installChunkRecovery()
registerStudentServiceWorker()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AppLocaleProvider>
      <AntApp>
        <ErrorBoundary source="student-root">
          <StudentApp />
        </ErrorBoundary>
      </AntApp>
    </AppLocaleProvider>
  </React.StrictMode>,
)
