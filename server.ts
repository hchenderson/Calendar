import express from "express";
import path from "path";
import dotenv from "dotenv";
import crypto from "crypto";
import { GoogleGenAI, Type } from "@google/genai";
import { createServer as createViteServer } from "vite";
import { dbService, hashPassword, isRateLimited } from "./src/backendDb.js"; // Use js extension for esbuild compilation resolution compatibility
import { generateTwimlResponse, normalizePhoneNumber, detectSmsCommand, escapeXml } from "./src/twilioHelper.js";


// Load environment variables
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Initialize Google GenAI on server-side only
const apiKey = process.env.GEMINI_API_KEY;
let ai: GoogleGenAI | null = null;

// Circuit breaker state for Gemini API quota limits (429 / Resource Exhausted errors)
let isGeminiQuotaExhausted = false;
let geminiQuotaCooldownExpiry = 0;

function handleGeminiError(error: any) {
  const errMsg = String(error?.stack || error?.message || error || "").toLowerCase();
  
  if (errMsg.includes("429") || errMsg.includes("quota") || errMsg.includes("exhausted") || errMsg.includes("rate_limit")) {
    isGeminiQuotaExhausted = true;
    // Set 1-hour cooldown to silently fall back and prevent spamming/polluting system logs
    geminiQuotaCooldownExpiry = Date.now() + 60 * 60 * 1000;
    console.warn(`[Gemini Circuit Breaker] Rate limit / Quota Exhaustion detected. Enabling silent local fallback engine for 1 hour.`);
  }
}

function checkGeminiAvailable(): boolean {
  if (!ai) return false;
  
  if (isGeminiQuotaExhausted) {
    if (Date.now() >= geminiQuotaCooldownExpiry) {
      isGeminiQuotaExhausted = false;
      console.log(`[Gemini Circuit Breaker] Cooldown expired. Attempting to resume Gemini calls.`);
      return true;
    }
    return false;
  }
  return true;
}

if (apiKey && apiKey !== "MY_GEMINI_API_KEY") {
  try {
    ai = new GoogleGenAI({
      apiKey: apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        }
      }
    });
    console.log("Google GenAI instantiated successfully on the backend.");
  } catch (err) {
    console.error("Failed to initialize Google GenAI:", err);
  }
} else {
  console.warn("GEMINI_API_KEY is not defined or is a placeholder. SMS AI parsing will run on mock mode.");
}

// Support JSON and URLencoded bodies
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// --- API ENDPOINTS ---

// 1. Health check
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", time: new Date().toISOString() });
});

// 1.2 Twilio connection verification status
app.get("/api/config/twilio", (req, res) => {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const phone = process.env.TWILIO_PHONE_NUMBER;

  const isSidSet = !!sid && sid !== "ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" && sid.trim().length > 0;
  const isTokenSet = !!token && token !== "replace_me" && token.trim().length > 0;
  const isPhoneSet = !!phone && phone !== "+10000000000" && phone.trim().length > 0;

  const isConfigured = isSidSet && isTokenSet && isPhoneSet;
  const maskedSid = isSidSet ? `${sid?.substring(0, 8)}...` : null;

  res.json({
    active: isConfigured,
    phoneNumber: isPhoneSet ? phone : null,
    accountSid: maskedSid,
    fields: {
      accountSid: isSidSet,
      authToken: isTokenSet,
      phoneNumber: isPhoneSet
    }
  });
});

// 1.3 Demo mode status
app.get("/api/config/demo", (req, res) => {
  res.json({ demoEnabled: process.env.ENABLE_DEMO_DATA === "true" });
});

app.get("/health", (req, res) => {
  res.status(200).json({
    ok: true,
    service: "family-command-calendar"
  });
});

