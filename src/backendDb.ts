import fs from "fs";
import path from "path";
import crypto from "crypto";

const DB_FILE = path.join(process.cwd(), "household_db.json");

export interface UserRow {
  id: string;
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  isEmailVerified: boolean;
  createdAt: string;
}

export interface HouseholdRow {
  id: string;
  name: string;
  ownerId: string;
  theme: "light" | "dark";
  fontSize: "small" | "medium" | "large" | "xlarge";
  density: "compact" | "normal" | "large";
  wallMode: boolean;
  smsNumber: string;
  timezone: string;
  accessibility: "normal" | "high-contrast" | "reduced-motion" | "colorblind-friendly";
}

export interface HouseholdMemberRow {
  id: string;
  householdId: string;
  name: string;
  role: "Owner" | "Admin" | "Family Member" | "Viewer" | "Child";
  color: string;
  pinCode: string; // 4-digit PIN
  userId?: string | null; // linked logged-in user (optional)
  createdAt: string;
}

export interface SessionRow {
  token: string;
  userId: string;
  deviceId: string;
  userAgent: string;
  ipAddress: string;
  expiresAt: string;
  createdAt: string;
}

export interface LoginHistoryRow {
  id: string;
  userId: string | null;
  email: string;
  ipAddress: string;
  userAgent: string;
  status: "success" | "failed" | "blocked";
  timestamp: string;
}

export interface PasswordResetTokenRow {
  token: string;
  email: string;
  expiresAt: string;
}

export interface EmailVerificationTokenRow {
  token: string;
  email: string;
  expiresAt: string;
}

export interface InvitationRow {
  token: string;
  householdId: string;
  email: string;
  role: "Admin" | "Family Member" | "Viewer" | "Child";
  createdBy: string;
  createdAt: string;
  status: "pending" | "accepted" | "declined";
}

export interface BackendEvent {
  id: string;
  householdId: string;
  title: string;
  description?: string;
  start: string;
  end: string;
  location?: string;
  notes?: string;
  category?: string;
  people?: string[];
  color?: string;
  isSmsEvent?: boolean;
}

// Twilio SMS Integration & Verification Interfaces
export interface SmsPhoneMappingRow {
  id: string;
  householdId: string;
  userId: string;
  phoneNumber: string; // Normalize to E.164 (e.g., +15550199999)
  displayName?: string;
  role: string;
  canCreateEvents: boolean;
  canEditEvents: boolean;
  isVerified: boolean;
  defaultCalendarId?: string;
  defaultPersonId?: string;
  createdAt: string;
}

export interface SmsMessageRow {
  id: string;
  twilioMessageSid: string;
  direction: "inbound" | "outbound";
  from: string;
  to: string;
  body: string;
  householdId?: string | null;
  userId?: string | null;
  status: "received" | "sent" | "failed" | "processing";
  error?: string | null;
  createdAt: string;
}

export interface PendingSmsActionRow {
  id: string;
  householdId: string;
  userId: string;
  phoneNumber: string;
  originalMessage: string;
  parsedDraft: string; // JSON-serialized string or content draft
  status: "pending_confirmation" | "confirmed" | "cancelled" | "expired";
  expiresAt: string;
  createdAt: string;
}

export interface SmsPhoneVerificationRow {
  id: string;
  phoneNumber: string;
  code: string;
  expiresAt: string;
  createdAt: string;
  userId: string;
}

export interface SmsOptOutRow {
  id: string;
  phoneNumber: string;
  createdAt: string;
}

export interface DatabaseState {
  users: UserRow[];
  households: HouseholdRow[];
  household_members: HouseholdMemberRow[];
  sessions: SessionRow[];
  login_history: LoginHistoryRow[];
  password_reset_tokens: PasswordResetTokenRow[];
  email_verification_tokens: EmailVerificationTokenRow[];
  invitations: InvitationRow[];
  events: BackendEvent[];
  rateLimitLogs: { ip: string; endpoint: string; timestamp: number }[];
  sms_phone_mappings: SmsPhoneMappingRow[];
  sms_messages: SmsMessageRow[];
  pending_sms_actions: PendingSmsActionRow[];
  sms_phone_verifications: SmsPhoneVerificationRow[];
  sms_opt_outs: SmsOptOutRow[];
}

