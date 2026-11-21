import React from "react";
import {
  BrowserRouter as Router,
  Navigate,
  Route,
  Routes,
} from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { WardrobeProvider } from "./context/WardrobeContext";
import { CalendarProvider } from "./context/CalendarContext";
import { NotificationProvider } from "./context/NotificationContext";

import Sidebar from "./components/Sidebar/Sidebar";
import Navbar from "./components/Navbar/Navbar";
import Assistant from "./components/Assistant/Assistant";
import NotificationContainer from "./components/Notifications/NotificationContainer";

import GuestPage from "./pages/GuestPage/GuestPage";
import StyleQuiz from "./pages/StyleQuiz/StyleQuiz";
import Wardrobe from "./pages/Wardrobe/Wardrobe";
import Login from "./pages/Login/Login";
import Register from "./pages/Register/Register";
import Profile from "./pages/Profile/Profile";
import History from "./pages/History/History";
import Calendar from "./pages/Calendar/Calendar";

import ForgotPassword from "./pages/PasswordReset/ForgotPassword";
import ResetPassword from "./pages/PasswordReset/ResetPassword";
import VerifyResetCode from "./pages/PasswordReset/VerifyResetCode";

import NotFound from "./pages/NotFound/NotFound";

import "./index.css";

function AppContent() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen">
        Ładowanie stylu...
      </div>
    );
  }

  if (!user) {
    return (
      <Routes>
        <Route path="/" element={<GuestPage />} />
        <Route path="/quiz" element={<StyleQuiz />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/verify-reset-code" element={<VerifyResetCode />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/wardrobe" element={<Navigate to="/login" replace />} />
        <Route path="/calendar" element={<Navigate to="/login" replace />} />
        <Route path="/history" element={<Navigate to="/login" replace />} />
        <Route path="/profile" element={<Navigate to="/login" replace />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    );
  }

  return (
    <div className="flex min-h-screen bg-fitte-cream">
      <a className="skip-link" href="#main-content">
        Przejdź do treści
      </a>

      <Sidebar />

      <div className="flex flex-1 flex-col main-content">
        <Navbar />

        <main id="main-content" className="flex-1" tabIndex="-1">
          <Routes>
            <Route path="/" element={<Assistant />} />
            <Route path="/wardrobe" element={<Wardrobe />} />
            <Route path="/calendar" element={<Calendar />} />
            <Route path="/history" element={<History />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/login" element={<Navigate to="/" replace />} />
            <Route path="/register" element={<Navigate to="/" replace />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}

function App() {
  return (
    <NotificationProvider>
      <AuthProvider>
        <WardrobeProvider>
          <CalendarProvider>
            <Router>
              <AppContent />
              <NotificationContainer />
            </Router>
          </CalendarProvider>
        </WardrobeProvider>
      </AuthProvider>
    </NotificationProvider>
  );
}

export default App;