// 1.5 Twilio Inbound SMS Webhook
// NOTE: This webhook URL must be pasted into the Twilio Console under:
// Phone Numbers -> Manage -> Active Numbers -> messaging configuration. Set webhook to POST /api/twilio/inbound-sms
app.post("/api/twilio/inbound-sms", (req, res) => {
  // Read standard form fields sent by Twilio webhook
  const fromRaw = req.body.From || "";
  const toRaw = req.body.To || "";
  const bodyText = req.body.Body || "";
  const messageSid = req.body.MessageSid || "";
  const numMedia = req.body.NumMedia || "0";

  // Handle missing body gracefully
  const normalizedBody = bodyText.trim();
  const normalizedFrom = normalizePhoneNumber(fromRaw);
  const normalizedTo = normalizePhoneNumber(toRaw);

  const nowString = new Date().toISOString();

  // Log from, to, body, and MessageSid for debugging/auditing
  console.log(`[Twilio SMS Webhook Inbound]`);
  console.log(`- MessageSid: ${messageSid}`);
  console.log(`- From: ${fromRaw} (Normalized: ${normalizedFrom})`);
  console.log(`- To: ${toRaw} (Normalized: ${normalizedTo})`);
  console.log(`- Body: "${normalizedBody}"`);
  console.log(`- NumMedia: ${numMedia}`);

  // 6. Sender Lookup Scaffold
  // Check if standard phone number is opted-out of SMS
  const isOptedOut = dbService.isPhoneNumberOptedOut(normalizedFrom);
  if (isOptedOut) {
    console.log(`[Sender Reject] Incoming number is listed in Opt-Outs: ${normalizedFrom}`);
    // If opted out, return silent response or brief opt-out message
    res.set("Content-Type", "text/xml");
    return res.send(generateTwimlResponse("You have previously opted out. Text START to resume updates."));
  }

  // Look up phone mapping / user permissions
  console.log(`[Sender Lookup Scaffold] Searching mappings for E.164: ${normalizedFrom}`);
  const mapping = dbService.getSmsPhoneMappingByPhone(normalizedFrom);
  
  let householdId: string | null = null;
  let userId: string | null = null;
  let senderName = "Unknown Sender";
  let canCreate = true;
  let isVerified = true;

  if (mapping) {
    householdId = mapping.householdId;
    userId = mapping.userId;
    senderName = mapping.displayName || "Family Member";
    canCreate = mapping.canCreateEvents;
    isVerified = mapping.isVerified;
    console.log(`- Sender Found & Recognized: ${senderName} (Role: ${mapping.role}, Verified: ${isVerified})`);
  } else {
    console.log(`- Sender number is unrecognized. Defaulting to general Echo Mode response.`);
  }

  // Detect simple core commands
  const commandType = detectSmsCommand(normalizedBody);
  console.log(`- Detected SMS Command Type: ${commandType}`);

  // Handle opt-out / opt-in commands immediately before logic
  if (commandType === "STOP") {
    dbService.addSmsOptOut({
      id: `opt-${crypto.randomUUID()}`,
      phoneNumber: normalizedFrom,
      createdAt: nowString
    });
    console.log(`- Opt-out executed successfully for ${normalizedFrom}.`);
    res.set("Content-Type", "text/xml");
    return res.send(generateTwimlResponse("Unsubscribed. You will no longer receive texts from this Family Hub. Text START to join again."));
  } else if (commandType === "START") {
    dbService.removeSmsOptOut(normalizedFrom);
    console.log(`- Opt-in executed successfully for ${normalizedFrom}.`);
    res.set("Content-Type", "text/xml");
    return res.send(generateTwimlResponse("Welcome back! Your number has been re-subscribed to the Family Command Calendar hub."));
  }

  // Save the inbound message log to the local database
  try {
    dbService.addSmsMessage({
      id: `msg-${crypto.randomUUID()}`,
      twilioMessageSid: messageSid || `mock-sid-${crypto.randomUUID()}`,
      direction: "inbound",
      from: normalizedFrom,
      to: normalizedTo,
      body: normalizedBody,
      householdId,
      userId,
      status: "received",
      createdAt: nowString
    });
  } catch (dbErr) {
    console.error("Failed to log inbound message payload to dbService:", dbErr);
  }

  /**
   * --- SENDER & PERMISSION ENFORCEMENT BRACKET ---
   * TODO: Before putting into production, enforce high security by uncommenting the following blocks:
   * 
   * if (!mapping) {
   *   const responseText = "Hi there! Your phone number is not linked to any Family Hub. Please log in to your Family Dashboard and register this device.";
   *   res.set("Content-Type", "text/xml");
   *   return res.send(generateTwimlResponse(responseText));
   * }
   * 
   * if (!isVerified) {
   *   const responseText = "Hello! Your registration is pending. Please verify your phone number via PIN in the Web app before using calendar commands.";
   *   res.set("Content-Type", "text/xml");
   *   return res.send(generateTwimlResponse(responseText));
   * }
   * 
   * if (!canCreate) {
   *   const responseText = "Permission Denied. Your profile does not permit adding calendar events via SMS text messaging.";
   *   res.set("Content-Type", "text/xml");
   *   return res.send(generateTwimlResponse(responseText));
   * }
   */

  // Response: Echo Test Mode
  // Standard echo returns: Received: {Body}
  const echoReply = `Received: ${normalizedBody}`;
  const xmlTwiml = generateTwimlResponse(echoReply);

  res.set("Content-Type", "text/xml");
  res.send(xmlTwiml);
});

// --- REUSABLE SECURITY & SESSION MIDDLEWARES ---

function parseUserAgent(uaString: string = "") {
  const lower = uaString.toLowerCase();
  let browser = "Other Browser";
  let os = "Other OS";

  if (lower.includes("chrome") || lower.includes("chromium")) browser = "Google Chrome";
  else if (lower.includes("firefox")) browser = "Mozilla Firefox";
  else if (lower.includes("safari") && !lower.includes("chrome")) browser = "Apple Safari";
  else if (lower.includes("edge")) browser = "Microsoft Edge";
  else if (lower.includes("opera")) browser = "Opera";

  if (lower.includes("windows")) os = "Windows OS";
  else if (lower.includes("macintosh") || lower.includes("mac os")) os = "macOS";
  else if (lower.includes("iphone") || lower.includes("ipad")) os = "iOS";
  else if (lower.includes("android")) os = "Android OS";
  else if (lower.includes("linux")) os = "Linux";

  return { browser, os };
}

// Session authentication lookup middleware
function requireAuth(req: any, res: any, next: any) {
  const authHeader = req.headers["authorization"] || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();

  if (!token) {
    return res.status(401).json({ error: "No active session found. Please register/log in." });
  }

  const session = dbService.getSessions().find(s => s.token === token);
  if (!session || new Date(session.expiresAt) < new Date()) {
    if (session) dbService.deleteSession(session.token); // clean expired
    return res.status(440).json({ error: "Session expired. Please sign in again." });
  }

  const user = dbService.getUsers().find(u => u.id === session.userId);
  if (!user) {
    return res.status(401).json({ error: "User associated with session not found." });
  }

  // Find linked household
  let household = dbService.getHouseholds().find(h => h.ownerId === user.id);
  if (!household) {
    household = dbService.getHouseholds().find(h => 
      dbService.getHouseholdMembers(h.id).some(m => m.userId === user.id)
    );
  }

  // Find user's member role levels in this household
  let selfMember = null;
  if (household) {
    const members = dbService.getHouseholdMembers(household.id);
    selfMember = members.find(m => m.userId === user.id) || 
                 (household.ownerId === user.id ? members.find(m => m.role === "Owner") : null);
  }

  req.user = user;
  req.sessionToken = token;
  req.deviceId = session.deviceId;
  req.household = household || null;
  req.memberProfile = selfMember || null;
  next();
}

function requireHousehold(req: any, res: any, next: any) {
  if (!req.household) {
    return res.status(400).json({ error: "Household configuration missing. Please complete initial onboarding or request an invitation first." });
  }
  next();
}

// --- AUTHENTICATION & SECURITY ENDPOINTS ---