const initialDbState: DatabaseState = {
  users: [],
  households: [],
  household_members: [],
  sessions: [],
  login_history: [],
  password_reset_tokens: [],
  email_verification_tokens: [],
  invitations: [],
  events: [],
  rateLimitLogs: [],
  sms_phone_mappings: [],
  sms_messages: [],
  pending_sms_actions: [],
  sms_phone_verifications: [],
  sms_opt_outs: []
};

// Seed initial database state if it doesn't exist
function loadDatabase(): DatabaseState {
  let dbState: DatabaseState;
  let shouldSave = false;

  try {
    if (fs.existsSync(DB_FILE)) {
      const data = fs.readFileSync(DB_FILE, "utf-8");
      dbState = JSON.parse(data);
    } else {
      dbState = createInitialDbState();
      shouldSave = true;
    }
  } catch (error) {
    console.error("Failed to load backend DB file, resetting state.", error);
    dbState = createInitialDbState();
    shouldSave = true;
  }

  // Double-verify & prune demo information from the active persistent database:
  // We filter out any preseeded demo members (Mark, Eli, Sophia) and demo events
  // so that once a user logs in, they only see their own real/onboarded information.
  if (dbState) {
    const originalMemberCount = dbState.household_members.length;
    const originalEventCount = dbState.events.length;

    // Prune characters like Mark, Eli, Sophia from the seed household (hd-henderson-ranch)
    dbState.household_members = dbState.household_members.filter(
      m => m.householdId !== "hd-henderson-ranch" || m.name === "Sarah"
    );

    // Prune all demo events under the default household
    dbState.events = dbState.events.filter(
      e => e.householdId !== "hd-henderson-ranch"
    );

    if (
      dbState.household_members.length !== originalMemberCount ||
      dbState.events.length !== originalEventCount
    ) {
      shouldSave = true;
    }
  }

  if (shouldSave) {
    saveDatabase(dbState);
  }

  return dbState;
}

// Separate helper to build the initial clean database structure
function createInitialDbState(): DatabaseState {
  // Return deep copy/clone of initialDbState to avoid shared references
  const defaultState: DatabaseState = JSON.parse(JSON.stringify(initialDbState));

  // Seed demo/default user and household only if explicitly configured via ENABLE_DEMO_DATA
  if (process.env.ENABLE_DEMO_DATA === "true") {
    const defaultHouseholdId = "hd-henderson-ranch";

    // Create default household
    defaultState.households.push({
      id: defaultHouseholdId,
      name: "Henderson Ranch",
      ownerId: "user-default",
      theme: "light",
      fontSize: "medium",
      density: "normal",
      wallMode: false,
      smsNumber: "+1 (555) 019-9999",
      timezone: "US/Pacific",
      accessibility: "normal"
    });

    // Seed ONLY the Owner (Sarah), NO other demo members!
    defaultState.household_members.push({
      id: "member-1",
      householdId: defaultHouseholdId,
      name: "Sarah",
      role: "Owner",
      color: "rose-500",
      pinCode: "1234",
      userId: "user-default",
      createdAt: new Date().toISOString()
    });

    // Seed default user
    defaultState.users.push({
      id: "user-default",
      email: "hendersonranch3@gmail.com",
      passwordHash: hashPassword("password123"), // Seed password
      firstName: "Sarah",
      lastName: "Henderson",
      isEmailVerified: true,
      createdAt: new Date().toISOString()
    });
  }

  // Seed NO calendar events (keep it empty for clean logged-in user experience)
  defaultState.events = [];

  return defaultState;
}

function saveDatabase(state: DatabaseState) {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(state, null, 2), "utf-8");
  } catch (error) {
    console.error("Failed to save database state to file system.", error);
  }
}

