import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { signInWithEmailAndPassword, onAuthStateChanged } from "firebase/auth";
import { ArrowLeft, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { auth } from "@/lib/firebase";
import { createPageUrl } from "../utils";

const AUTH_ERROR_MESSAGES = {
  "auth/invalid-credential": "Invalid email or password.",
  "auth/user-not-found": "No admin account was found for this email.",
  "auth/wrong-password": "Incorrect password.",
  "auth/invalid-email": "Please enter a valid email address.",
  "auth/too-many-requests": "Too many login attempts. Please try again later.",
};

export default function AdminLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        navigate(createPageUrl("AdminDashboard"), { replace: true });
        return;
      }

      setIsCheckingSession(false);
    });

    return unsubscribe;
  }, [navigate]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMessage("");
    setIsSubmitting(true);

    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      navigate(createPageUrl("AdminDashboard"), { replace: true });
    } catch (error) {
      const friendlyMessage = AUTH_ERROR_MESSAGES[error.code] ?? "Login failed. Please try again.";
      setErrorMessage(friendlyMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
      return;
    }

    navigate(createPageUrl("Home"));
  };

  if (isCheckingSession) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center px-4">
        <div className="w-8 h-8 border-4 border-gray-200 border-t-[#15803d] rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-green-50 via-white to-green-50 py-16 px-4">
      <div className="max-w-md mx-auto">
        <Button
          type="button"
          variant="outline"
          onClick={handleBack}
          className="mb-4 border-green-200 text-[#15803d] hover:bg-green-50"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back
        </Button>

        <div className="bg-white border border-green-100 rounded-2xl shadow-lg p-8">
          <div className="flex items-center gap-2 mb-3">
            <ShieldCheck className="w-5 h-5 text-[#15803d]" />
            <p className="text-xs font-semibold uppercase tracking-widest text-[#15803d]">Admin Access</p>
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Admin Login</h1>
          <p className="text-sm text-gray-500 mt-2">
            Sign in with your Firebase admin credentials to manage vicinity slot availability.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <label className="block">
              <span className="text-sm font-medium text-gray-700">Email</span>
              <div className="mt-1 relative">
                <Mail className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="w-full rounded-lg border border-gray-200 bg-white pl-10 pr-3 py-2.5 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-green-300"
                  placeholder="admin@example.com"
                  required
                />
              </div>
            </label>

            <label className="block">
              <span className="text-sm font-medium text-gray-700">Password</span>
              <div className="mt-1 relative">
                <LockKeyhole className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="w-full rounded-lg border border-gray-200 bg-white pl-10 pr-3 py-2.5 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-green-300"
                  placeholder="Enter password"
                  required
                />
              </div>
            </label>

            {errorMessage ? (
              <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg p-3">{errorMessage}</p>
            ) : null}

            <Button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-[#15803d] hover:bg-[#166534] text-white"
            >
              {isSubmitting ? "Signing in..." : "Login to Dashboard"}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}