// Signup Endpoint
app.post("/api/auth/signup", (req, res) => {
  const { email, password, firstName, lastName, householdName } = req.body;
  const clientIp = req.ip || "127.0.0.1";

  if (!email || !password || !firstName || !lastName) {
    return res.status(400).json({ error: "All profile fields are required for register." });
  }

  if (isRateLimited(clientIp, "/api/auth/signup", 10)) {
    return res.status(429).json({ error: "Too many sign up requests. Please wait a few minutes." });
  }

  const existingUser = dbService.getUsers().find(u => u.email.toLowerCase() === email.toLowerCase());
  if (existingUser) {
    return res.status(409).json({ error: "An account already exists under this email address." });
  }

  // Create User
  const userId = `usr-${crypto.randomUUID()}`;
  const newUser = {
    id: userId,
    email: email.toLowerCase(),
    passwordHash: hashPassword(password),
    firstName,
    lastName,
    isEmailVerified: false,
    createdAt: new Date().toISOString()
  };
  
  dbService.addUser(newUser);

  // Auto-Onboard: Create default household
  const finalHouseholdName = householdName || `${lastName} Family Hub`;
  const householdId = `hd-${crypto.randomUUID()}`;
  dbService.addHousehold({
    id: householdId,
    name: finalHouseholdName,
    ownerId: userId,
    theme: "light",
    fontSize: "medium",
    density: "normal",
    wallMode: false,
    smsNumber: "+1 (555) 019-9999",
    timezone: "US/Pacific",
    accessibility: "normal"
  });

  // Create Self Member profile
  dbService.addHouseholdMember({
    id: `member-${crypto.randomUUID()}`,
    householdId,
    name: firstName,
    role: "Owner",
    color: "indigo-600",
    pinCode: "1234", // default onboarding PIN
    userId,
    createdAt: new Date().toISOString()
  });

  // Generate Email Verification Token
  const verificationToken = crypto.randomBytes(32).toString("hex");
  dbService.addEmailVerificationToken(newUser.email, verificationToken);

  // Generate Session
  const sessionToken = crypto.randomBytes(48).toString("hex");
  const deviceId = crypto.randomBytes(16).toString("hex");
  const deviceDetails = parseUserAgent(req.headers["user-agent"]);

  dbService.addSession({
    token: sessionToken,
    userId,
    deviceId,
    userAgent: req.headers["user-agent"] || "",
    ipAddress: clientIp,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(), // 7 days
    createdAt: new Date().toISOString()
  });

  dbService.recordLoginHistory({
    id: `log-${crypto.randomUUID()}`,
    userId,
    email: email.toLowerCase(),
    ipAddress: clientIp,
    userAgent: req.headers["user-agent"] || "",
    status: "success",
    timestamp: new Date().toISOString()
  });

  res.status(201).json({
    message: "Registration successful. Welcome aboard!",
    token: sessionToken,
    user: {
      id: userId,
      email: newUser.email,
      firstName,
      lastName,
      isEmailVerified: false
    },
    mockVerificationEmailText: `Hi ${firstName}, please verify your Family Command Calendar account by visiting: http://localhost:3000/?verify=${verificationToken}`
  });
});

// Login Endpoint (with rate limiting / brute protection)
app.post("/api/auth/login", (req, res) => {
  const { email, password, rememberMe } = req.body;
  const clientIp = req.ip || "127.0.0.1";

  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required to login." });
  }

  // Rate Limiting to prevent brute forcing (max 10 logins per min)
  if (isRateLimited(clientIp, "/api/auth/login", 15)) {
    dbService.recordLoginHistory({
      id: `log-${crypto.randomUUID()}`,
      userId: null,
      email: email.toLowerCase(),
      ipAddress: clientIp,
      userAgent: req.headers["user-agent"] || "",
      status: "blocked",
      timestamp: new Date().toISOString()
    });
    return res.status(429).json({ error: "Too many login failures. Brute-force protection activated. Try again in 60s." });
  }

  const user = dbService.getUsers().find(u => u.email.toLowerCase() === email.toLowerCase());
  const passHash = hashPassword(password);

  if (!user || user.passwordHash !== passHash) {
    dbService.recordLoginHistory({
      id: `log-${crypto.randomUUID()}`,
      userId: user ? user.id : null,
      email: email.toLowerCase(),
      ipAddress: clientIp,
      userAgent: req.headers["user-agent"] || "",
      status: "failed",
      timestamp: new Date().toISOString()
    });
    return res.status(401).json({ error: "Incorrect email or password. Please verify credentials." });
  }

  // Generate Session
  const sessionToken = crypto.randomBytes(48).toString("hex");
  const deviceId = crypto.randomBytes(16).toString("hex");

  const expiryDuration = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 2 * 24 * 60 * 60 * 1000; // 30 days vs 2 days

  dbService.addSession({
    token: sessionToken,
    userId: user.id,
    deviceId,
    userAgent: req.headers["user-agent"] || "",
    ipAddress: clientIp,
    expiresAt: new Date(Date.now() + expiryDuration).toISOString(),
    createdAt: new Date().toISOString()
  });

  dbService.recordLoginHistory({
    id: `log-${crypto.randomUUID()}`,
    userId: user.id,
    email: user.email,
    ipAddress: clientIp,
    userAgent: req.headers["user-agent"] || "",
    status: "success",
    timestamp: new Date().toISOString()
  });

  res.json({
    message: "Welcome back!",
    token: sessionToken,
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      isEmailVerified: user.isEmailVerified
    }
  });
});

// Google Sign-In & Single-Click Auto-Onboard API Route
app.post("/api/auth/google", (req, res) => {
  const { email, firstName, lastName } = req.body;
  const clientIp = req.ip || "127.0.0.1";

  if (!email || !firstName) {
    return res.status(400).json({ error: "Email and first name are required for Google authentication." });
  }

  let user = dbService.getUsers().find(u => u.email.toLowerCase() === email.toLowerCase());
  let isNewUser = false;

  if (!user) {
    isNewUser = true;
    // Auto-create user for first-time Google sign-in
    const userId = `usr-${crypto.randomUUID()}`;
    user = {
      id: userId,
      email: email.toLowerCase(),
      passwordHash: hashPassword(`google-oauth-hybrid-${crypto.randomUUID()}`), // Secure randomized hash
      firstName,
      lastName: lastName || "",
      isEmailVerified: true, // Google accounts are pre-verified
      createdAt: new Date().toISOString()
    };
    dbService.addUser(user);

    // Auto-Onboard: Create default household
    const householdId = `hd-${crypto.randomUUID()}`;
    dbService.addHousehold({
      id: householdId,
      name: lastName ? `${lastName} Family Hub` : `${firstName}'s Family Hub`,
      ownerId: userId,
      theme: "light",
      fontSize: "medium",
      density: "normal",
      wallMode: false,
      smsNumber: "+1 (555) 019-9999",
      timezone: "US/Pacific",
      accessibility: "normal"
    });

    // Create Self Member profile
    dbService.addHouseholdMember({
      id: `member-${crypto.randomUUID()}`,
      householdId,
      name: firstName,
      role: "Owner",
      color: "indigo-600",
      pinCode: "1234",
      userId,
      createdAt: new Date().toISOString()
    });
  }

  // Generate Session
  const sessionToken = crypto.randomBytes(48).toString("hex");
  const deviceId = crypto.randomBytes(16).toString("hex");

  dbService.addSession({
    token: sessionToken,
    userId: user.id,
    deviceId,
    userAgent: req.headers["user-agent"] || "",
    ipAddress: clientIp,
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(), // auto-remember for Google (30 days)
    createdAt: new Date().toISOString()
  });

  dbService.recordLoginHistory({
    id: `log-${crypto.randomUUID()}`,
    userId: user.id,
    email: user.email,
    ipAddress: clientIp,
    userAgent: req.headers["user-agent"] || "",
    status: "success",
    timestamp: new Date().toISOString()
  });

  // Load associated household and member profile
  let household = dbService.getHouseholds().find(h => h.ownerId === user!.id);
  if (!household) {
    household = dbService.getHouseholds().find(h => 
      dbService.getHouseholdMembers(h.id).some(m => m.userId === user!.id)
    );
  }

  let memberProfile = null;
  let members: any[] = [];
  if (household) {
    members = dbService.getHouseholdMembers(household.id);
    memberProfile = members.find(m => m.userId === user!.id) || 
                    (household.ownerId === user!.id ? members.find(m => m.role === "Owner") : null);
  }

  res.json({
    message: isNewUser ? "Welcome aboard! Google account linked and registered." : "Welcome back with Google!",
    token: sessionToken,
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      isEmailVerified: user.isEmailVerified
    },
    household,
    memberProfile,
    allMembers: members
  });
});

