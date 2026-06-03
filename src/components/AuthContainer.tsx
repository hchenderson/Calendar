import React, { useState, useEffect } from "react";
import { Lock, Mail, User, Shield, KeyRound, Eye, EyeOff, Sparkles, Check, ArrowRight, RefreshCw, AlertCircle } from "lucide-react";
import { googleSignIn } from "../auth";

interface AuthContainerProps {
  onAuthSuccess: (token: string, user: any, household: any, allMembers: any[], activeProfile: any) => void;
}

export default function AuthContainer({ onAuthSuccess }: AuthContainerProps) {
  // Views: 'login' | 'signup' | 'forgot' | 'reset' | 'verify'
  const [view, setView] = useState<"login" | "signup" | "forgot" | "reset" | "verify">("login");
  
  // State for demo mode
  const [demoEnabled, setDemoEnabled] = useState(false);

  useEffect(() => {
    fetch("/api/config/demo")
      .then((r) => r.json())
      .then((data) => {
        if (data && typeof data.demoEnabled === "boolean") {
          setDemoEnabled(data.demoEnabled);
        }
      })
      .catch((err) => console.error("Failed to query demo configuration status:", err));
  }, []);
  
  // Loading states
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  
  // Input states
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [householdName, setHouseholdName] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  
  // Reset / Verify states
  const [resetToken, setResetToken] = useState("");
  const [verifyToken, setVerifyToken] = useState("");

  // Debug mock texts (Visible on sandbox so users can test flows instantly!)
  const [debugVerifyLink, setDebugVerifyLink] = useState<string | null>(null);
  const [debugResetLink, setDebugResetLink] = useState<string | null>(null);

  // Password strength logic
  const getPasswordStrength = (pass: string) => {
    if (!pass) return { score: 0, text: "None", color: "bg-slate-200" };
    let score = 0;
    if (pass.length >= 8) score++;
    if (/[A-Z]/.test(pass)) score++;
    if (/[0-9]/.test(pass)) score++;
    if (/[^A-Za-z0-9]/.test(pass)) score++;

    if (score <= 1) return { score, text: "Weak ⚠️", color: "bg-rose-500 w-1/4" };
    if (score === 2) return { score, text: "Medium 🛡️", color: "bg-amber-500 w-2/4" };
    if (score === 3) return { score, text: "Strong ✨", color: "bg-indigo-500 w-3/4" };
    return { score, text: "Excellent 🔥", color: "bg-emerald-500 w-full" };
  };

  const strength = getPasswordStrength(password);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, rememberMe })
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Authentication failed.");
      }

      // Load full user details
      const meRes = await fetch("/api/auth/me", {
        headers: { "Authorization": `Bearer ${data.token}` }
      });
      const meData = await meRes.json();

      if (rememberMe) {
        localStorage.setItem("command_calendar_token", data.token);
      } else {
        sessionStorage.setItem("command_calendar_token", data.token);
      }

      onAuthSuccess(data.token, meData.user, meData.household, meData.allMembers, meData.memberProfile);
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred during login.");
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccessMessage(null);
    setDebugVerifyLink(null);

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      setLoading(false);
      return;
    }

    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, firstName, lastName, householdName })
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Registration failed.");
      }

      // Show mock email details for sandbox environment ease of use
      if (data.mockVerificationEmailText) {
        setDebugVerifyLink(data.mockVerificationEmailText);
      }

      setSuccessMessage("Account created successfully! A verification instructions mail has been drafted.");
      
      // Auto-load session
      const meRes = await fetch("/api/auth/me", {
        headers: { "Authorization": `Bearer ${data.token}` }
      });
      const meData = await meRes.json();
      
      if (rememberMe) {
        localStorage.setItem("command_calendar_token", data.token);
      } else {
        sessionStorage.setItem("command_calendar_token", data.token);
      }

      setTimeout(() => {
        onAuthSuccess(data.token, meData.user, meData.household, meData.allMembers, meData.memberProfile);
      }, 4000); // allow reading verification instructions first

    } catch (err: any) {
      setError(err.message || "An error occurred during account registration.");
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccessMessage(null);
    setDebugResetLink(null);

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email })
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error);

      setSuccessMessage("If an account matches that email, verification instructions have been dispatched.");
      if (data.mockResetEmailText) {
        setDebugResetLink(data.mockResetEmailText);
      }
    } catch (err: any) {
      setError(err.message || "Unable to request password recovery.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: resetToken, newPassword: password })
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error);

      setSuccessMessage("Your password has been securely updated. Returning to login.");
      setTimeout(() => {
        setView("login");
        setError(null);
        setSuccessMessage(null);
      }, 2500);
    } catch (err: any) {
      setError(err.message || "Invalid or expired recovery code.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const res = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: verifyToken })
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error);

      setSuccessMessage("Fantastic! Your email has been verified. Redirecting...");
      setTimeout(() => {
        window.location.reload();
      }, 2000);
    } catch (err: any) {
      setError(err.message || "Invalid or expired verification token.");
    } finally {
      setLoading(false);
    }
  };

  // Allow connecting with a seed account instantly for demonstration ease of use!
  const handleQuickSeedConnect = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "hendersonranch3@gmail.com", password: "password123", rememberMe: true })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      const meRes = await fetch("/api/auth/me", {
        headers: { "Authorization": `Bearer ${data.token}` }
      });
      const meData = await meRes.json();
      localStorage.setItem("command_calendar_token", data.token);
      onAuthSuccess(data.token, meData.user, meData.household, meData.allMembers, meData.memberProfile);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    setSuccessMessage(null);
    try {
      const result = await googleSignIn();
      if (!result) {
        throw new Error("Unable to authenticate via Google Account.");
      }
      
      const { user } = result;
      // Parse displayName
      const nameParts = (user.displayName || "").trim().split(/\s+/);
      const googleFirstName = nameParts[0] || "Google";
      const googleLastName = nameParts.slice(1).join(" ") || "User";

      const res = await fetch("/api/auth/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: user.email,
          firstName: googleFirstName,
          lastName: googleLastName
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to establish a cloud household session.");
      }

      setSuccessMessage(data.message || "Google authentication successful!");
      
      if (rememberMe) {
        localStorage.setItem("command_calendar_token", data.token);
      } else {
        sessionStorage.setItem("command_calendar_token", data.token);
      }

      // Allow 1.5 seconds for success message readability
      setTimeout(() => {
        onAuthSuccess(data.token, data.user, data.household, data.allMembers, data.memberProfile);
      }, 1500);

    } catch (err: any) {
      setError(err.message || "An unexpected error occurred during Google Auth.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div id="auth-container" className="max-w-md w-full mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 md:p-8 shadow-xl transition-all">
      
      {/* HEADER LOGO */}
      <div className="text-center mb-6">
        <div className="inline-flex p-3 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 rounded-2xl mb-3 shadow-md shadow-indigo-100 dark:shadow-none">
          <Shield size={28} />
        </div>
        <h2 className="text-xl md:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
          {view === "login" && "Welcome to Family Command"}
          {view === "signup" && "Create Family Household"}
          {view === "forgot" && "Reset Password Token"}
          {view === "reset" && "Secure New Password"}
          {view === "verify" && "Verify Account Email"}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs mx-auto">
          {view === "login" && "Access your shared family command dashboard and message parsing centers."}
          {view === "signup" && "Onboard your family, configure member role PIN codes, and sync calendars."}
          {view === "forgot" && "Specify your registered email. We will draft security recovery parameters."}
          {view === "reset" && "Enter the security recovery token received & define your new password."}
          {view === "verify" && "Confirm your account registration to proceed."}
        </p>
      </div>

      {/* ERROR & SUCCESS DISPLAYS */}
      {error && (
        <div className="mb-4 p-3.5 bg-red-55 dark:bg-red-950/20 border border-red-100 dark:border-red-900 rounded-xl text-xs text-red-600 dark:text-red-400 flex items-start gap-2 animate-shake">
          <AlertCircle size={15} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {successMessage && (
        <div className="mb-4 p-3.5 bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900 rounded-xl text-xs text-emerald-600 dark:text-emerald-450 flex items-start gap-2">
          <Check size={15} className="shrink-0 mt-0.5" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* RENDER MOCK DEBUG LINK BOXES (Sandbox Help) */}
      {(debugVerifyLink || debugResetLink) && (
        <div className="mb-4 p-3 bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900 rounded-xl text-xs text-indigo-700 dark:text-indigo-400 space-y-1 font-mono">
          <p className="font-bold uppercase text-[9px] tracking-wider text-indigo-650">Sandbox Simulated Communication:</p>
          <p className="text-[11px] truncate select-all bg-white dark:bg-slate-950 p-2 rounded border border-indigo-100 bg-opacity-60">
            {debugVerifyLink || debugResetLink}
          </p>
          <p className="text-[9px] text-slate-400 italic">Copy & paste this URL into your browser to activate instantly!</p>
        </div>
      )}

      {/* CORE FORMS */}

      {/* LOGIN VIEW */}
      {view === "login" && (
        <form onSubmit={handleLogin} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <Mail size={11} /> Email Address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="hendersonranch3@gmail.com"
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-hidden focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 transition-all font-medium"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Lock size={11} /> Password
              </label>
              <button
                type="button"
                onClick={() => setView("forgot")}
                className="text-[10px] text-indigo-600 dark:text-indigo-400 font-extrabold hover:underline"
              >
                Forgot Password?
              </button>
            </div>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl pl-3 pr-10 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-hidden focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 transition-all font-medium"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3.5 top-3.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>

          {/* Remember Me */}
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-xs text-slate-650 dark:text-slate-350 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500 cursor-pointer scale-90"
              />
              <span>Remember me on this tablet</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 text-white font-extrabold text-xs py-3 rounded-xl shadow-md transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? <RefreshCw className="animate-spin" size={14} /> : "Sign In to Family Dashboard"}
            <ArrowRight size={14} />
          </button>

          {/* Google Sign-In Option */}
          <div className="relative py-1 flex items-center justify-center">
            <span className="absolute inset-x-0 border-b border-dashed border-slate-200 dark:border-slate-800"></span>
            <span className="relative px-3 bg-white dark:bg-slate-900 text-[10px] text-slate-400 uppercase tracking-widest font-bold">Or continue with</span>
          </div>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="w-full bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-350 font-bold text-xs py-2.5 rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer shadow-xs"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
              <path
                fill="#EA4335"
                d="M12.24 10.285V14.4h6.887c-.648 2.41-2.519 4.114-5.136 4.114-3.534 0-6.4-2.866-6.4-6.4s2.866-6.4 6.4-6.4c1.582 0 3.02.576 4.137 1.526l3.053-3.053C19.22 2.388 15.96 1 12.24 1 5.48 1 0 6.48 0 13.24s5.48 12.24 12.24 12.24c6.76 0 12.24-5.48 12.24-12.24 0-.814-.072-1.604-.204-2.37l-12.036-.585z"
              />
            </svg>
            <span>Sign In with Google</span>
          </button>

          {/* Demo Login Quick Pass */}
          {demoEnabled && (
            <>
              <div className="relative py-2 flex items-center justify-center">
                <span className="absolute inset-x-0 border-b border-dashed border-slate-200 dark:border-slate-800"></span>
                <span className="relative px-3 bg-white dark:bg-slate-900 text-[10px] text-slate-400 uppercase tracking-widest font-bold">Quick Demo Entry</span>
              </div>

              <button
                type="button"
                onClick={handleQuickSeedConnect}
                className="w-full bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 border border-emerald-100 dark:border-emerald-900/60 font-bold text-xs py-2.5 rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Sparkles size={13} className="animate-pulse text-emerald-650" />
                <span>Connect as Sarah (Owner ID seed)</span>
              </button>
            </>
          )}
          
          <div className="flex items-center justify-center gap-1.5 text-xs text-slate-500 pt-2">
            <span>New family coordinator?</span>
            <button type="button" onClick={() => { setView("signup"); setError(null); }} className="text-indigo-600 dark:text-indigo-400 font-extrabold hover:underline">
              Register Household
            </button>
          </div>
        </form>
      )}

      {/* SIGNUP VIEW */}
      {view === "signup" && (
        <form onSubmit={handleSignup} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <User size={11} /> First Name
              </label>
              <input
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Sarah"
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-hidden font-medium"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <User size={11} /> Last Name
              </label>
              <input
                type="text"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Henderson"
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-hidden font-medium"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
              Household Name
            </label>
            <input
              type="text"
              required
              value={householdName}
              onChange={(e) => setHouseholdName(e.target.value)}
              placeholder="Henderson Ranch"
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-hidden font-medium"
            />
            <p className="text-[10px] text-slate-400 font-light">Your family shared workspace header name (shown to tablets).</p>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <Mail size={11} /> Email Address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="hendersonranch3@gmail.com"
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-hidden font-medium"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <Lock size={11} /> Password
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 8 characters"
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-hidden font-medium"
            />
            
            {/* Strength meter */}
            {password && (
              <div className="space-y-1 pt-1 animate-fade-in">
                <div className="flex items-center justify-between text-[10px] font-bold text-slate-500">
                  <span>Strength Indicator:</span>
                  <span>{strength.text}</span>
                </div>
                <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div className={`h-full rounded-full transition-all duration-300 ${strength.color}`}></div>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <Lock size={11} /> Confirm Password
            </label>
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm password"
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-hidden font-medium"
            />
          </div>

          <div className="text-[10px] text-slate-400 font-light flex items-start gap-2 pt-1 select-none">
            <input type="checkbox" required defaultChecked className="mt-0.5" />
            <span>I acknowledge and accept the Family Command Terms of Service and Privacy Policy.</span>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 text-white font-extrabold text-xs py-3 rounded-xl shadow-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {loading ? <RefreshCw className="animate-spin" size={14} /> : "Create Household & Start Onboarding"}
          </button>

          {/* Google Sign-Up Option */}
          <div className="relative py-1 flex items-center justify-center">
            <span className="absolute inset-x-0 border-b border-dashed border-slate-200 dark:border-slate-800"></span>
            <span className="relative px-3 bg-white dark:bg-slate-900 text-[10px] text-slate-400 uppercase tracking-widest font-bold">Or continue with</span>
          </div>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="w-full bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-350 font-bold text-xs py-2.5 rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer shadow-xs"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
              <path
                fill="#EA4335"
                d="M12.24 10.285V14.4h6.887c-.648 2.41-2.519 4.114-5.136 4.114-3.534 0-6.4-2.866-6.4-6.4s2.866-6.4 6.4-6.4c1.582 0 3.02.576 4.137 1.526l3.053-3.053C19.22 2.388 15.96 1 12.24 1 5.48 1 0 6.48 0 13.24s5.48 12.24 12.24 12.24c6.76 0 12.24-5.48 12.24-12.24 0-.814-.072-1.604-.204-2.37l-12.036-.585z"
              />
            </svg>
            <span>Sign Up with Google</span>
          </button>

          <div className="flex items-center justify-center gap-1 text-xs text-slate-500 pt-1">
            <span>Already registered?</span>
            <button type="button" onClick={() => { setView("login"); setError(null); }} className="text-indigo-600 dark:text-indigo-400 font-extrabold hover:underline">
              Sign In
            </button>
          </div>
        </form>
      )}

      {/* FORGOT PASSWORD VIEW */}
      {view === "forgot" && (
        <form onSubmit={handleForgotPassword} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <Mail size={11} /> Email Address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="hendersonranch3@gmail.com"
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-hidden font-medium"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 text-white font-extrabold text-xs py-2.5 rounded-xl shadow-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {loading ? <RefreshCw className="animate-spin" size={14} /> : "Query Recovery Code"}
          </button>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <button
              type="button"
              onClick={() => { setView("reset"); setError(null); setSuccessMessage(null); }}
              className="text-xs text-indigo-600 dark:text-indigo-400 font-bold hover:underline"
            >
              Have a code already? Reset here
            </button>
            <button
              type="button"
              onClick={() => { setView("login"); setError(null); setSuccessMessage(null); }}
              className="text-xs text-slate-500 font-extrabold hover:underline"
            >
              Back to Login
            </button>
          </div>
        </form>
      )}

      {/* RESET PASSWORD VIEW */}
      {view === "reset" && (
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <KeyRound size={11} /> Reset Token Code
            </label>
            <input
              type="text"
              required
              value={resetToken}
              onChange={(e) => setResetToken(e.target.value)}
              placeholder="Paste the hex token code value from system logs"
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
              New Password
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 8 characters"
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 text-white font-extrabold text-xs py-2.5 rounded-xl shadow-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {loading ? <RefreshCw className="animate-spin" size={14} /> : "Update Credentials"}
          </button>

          <button
            type="button"
            onClick={() => setView("login")}
            className="w-full text-center text-xs text-slate-400 font-bold hover:underline"
          >
            Cancel and Return
          </button>
        </form>
      )}

      {/* VERIFY EMAIL VIEW */}
      {view === "verify" && (
        <form onSubmit={handleVerifyEmail} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
              Verification Code / Token URL
            </label>
            <input
              type="text"
              required
              value={verifyToken}
              onChange={(e) => setVerifyToken(e.target.value)}
              placeholder="Paste verification hex token from the email draft copy"
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 text-white font-extrabold text-xs py-2.5 rounded-xl shadow-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            Verify and Unleash Dashboard
          </button>
        </form>
      )}

      {/* QUICK VERIFICATION TRIGGERS ACCESSIBILITY FOR DEVELOPERS */}
      <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-between gap-2">
        <button
          type="button"
          onClick={() => { setView("verify"); setError(null); setSuccessMessage(null); }}
          className="text-[10px] text-slate-400 hover:text-slate-500 font-bold underline"
        >
          Verify Email Bypass
        </button>
        <button
          type="button"
          onClick={() => { setView("reset"); setError(null); setSuccessMessage(null); }}
          className="text-[10px] text-slate-400 hover:text-slate-500 font-bold underline"
        >
          Password Reset Bypass
        </button>
      </div>

    </div>
  );
}