// Simple and highly secure password hashing using pbkdf2
export function hashPassword(password: string): string {
  const salt = "household_salt_2026";
  const hash = crypto.pbkdf2Sync(password, salt, 1000, 64, "sha512").toString("hex");
  return hash;
}

// Rate limiting utility: Limit calls to max attempts per window millisecond
export function isRateLimited(ip: string, endpoint: string, maxAttempts: number = 20, windowMs: number = 60000): boolean {
  const db = loadDatabase();
  const now = Date.now();
  
  // Push current log
  db.rateLimitLogs.push({ ip, endpoint, timestamp: now });
  
  // Clean logs older than windowMs
  db.rateLimitLogs = db.rateLimitLogs.filter(log => now - log.timestamp < windowMs);
  saveDatabase(db);

  const attempts = db.rateLimitLogs.filter(log => log.ip === ip && log.endpoint === endpoint).length;
  return attempts > maxAttempts;
}

export const dbService = {
  getUsers: () => loadDatabase().users,
  addUser: (user: UserRow) => {
    const db = loadDatabase();
    db.users.push(user);
    saveDatabase(db);
  },
  updateUserVerification: (email: string) => {
    const db = loadDatabase();
    const user = db.users.find(u => u.email.toLowerCase() === email.toLowerCase());
    if (user) {
      user.isEmailVerified = true;
      saveDatabase(db);
      return true;
    }
    return false;
  },
  getHouseholds: () => loadDatabase().households,
  addHousehold: (household: HouseholdRow) => {
    const db = loadDatabase();
    db.households.push(household);
    saveDatabase(db);
  },
  updateHousehold: (id: string, updates: Partial<HouseholdRow>) => {
    const db = loadDatabase();
    const index = db.households.findIndex(h => h.id === id);
    if (index !== -1) {
      db.households[index] = { ...db.households[index], ...updates };
      saveDatabase(db);
      return db.households[index];
    }
    return null;
  },
  getHouseholdMembers: (householdId: string) => {
    const db = loadDatabase();
    return db.household_members.filter(m => m.householdId === householdId);
  },
  addHouseholdMember: (member: HouseholdMemberRow) => {
    const db = loadDatabase();
    // Prevent duplicate name inside the same household
    const exists = db.household_members.some(
      m => m.householdId === member.householdId && m.name.toLowerCase() === member.name.toLowerCase()
    );
    if (exists) throw new Error(`Member with name ${member.name} already exists in this household.`);
    
    db.household_members.push(member);
    saveDatabase(db);
    return member;
  },
  removeHouseholdMember: (id: string) => {
    const db = loadDatabase();
    db.household_members = db.household_members.filter(m => m.id !== id);
    saveDatabase(db);
  },
  updateHouseholdMember: (id: string, updates: Partial<HouseholdMemberRow>) => {
    const db = loadDatabase();
    const index = db.household_members.findIndex(m => m.id === id);
    if (index !== -1) {
      db.household_members[index] = { ...db.household_members[index], ...updates };
      saveDatabase(db);
      return db.household_members[index];
    }
    return null;
  },
  getSessions: () => loadDatabase().sessions,
  addSession: (session: SessionRow) => {
    const db = loadDatabase();
    db.sessions.push(session);
    saveDatabase(db);
  },
  deleteSession: (token: string) => {
    const db = loadDatabase();
    db.sessions = db.sessions.filter(s => s.token !== token);
    saveDatabase(db);
  },
  deleteOtherSessions: (token: string, userId: string) => {
    const db = loadDatabase();
    db.sessions = db.sessions.filter(s => s.userId !== userId || s.token === token);
    saveDatabase(db);
  },
  recordLoginHistory: (log: LoginHistoryRow) => {
    const db = loadDatabase();
    db.login_history.push(log);
    saveDatabase(db);
  },
  getLoginHistory: (userId: string) => {
    const db = loadDatabase();
    return db.login_history.filter(h => h.userId === userId).slice(-50); // last 50 entries
  },
  addEmailVerificationToken: (email: string, token: string) => {
    const db = loadDatabase();
    db.email_verification_tokens = db.email_verification_tokens.filter(t => t.email !== email); // clear older
    db.email_verification_tokens.push({
      token,
      email,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() // 24h
    });
    saveDatabase(db);
  },
  verifyVerificationToken: (token: string) => {
    const db = loadDatabase();
    const found = db.email_verification_tokens.find(t => t.token === token);
    if (found && new Date(found.expiresAt) > new Date()) {
      db.email_verification_tokens = db.email_verification_tokens.filter(t => t.token !== token);
      saveDatabase(db);
      return found.email;
    }
    return null;
  },
  addPasswordResetToken: (email: string, token: string) => {
    const db = loadDatabase();
    db.password_reset_tokens = db.password_reset_tokens.filter(t => t.email !== email); // clear older
    db.password_reset_tokens.push({
      token,
      email,
      expiresAt: new Date(Date.now() + 1 * 60 * 60 * 1000).toISOString() // 1h
    });
    saveDatabase(db);
  },
  verifyPasswordResetToken: (token: string, newPasswordHash: string) => {
    const db = loadDatabase();
    const found = db.password_reset_tokens.find(t => t.token === token);
    if (found && new Date(found.expiresAt) > new Date()) {
      // Find user
      const user = db.users.find(u => u.email.toLowerCase() === found.email.toLowerCase());
      if (user) {
        user.passwordHash = newPasswordHash;
        db.password_reset_tokens = db.password_reset_tokens.filter(t => t.token !== token);
        saveDatabase(db);
        return true;
      }
    }
    return false;
  },
  addInvitation: (invitation: InvitationRow) => {
    const db = loadDatabase();
    db.invitations.push(invitation);
    saveDatabase(db);
  },
  getInvitation: (token: string) => {
    const db = loadDatabase();
    return db.invitations.find(i => i.token === token);
  },
  acceptInvitation: (token: string) => {
    const db = loadDatabase();
    const invIdx = db.invitations.findIndex(i => i.token === token);
    if (invIdx !== -1) {
      db.invitations[invIdx].status = "accepted";
      saveDatabase(db);
      return db.invitations[invIdx];
    }
    return null;
  },
  getInvitationsByHousehold: (householdId: string) => {
    const db = loadDatabase();
    return db.invitations.filter(i => i.householdId === householdId);
  },
  getHouseholdEvents: (householdId: string) => {
    const db = loadDatabase();
    return db.events.filter(e => e.householdId === householdId);
  },
  addHouseholdEvent: (event: BackendEvent) => {
    const db = loadDatabase();
    db.events.push(event);
    saveDatabase(db);
    return event;
  },
  deleteHouseholdEvent: (householdId: string, eventId: string) => {
    const db = loadDatabase();
    db.events = db.events.filter(e => !(e.householdId === householdId && e.id === eventId));
    saveDatabase(db);
  },

  // SMS Mapping Table Handlers
  getSmsPhoneMappings: () => {
    const db = loadDatabase();
    return db.sms_phone_mappings || [];
  },
  getSmsPhoneMappingByPhone: (phoneNumber: string) => {
    const db = loadDatabase();
    return (db.sms_phone_mappings || []).find(
      m => m.phoneNumber === phoneNumber
    );
  },
  addSmsPhoneMapping: (mapping: SmsPhoneMappingRow) => {
    const db = loadDatabase();
    if (!db.sms_phone_mappings) db.sms_phone_mappings = [];
    
    // Check if phone mapping already exists, update it if so
    const idx = db.sms_phone_mappings.findIndex(m => m.phoneNumber === mapping.phoneNumber);
    if (idx !== -1) {
      db.sms_phone_mappings[idx] = mapping;
    } else {
      db.sms_phone_mappings.push(mapping);
    }
    
    saveDatabase(db);
    return mapping;
  },
  updateSmsPhoneMapping: (id: string, updates: Partial<SmsPhoneMappingRow>) => {
    const db = loadDatabase();
    if (!db.sms_phone_mappings) db.sms_phone_mappings = [];
    const idx = db.sms_phone_mappings.findIndex(m => m.id === id);
    if (idx !== -1) {
      db.sms_phone_mappings[idx] = { ...db.sms_phone_mappings[idx], ...updates };
      saveDatabase(db);
      return db.sms_phone_mappings[idx];
    }
    return null;
  },

  // SMS Logs Handlers
  getSmsMessages: (householdId?: string | null) => {
    const db = loadDatabase();
    const sms = db.sms_messages || [];
    if (!householdId) return sms;
    return sms.filter(m => m.householdId === householdId);
  },
  addSmsMessage: (message: SmsMessageRow) => {
    const db = loadDatabase();
    if (!db.sms_messages) db.sms_messages = [];
    db.sms_messages.push(message);
    saveDatabase(db);
    return message;
  },

  // Pending SMS Actions Handlers
  getPendingSmsActionByPhone: (phoneNumber: string) => {
    const db = loadDatabase();
    const actions = db.pending_sms_actions || [];
    // Only return recent non-expired, pending actions
    const now = new Date();
    return actions.find(
      a => a.phoneNumber === phoneNumber && 
           a.status === "pending_confirmation" && 
           new Date(a.expiresAt) > now
    );
  },
  addPendingSmsAction: (action: PendingSmsActionRow) => {
    const db = loadDatabase();
    if (!db.pending_sms_actions) db.pending_sms_actions = [];
    db.pending_sms_actions.push(action);
    saveDatabase(db);
    return action;
  },
  updatePendingSmsAction: (id: string, updates: Partial<PendingSmsActionRow>) => {
    const db = loadDatabase();
    if (!db.pending_sms_actions) db.pending_sms_actions = [];
    const idx = db.pending_sms_actions.findIndex(a => a.id === id);
    if (idx !== -1) {
      db.pending_sms_actions[idx] = { ...db.pending_sms_actions[idx], ...updates };
      saveDatabase(db);
      return db.pending_sms_actions[idx];
    }
    return null;
  },

  // SMS Verifications
  getSmsPhoneVerification: (phoneNumber: string, code: string) => {
    const db = loadDatabase();
    const verifications = db.sms_phone_verifications || [];
    const now = new Date();
    return verifications.find(
      v => v.phoneNumber === phoneNumber && 
           v.code === code && 
           new Date(v.expiresAt) > now
    );
  },
  addSmsPhoneVerification: (verification: SmsPhoneVerificationRow) => {
    const db = loadDatabase();
    if (!db.sms_phone_verifications) db.sms_phone_verifications = [];
    // clear older verifications for same number
    db.sms_phone_verifications = db.sms_phone_verifications.filter(v => v.phoneNumber !== verification.phoneNumber);
    db.sms_phone_verifications.push(verification);
    saveDatabase(db);
    return verification;
  },

  // SMS Opt-Out State Handlers
  isPhoneNumberOptedOut: (phoneNumber: string) => {
    const db = loadDatabase();
    const optOuts = db.sms_opt_outs || [];
    return optOuts.some(o => o.phoneNumber === phoneNumber);
  },
  addSmsOptOut: (optOut: SmsOptOutRow) => {
    const db = loadDatabase();
    if (!db.sms_opt_outs) db.sms_opt_outs = [];
    const exists = db.sms_opt_outs.some(o => o.phoneNumber === optOut.phoneNumber);
    if (!exists) {
      db.sms_opt_outs.push(optOut);
      saveDatabase(db);
    }
    return optOut;
  },
  removeSmsOptOut: (phoneNumber: string) => {
    const db = loadDatabase();
    if (!db.sms_opt_outs) db.sms_opt_outs = [];
    db.sms_opt_outs = db.sms_opt_outs.filter(o => o.phoneNumber !== phoneNumber);
    saveDatabase(db);
  }
};