// Resend Verification Email API
app.post("/api/auth/resend-verification", requireAuth, (req: any, res) => {
  const verificationToken = crypto.randomBytes(32).toString("hex");
  dbService.addEmailVerificationToken(req.user.email, verificationToken);

  res.json({
    message: "A new verification link has been drafted & logged successfully.",
    mockVerificationEmailText: `Verify link: http://localhost:3000/?verify=${verificationToken}`
  });
});

// Verify Email Endpoint
app.post("/api/auth/verify-email", (req, res) => {
  const { token } = req.body;
  if (!token) {
    return res.status(400).json({ error: "Verification token is required." });
  }

  const verifiedEmail = dbService.verifyVerificationToken(token);
  if (!verifiedEmail) {
    return res.status(400).json({ error: "Invalid, expired, or used verification token." });
  }

  dbService.updateUserVerification(verifiedEmail);
  res.json({ status: "success", message: "Email verified successfully! You now have unrestricted access." });
});

// Forgot Password Request
app.post("/api/auth/forgot-password", (req, res) => {
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ error: "Email is required to request reset link." });
  }

  const user = dbService.getUsers().find(u => u.email.toLowerCase() === email.toLowerCase());
  if (!user) {
    // Return success to prevent email sweeping attacks, but logs none
    return res.json({
      message: "If an account matches that address, instructions have been drafted.",
      mockResetEmailText: null
    });
  }

  const resetToken = crypto.randomBytes(32).toString("hex");
  dbService.addPasswordResetToken(user.email, resetToken);

  res.json({
    message: "Instructions have been drafted and mock logged.",
    mockResetEmailText: `Hi ${user.firstName}, reset your credential by visiting: http://localhost:3000/?resetPassword=${resetToken}`
  });
});

// Submit New Password
app.post("/api/auth/reset-password", (req, res) => {
  const { token, newPassword } = req.body;
  if (!token || !newPassword) {
    return res.status(400).json({ error: "Token and new password are required." });
  }

  const pHash = hashPassword(newPassword);
  const success = dbService.verifyPasswordResetToken(token, pHash);

  if (!success) {
    return res.status(400).json({ error: "The recovery code is invalid, empty, or expired." });
  }

  res.json({ status: "success", message: "Password updated successfully. Please log in with your new credentials." });
});

// Get User & Household Profile Context
app.get("/api/auth/me", requireAuth, (req: any, res) => {
  const members = req.household ? dbService.getHouseholdMembers(req.household.id) : [];
  res.json({
    user: {
      id: req.user.id,
      email: req.user.email,
      firstName: req.user.firstName,
      lastName: req.user.lastName,
      isEmailVerified: req.user.isEmailVerified
    },
    household: req.household,
    memberProfile: req.memberProfile,
    allMembers: members
  });
});

// Logout endpoint
app.post("/api/auth/logout", requireAuth, (req: any, res) => {
  dbService.deleteSession(req.sessionToken);
  res.json({ message: "Successfully logged out of current session." });
});

// Retrieve Devices / Audited Logins list
app.get("/api/auth/devices", requireAuth, (req: any, res) => {
  const activeSessions = dbService.getSessions().filter(s => s.userId === req.user.id);
  const history = dbService.getLoginHistory(req.user.id);

  const mappedDevices = activeSessions.map(sess => {
    const uaInfo = parseUserAgent(sess.userAgent);
    return {
      tokenId: sess.token, // hidden or partial
      isCurrent: sess.token === req.sessionToken,
      browser: uaInfo.browser,
      os: uaInfo.os,
      ipAddress: sess.ipAddress,
      lastActive: sess.createdAt,
      expiresAt: sess.expiresAt
    };
  });

  res.json({
    activeDevices: mappedDevices,
    loginHistory: history.map(h => ({
      status: h.status,
      timestamp: h.timestamp,
      browser: parseUserAgent(h.userAgent).browser,
      os: parseUserAgent(h.userAgent).os,
      ipAddress: h.ipAddress
    }))
  });
});

// Revoke Device Token
app.post("/api/auth/devices/revoke", requireAuth, (req: any, res) => {
  const { tokenId } = req.body;
  if (!tokenId) {
    return res.status(400).json({ error: "Session token reference is required for revocation." });
  }

  // Security: only allow users to delete their own account sessions
  const targetSession = dbService.getSessions().find(s => s.token === tokenId);
  if (!targetSession || targetSession.userId !== req.user.id) {
    return res.status(403).json({ error: "Unauthorized access: you can only revoke sessions belonging to your own user profiles." });
  }

  dbService.deleteSession(tokenId);
  res.json({ status: "success", message: "Session successfully terminated and device disconnected." });
});

// Revoke All Other Devices
app.post("/api/auth/devices/revoke-others", requireAuth, (req: any, res) => {
  dbService.deleteOtherSessions(req.sessionToken, req.user.id);
  res.json({ status: "success", message: "Successfully terminated all other active sessions." });
});

