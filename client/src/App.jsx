import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { I18nProvider } from './i18n/index.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { ToastProvider } from './components/Toast.jsx';
import { EmergencyStrip } from './components/EmergencyStrip.jsx';
import { Navbar } from './components/Navbar.jsx';
import { Footer } from './components/Footer.jsx';

import { HomePage } from './pages/HomePage.jsx';
import { AuthPage } from './pages/AuthPage.jsx';
import { ReportFormPage } from './pages/ReportFormPage.jsx';
import { TrackPage } from './pages/TrackPage.jsx';
import { FamilyDashboard } from './pages/FamilyDashboard.jsx';
import { ReportDetailPage } from './pages/ReportDetailPage.jsx';
import { VolunteerDashboard } from './pages/VolunteerDashboard.jsx';
import { AdminDashboard } from './pages/AdminDashboard.jsx';

export function App() {
  return (
    <I18nProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <div className="app-shell">
              <EmergencyStrip />
              <Navbar />
              <main className="main-content">
                <Routes>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/auth" element={<AuthPage />} />
                  <Route path="/report/missing" element={<ReportFormPage key="missing" reportType="missing" />} />
                  <Route path="/report/found" element={<ReportFormPage key="found" reportType="found" />} />
                  <Route path="/track" element={<TrackPage />} />
                  <Route path="/dashboard" element={<FamilyDashboard />} />
                  <Route path="/reports/:id" element={<ReportDetailPage />} />
                  <Route path="/volunteer" element={<VolunteerDashboard />} />
                  <Route path="/admin" element={<AdminDashboard />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </main>
              <Footer />
            </div>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </I18nProvider>
  );
}
export default App;