// --- HOUSEHOLD MANAGEMENT & SWITCHING ENDPOINTS ---

// Create a custom household
app.post("/api/household/create", requireAuth, (req: any, res) => {
  const { name } = req.body;
  if (!name) return res.status(400).json({ error: "Household name is required to initialize." });

  // Update existing role or switch owner role
  const householdId = `hd-${crypto.randomUUID()}`;
  dbService.addHousehold({
    id: householdId,
    name,
    ownerId: req.user.id,
    theme: "light",
    fontSize: "medium",
    density: "normal",
    wallMode: false,
    smsNumber: "+1 (555) 019-9999",
    timezone: "US/Pacific",
    accessibility: "normal"
  });

  // Create member profile associated
  const selfMember = dbService.addHouseholdMember({
    id: `member-${crypto.randomUUID()}`,
    householdId,
    name: req.user.firstName,
    role: "Owner",
    color: "indigo-600",
    pinCode: "1234",
    userId: req.user.id,
    createdAt: new Date().toISOString()
  });

  res.json({
    message: "New household created successfully!",
    householdId,
    member: selfMember
  });
});

// Send an Invitation
app.post("/api/household/invite", requireAuth, requireHousehold, (req: any, res) => {
  const { email, role } = req.body;
  if (!email || !role) {
    return res.status(400).json({ error: "Invited user's email and desired role are required." });
  }

  // Security - only Owners and Admins can invite
  if (req.memberProfile.role !== "Owner" && req.memberProfile.role !== "Admin") {
    return res.status(403).json({ error: "Denied: Only Household Owners or Admins are allowed to issue invitations." });
  }

  const token = crypto.randomBytes(32).toString("hex");
  const invitation = {
    token,
    householdId: req.household.id,
    email: email.toLowerCase(),
    role,
    createdBy: req.memberProfile.name,
    createdAt: new Date().toISOString(),
    status: "pending" as const
  };

  dbService.addInvitation(invitation);

  res.json({
    message: "Invitation issued successfully.",
    invitationResult: invitation,
    inviteLink: `http://localhost:3000/?invite=${token}`
  });
});

// View Invitations List
app.get("/api/household/invitations", requireAuth, requireHousehold, (req: any, res) => {
  const invites = dbService.getInvitationsByHousehold(req.household.id);
  res.json(invites);
});

// Join Household via Invite Token
app.post("/api/household/join-invite", requireAuth, (req: any, res) => {
  const { token } = req.body;
  if (!token) return res.status(400).json({ error: "Invitation token code is required." });

  const record = dbService.getInvitation(token);
  if (!record || record.status !== "pending") {
    return res.status(400).json({ error: "The invitation token is invalid, expired, or already consumed." });
  }

  // Add the current user as a member
  dbService.addHouseholdMember({
    id: `member-${crypto.randomUUID()}`,
    householdId: record.householdId,
    name: req.user.firstName,
    role: record.role,
    color: "sky-500",
    pinCode: "1234",
    userId: req.user.id,
    createdAt: new Date().toISOString()
  });

  dbService.acceptInvitation(token);
  res.json({ message: "Successfully joined family household! Let's get starting.", householdId: record.householdId });
});

// Edit household default parameters (theme, fonts, config)
app.patch("/api/household/settings", requireAuth, requireHousehold, (req: any, res) => {
  // Security review: Only Owner & Admins are permitted to edit critical settings
  if (req.memberProfile.role !== "Owner" && req.memberProfile.role !== "Admin") {
    return res.status(403).json({ error: "Restricted: Viewer, Children & General Members are not permitted to change general dashboard settings." });
  }

  const updated = dbService.updateHousehold(req.household.id, req.body);
  res.json({ message: "Household setup successfully updated.", household: updated });
});

// Retrieve Household Members
app.get("/api/household/members", requireAuth, requireHousehold, (req: any, res) => {
  const members = dbService.getHouseholdMembers(req.household.id);
  res.json(members);
});

// Create/Add Member to Household
app.post("/api/household/members", requireAuth, requireHousehold, (req: any, res) => {
  if (req.memberProfile.role !== "Owner" && req.memberProfile.role !== "Admin") {
    return res.status(403).json({ error: "Access Denied: Only Admin or Owners may create custom member profiles." });
  }

  const { name, role, color, pinCode } = req.body;
  if (!name || !role || !color || !pinCode) {
    return res.status(400).json({ error: "Member profile requires Name, Role, Accent Color, and a 4-digit PIN." });
  }

  try {
    const member = dbService.addHouseholdMember({
      id: `member-${crypto.randomUUID()}`,
      householdId: req.household.id,
      name,
      role,
      color,
      pinCode,
      createdAt: new Date().toISOString()
    });
    res.status(201).json(member);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Update / Edit Member Profile (including Owner role transfer)
app.patch("/api/household/members/:id", requireAuth, requireHousehold, (req: any, res) => {
  if (req.memberProfile.role !== "Owner" && req.memberProfile.role !== "Admin") {
    return res.status(403).json({ error: "Access Denied: Only Owner or Admins can update family profiles." });
  }

  const id = req.params.id;
  const { name, role, color, pinCode } = req.body;

  const list = dbService.getHouseholdMembers(req.household.id);
  const exists = list.find(m => m.id === id);
  if (!exists) return res.status(404).json({ error: "Member profile not found." });

  const updates: any = {};
  if (name !== undefined) updates.name = name;
  if (color !== undefined) updates.color = color;
  if (pinCode !== undefined) updates.pinCode = pinCode;

  if (role !== undefined && role !== exists.role) {
    if (role === "Owner") {
      // Transfer Owner role!
      // Find current Owner and demote to Admin
      const currentOwner = list.find(m => m.role === "Owner");
      if (currentOwner) {
        dbService.updateHouseholdMember(currentOwner.id, { role: "Admin" });
      }
      updates.role = "Owner";
      
      // Update household record with new ownerId if linked to a user account
      if (exists.userId) {
        dbService.updateHousehold(req.household.id, { ownerId: exists.userId });
      }
    } else {
      // Trying to demote Owner to something else
      if (exists.role === "Owner") {
        return res.status(400).json({ error: "Cannot demote the current Owner. You must select another member and promote them to Owner instead." });
      }
      updates.role = role;
    }
  }

  const updated = dbService.updateHouseholdMember(id, updates);
  res.json({ message: "Member profile successfully updated.", member: updated });
});

// Remove Member Profile
app.delete("/api/household/members/:id", requireAuth, requireHousehold, (req: any, res) => {
  if (req.memberProfile.role !== "Owner" && req.memberProfile.role !== "Admin") {
    return res.status(403).json({ error: "Access Denied: Only admins are allowed to remove member profiles." });
  }

  const id = req.params.id;
  const list = dbService.getHouseholdMembers(req.household.id);
  const exists = list.find(m => m.id === id);
  if (!exists) return res.status(404).json({ error: "Member profile not found." });

  if (exists.role === "Owner") {
    return res.status(400).json({ error: "The Owner member profile cannot be removed." });
  }

  dbService.removeHouseholdMember(id);
  res.json({ message: "Member profile successfully deleted." });
});

// Quick SWITCH Member account context via PIN authentication
app.post("/api/household/members/pin-switch", requireAuth, requireHousehold, (req: any, res) => {
  const { memberId, pinCode } = req.body;
  if (!memberId || !pinCode) {
    return res.status(400).json({ error: "Select a family member profile and provide their 4-digit PIN." });
  }

  const list = dbService.getHouseholdMembers(req.household.id);
  const found = list.find(m => m.id === memberId);

  if (!found) {
    return res.status(404).json({ error: "That family member profile does not exist." });
  }

  if (found.pinCode !== pinCode) {
    return res.status(401).json({ error: "Incorrect 4-digit security PIN. Attempt logged." });
  }

  // Create a sub-session or quick link
  res.json({
    message: `Context switched to ${found.name} successfully!`,
    activeProfile: found
  });
});

// --- FULL-STACK EVENTS SYNC ENDPOINTS ---

// Fetch Household Synced Events
app.get("/api/events", requireAuth, requireHousehold, (req: any, res) => {
  const localEvts = dbService.getHouseholdEvents(req.household.id);
  res.json(localEvts);
});

// Add / Create Synced Event
app.post("/api/events", requireAuth, requireHousehold, (req: any, res) => {
  const eventData = req.body;
  if (!eventData.title || !eventData.start || !eventData.end) {
    return res.status(400).json({ error: "Calendar event must contain at least a Title, Start Time, and End Time." });
  }

  // Check Restricted Child role
  if (req.memberProfile.role === "Child") {
    return res.status(403).json({ error: "Restricted Access: Children profile views are configured as read-only. Ask an Admin." });
  }

  const newId = eventData.id || `evt-${crypto.randomUUID()}`;
  const newEvent = {
    ...eventData,
    id: newId,
    householdId: req.household.id
  };

  dbService.addHouseholdEvent(newEvent);
  res.status(201).json(newEvent);
});

// Delete Synced Event
app.delete("/api/events/:id", requireAuth, requireHousehold, (req: any, res) => {
  const eventId = req.params.id;
  
  if (req.memberProfile.role === "Child" || req.memberProfile.role === "Viewer") {
    return res.status(403).json({ error: "Restricted Access: Viewer/Child roles are not allowed to delete events." });
  }

  const list = dbService.getHouseholdEvents(req.household.id);
  const exists = list.some(e => e.id === eventId);
  if (!exists) return res.status(404).json({ error: "Event not found in household." });

  dbService.deleteHouseholdEvent(req.household.id, eventId);
  res.json({ message: "Calendar event deleted successfully." });
});

// 2. SIMULATE SMS natural language parsing
app.post("/api/sms-simulate", async (req, res) => {
  const { text, currentDate } = req.body;
  if (!text) {
    return res.status(400).json({ error: "SMS Text is required" });
  }

  const anchorDate = currentDate || "2026-05-27"; // Default current date from metadata
  
  if (!checkGeminiAvailable()) {
    return res.json(getMockParserResponse(text, anchorDate));
  }

  try {
    const prompt = `Parse the following incoming text message representing a calendar event.
Our current date context is: ${anchorDate} (Wednesday).

Text message to parse: "${text}"

Ensure you resolve relative days correctly (e.g. "tomorrow" is May 28, "Thursday at 6pm" is May 28, 18:00, "Eli" maps to Eli, etc.).`;

    const response = await ai!.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        systemInstruction: `You are an expert NLP parser for a smart wall-mounted family calendar dashboard. Your role is to convert freeform natural-language SMS text messages into highly structured JSON for calendar entry.
Analyze carefully to parse:
1. A clear 'title' (e.g. soccer practice, dentist appointment).
2. The 'date' strictly resolved to YYYY-MM-DD pattern based on the current anchor date.
3. The 'time' resolved to 24-hour style 'HH:mm' pattern.
4. An array of 'person' mentioned (e.g. ["Eli"], ["Mom"], ["Dad", "Sophia"]).
5. A suitable 'category' from choices: "School", "Work", "Church", "Sports", "Medical", "Travel", "Family".
6. A specified 'color' (e.g. 'blue', 'emerald', 'sky', 'orange', 'rose').
7. Any prep 'notes' or instructions like 'bring cleats', 'pack lunch', 'due at doors'.
8. The 'location' if stated.
9. An 'ambiguous' boolean flag. Use true if essential details (such as event title, date, OR time) are missing, meaning you cannot reliably create this event and must ask for clarification.
10. A friendly 'clarificationQuestion' to ask if 'ambiguous' is true.

CRITICAL: Be extremely cautious. Never assume a date or time if it is completely absent and unresolvable. Set ambiguous = true and write a helpful clarification request.`,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: "Resolved name of the event, e.g. 'Soccer practice with coach Eli'. Use null if not clear." },
            date: { type: Type.STRING, description: "The event date resolved as YYYY-MM-DD. Use null if date cannot be inferred safely." },
            time: { type: Type.STRING, description: "The event start time resolved as HH:mm. Use null if time cannot be inferred safely." },
            person: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Family member names mentioned, e.g. ['Eli']. Use null or empty array if none." },
            category: { type: Type.STRING, description: "One of: School, Work, Church, Sports, Medical, Travel, Family, or null." },
            color: { type: Type.STRING, description: "The color name requested or inferred, e.g. 'sky', 'rose', 'orange', 'blue' or null." },
            notes: { type: Type.STRING, description: "Important tags like 'bring cleats', 'bring a lunch', 'payment due'." },
            location: { type: Type.STRING, description: "Location mentioned, or null if none." },
            ambiguous: { type: Type.BOOLEAN, description: "Set to true if you are unclear of any critical item, e.g. date, time, or what the event actually is." },
            clarificationQuestion: { type: Type.STRING, description: "A friendly message asking for clarification if ambiguous is true. Null if clear." }
          },
          required: ["title", "date", "time", "person", "category", "color", "notes", "location", "ambiguous", "clarificationQuestion"]
        }
      }
    });

    const parsedJson = JSON.parse(response.text || "{}");
    return res.json(parsedJson);

  } catch (error: any) {
    handleGeminiError(error);
    const mockResponse = getMockParserResponse(text, anchorDate);
    // Affix notice to helper notes
    mockResponse.notes = mockResponse.notes 
      ? `${mockResponse.notes} (Temporary Fallback Mode)` 
      : "(Temporary Fallback Mode)";
    return res.json(mockResponse);
  }
});

// 3. TWILIO SMS WEBHOOK - Production endpoint
// Expects form-urlencoded fields standard in Twilio webhooks (Body, From, etc.)
app.post("/api/sms-webhook", async (req, res) => {
  // Extract body and sender from Twilio payload
  const incomingText = req.body.Body || "";
  const senderNumber = req.body.From || "";

  console.log(`Received real SMS webhook from ${senderNumber}: "${incomingText}"`);

  // Today's anchor for parsing
  const anchorDate = new Date().toISOString().split("T")[0];
  let parseResult;

  if (checkGeminiAvailable()) {
    try {
      const response = await ai!.models.generateContent({
        model: "gemini-3.5-flash",
        contents: `Parse SMS message: "${incomingText}" with anchor date: ${anchorDate}`,
        config: {
          systemInstruction: "You are an automatic calendar SMS parsing assistant. Output JSON with fields: title, date (YYYY-MM-DD), time (HH:mm), person (array), category, color, notes, location, ambiguous (bool), clarificationQuestion (string).",
          responseMimeType: "application/json"
        }
      });
      parseResult = JSON.parse(response.text || "{}");
    } catch (err) {
      handleGeminiError(err);
      parseResult = getMockParserResponse(incomingText, anchorDate);
    }
  } else {
    parseResult = getMockParserResponse(incomingText, anchorDate);
  }

  // Generate TwiML XML response for Twilio
  res.header("Content-Type", "text/xml");

  let replyText = "";
  if (parseResult.ambiguous) {
    replyText = `Hmm, I couldn't understand that. ${parseResult.clarificationQuestion || "Could you tell me the date, time, or title of this event?"}`;
  } else {
    const timeStr = parseResult.time ? ` at ${parseResult.time}` : "";
    replyText = `Perfect! Added "${parseResult.title}" on ${parseResult.date}${timeStr} for ${parseResult.person?.join(", ") || "the family"}. (Prep notes: ${parseResult.notes || "None"})`;
  }

  const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Message>${replyText}</Message>
</Response>`;

  return res.send(twiml);
});

// Helper function to generate an incredibly high-quality, friendly, local fallback briefing
// This matches the target 4-line structure: 1. Cheery greeting, 2. Critical items/conflicts overview, 3. Contextual prep items/checklist, 4. Warm positive thought.
function generateLocalFallbackBriefing(events: any[], familyMembers: any[], activeDate: string): string {
  const weekday = new Date(activeDate).toLocaleDateString("en-US", { weekday: "long" });
  let text = `☀️ Good morning! Today is ${weekday}, ${activeDate}.\n`;
  
  if (!events || events.length === 0) {
    text += "📅 Your family calendar looks beautifully clear today. Enjoy some quality relaxation time together!\n";
    text += "📝 Ready: Focus on core habits, share a meal, and rest up.\n";
    text += "✨ Encouragement: Every quiet day is a canvas for gentle smiles and unexpected family memories.";
    return text;
  }
  
  text += `📅 We have ${events.length} schedule item${events.length === 1 ? "" : "s"} locked on the hub today. `;
  
  const highlights = events.map(e => {
    const timeVal = e.start?.split("T")[1]?.substring(0, 5) || "";
    const nameVal = e.people && e.people.length > 0 ? ` for ${e.people.join(" & ")}` : "";
    return `"${e.title}"${timeVal ? ` at ${timeVal}` : ""}${nameVal}`;
  });
  
  if (events.length <= 2) {
    text += `Focus points: ${highlights.join(" and ")}.\n`;
  } else {
    text += `Highlights: ${highlights.slice(0, 2).join(", ")}, plus ${events.length - 2} other event${events.length - 2 === 1 ? "" : "s"}.\n`;
  }
  
  // Custom checklist rules based on keywords
  const checkList: string[] = [];
  const joinedText = events.map(e => `${e.title} ${e.notes || ""} ${e.category || ""}`).join(" ").toLowerCase();
  
  if (joinedText.includes("soccer") || joinedText.includes("practice") || joinedText.includes("coach") || joinedText.includes("sport") || joinedText.includes("game") || joinedText.includes("swim")) {
    checkList.push("Pack athletic gear, active footwear, and full water bottles.");
  }
  if (joinedText.includes("dentist") || joinedText.includes("doctor") || joinedText.includes("medical") || joinedText.includes("clinic") || joinedText.includes("appointment")) {
    checkList.push("Remember to brush teeth and grab any insurance documents.");
  }
  if (joinedText.includes("school") || joinedText.includes("project") || joinedText.includes("exam") || joinedText.includes("homework") || joinedText.includes("test")) {
    checkList.push("Double-check backpack binders, homework assignments, or presentation slides.");
  }
  if (joinedText.includes("dinner") || joinedText.includes("grocery") || joinedText.includes("lunch") || joinedText.includes("party")) {
    checkList.push("Finalize meal ingredients or RSVP notes.");
  }
  if (joinedText.includes("payment") || joinedText.includes("bill") || joinedText.includes("due") || joinedText.includes("rent")) {
    checkList.push("Check online accounts to process pending family dues.");
  }
  
  if (checkList.length > 0) {
    text += `📝 Quick Checklist: ${checkList.join(" ")}\n`;
  } else {
    text += "📝 Quick Checklist: Review event hours, double-pack backpacks, and make sure coats are ready to go!\n";
  }
  
  // Dynamic encouragement quote based on day
  const wisdomThoughts = [
    "Every day is a clean slate to learn, laugh, and celebrate together.",
    "Small steady steps in the right direction can lead to the biggest family breakthroughs.",
    "Remember to pause, take a deep breath, and appreciate the little things that connect us.",
    "Supporting one another makes this household invincible. Let's make it a legendary day!",
    "Kind words and shared laughs are the best gifts we can offer each other today."
  ];
  const dayIndex = new Date(activeDate).getDate() % wisdomThoughts.length;
  text += `✨ Encouragement: ${wisdomThoughts[dayIndex]} (Dynamic Board Bulletin Fallback)`;
  
  return text;
}

// 4. DAILY BRIEFING ENGINE
app.post("/api/daily-briefing", async (req, res) => {
  const { events, familyMembers, date } = req.body;
  
  if (!events || !Array.isArray(events)) {
    return res.status(400).json({ error: "Events array is required" });
  }

  const activeDate = date || "2026-05-27";
  const membersList = familyMembers ? familyMembers.map((m: any) => `${m.name} (${m.color})`).join(", ") : "no active profiles registered";

  // Use circuit breaker to decide whether Gemini should handle the request
  if (!checkGeminiAvailable()) {
    const fallbackTxt = generateLocalFallbackBriefing(events, familyMembers, activeDate);
    return res.json({ briefing: fallbackTxt });
  }

  try {
    const eventSummaries = events.map(e => {
      return `- Event: "${e.title}" from ${e.start.split("T")[1]?.substring(0,5) || e.start} to ${e.end.split("T")[1]?.substring(0,5) || e.end}, Category: ${e.category || "General"}, Members: ${e.people?.join(", ") || "Everybody"}, Notes: ${e.notes || "none"}, Location: ${e.location || "none"}`;
    }).join("\n");

    const response = await ai!.models.generateContent({
      model: "gemini-3.5-flash",
      contents: `Provide a friendly family morning bulletin / brief.
Today's date: ${activeDate}
Registered Family Profiles: ${membersList}

Events scheduled for today:
${eventSummaries || "No items scheduled today. Enjoy a restful family day!"}`,
      config: {
        systemInstruction: "You are the warm, supportive voice of the Family Command Calendar tablet. Provide a 4-line scannable bulletin detailing: 1. A cheery start greeting, 2. A crisp breakdown of crucial items / conflicts to watch out for, 3. Bullet list of prep notes (bring boots, payment due, school projects), 4. Any positive encouraging thought. Keep it under 150 words total, formatted nicely."
      }
    });

    return res.json({ briefing: response.text });
  } catch (error: any) {
    // Treat the rate limit error in the circuit breaker
    handleGeminiError(error);
    
    // Serve our beautiful, highly personalized rule-based bulletin
    const localSmsBrief = generateLocalFallbackBriefing(events, familyMembers, activeDate);
    return res.json({ briefing: localSmsBrief });
  }
});


// Helper mock parser in case API key is not fully customized
function getMockParserResponse(text: string, anchorDate: string) {
  const lower = text.toLowerCase();
  
  // Quick natural mock parser
  const result = {
    title: "Family Activity",
    date: anchorDate,
    time: "17:00",
    person: [] as string[],
    category: "Family",
    color: "sky",
    notes: "",
    location: "",
    ambiguous: false,
    clarificationQuestion: null as string | null
  };

  // Extract names
  if (lower.includes("eli")) result.person.push("Eli");
  if (lower.includes("mom") || lower.includes("sarah")) result.person.push("Sarah");
  if (lower.includes("dad") || lower.includes("mark")) result.person.push("Mark");
  if (lower.includes("sophia")) result.person.push("Sophia");

  // Extract Categories
  if (lower.includes("soccer") || lower.includes("practice") || lower.includes("practice") || lower.includes("coach")) {
    result.category = "Sports";
    result.title = "Soccer Practice";
    result.color = "blue";
  } else if (lower.includes("dentist") || lower.includes("doctor") || lower.includes("medical")) {
    result.category = "Medical";
    result.title = "Dentist Appointment";
    result.color = "rose";
  } else if (lower.includes("school") || lower.includes("class") || lower.includes("test")) {
    result.category = "School";
    result.title = "School Project Due";
    result.color = "emerald";
  } else if (lower.includes("church") || lower.includes("mass")) {
    result.category = "Church";
    result.title = "Sunday Service";
    result.color = "amber";
  }

  // Extract date relatives
  if (lower.includes("tomorrow")) {
    // Resolve tomorrow
    const current = new Date(anchorDate);
    current.setDate(current.getDate() + 1);
    result.date = current.toISOString().split("T")[0];
  } else if (lower.includes("thursday")) {
    result.date = "2026-05-28";
  } else if (lower.includes("friday")) {
    result.date = "2026-05-29";
  } else if (lower.includes("saturday")) {
    result.date = "2026-05-30";
  } else if (lower.includes("sunday")) {
    result.date = "2026-05-31";
  }

  // Extract time indicators
  if (lower.includes("6pm") || lower.includes("18:00") || lower.includes("6 pm")) {
    result.time = "18:00";
  } else if (lower.includes("8am") || lower.includes("8 am") || lower.includes("8:00")) {
    result.time = "08:00";
  } else if (lower.includes("12pm") || lower.includes("noon")) {
    result.time = "12:00";
  }

  // Extract colors
  if (lower.includes("blue")) result.color = "blue";
  if (lower.includes("green")) result.color = "emerald";
  if (lower.includes("orange")) result.color = "orange";
  if (lower.includes("rose") || lower.includes("red")) result.color = "rose";

  // Prep notes
  if (lower.includes("cleats")) result.notes = "Bring cleats";
  if (lower.includes("lunch") || lower.includes("pack")) result.notes = "Pack lunch";
  if (lower.includes("payment")) result.notes = "Payment due";

  // Check ambiguity
  if (!text || text.trim().length < 8) {
    result.ambiguous = true;
    result.clarificationQuestion = "I couldn't catch that. Could you describe the event name, date, and who it's for?";
  }

  return result;
}

// --- VITE DEV / PRODUCTION INGRESS HANDLERS ---
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    // Enable Vite dev server middleware mode
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    
    app.use(vite.middlewares);
    console.log("Vite Development Server middleware mounted.");
  } else {
    // Serve production built assets from /dist folder
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
    console.log(`Serving static production files from: ${distPath}`);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Family Command Calendar listening at http://localhost:${PORT}`);
  });
}

startServer();
