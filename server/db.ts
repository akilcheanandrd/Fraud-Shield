import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AiAnalysis,
  AlertItem,
  AuditLogEntry,
  CustomerProfile,
  DashboardMetrics,
  EmailAlertLogEntry,
  PaymentMethod,
  RiskLevel,
  TransactionRecord,
  TransactionStatus,
} from '../src/types.ts';
import {
  buildSyntheticTransaction,
  createRng,
  generateSyntheticCustomers,
} from './syntheticData.ts';
import { trainFraudModel } from './mlEngine.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'fraudshield.db');

let db: DatabaseSync;
let nextTxSeq = 10001;

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function initDatabase(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  // Train ML model on startup before seeding/scoring
  trainFraudModel();

  db.exec(`
    CREATE TABLE IF NOT EXISTS customers (
      customer_id TEXT PRIMARY KEY,
      segment TEXT NOT NULL,
      account_age_days INTEGER NOT NULL,
      home_location TEXT NOT NULL,
      home_country TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      avg_amount REAL NOT NULL,
      std_amount REAL NOT NULL,
      preferred_categories_json TEXT NOT NULL,
      trusted_device_id TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      merchant TEXT NOT NULL,
      category TEXT NOT NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      location TEXT NOT NULL,
      country TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      payment_method TEXT NOT NULL,
      device_id TEXT NOT NULL,
      is_new_device INTEGER NOT NULL DEFAULT 0,
      ip_risk INTEGER NOT NULL DEFAULT 0,
      timestamp TEXT NOT NULL,
      tx_frequency_1h INTEGER NOT NULL DEFAULT 1,
      rapid_burst_5m INTEGER NOT NULL DEFAULT 1,
      avg_customer_spend REAL NOT NULL,
      distance_from_home_km REAL NOT NULL DEFAULT 0,
      risk_score INTEGER NOT NULL,
      risk_level TEXT NOT NULL,
      status TEXT NOT NULL,
      flagged_reasons_json TEXT NOT NULL,
      feature_contributions_json TEXT NOT NULL,
      ml_model_version TEXT NOT NULL,
      ai_analysis_json TEXT,
      reviewed_by TEXT,
      reviewed_at TEXT,
      FOREIGN KEY (customer_id) REFERENCES customers(customer_id)
    );

    CREATE INDEX IF NOT EXISTS idx_tx_timestamp ON transactions(timestamp DESC);
    CREATE INDEX IF NOT EXISTS idx_tx_status ON transactions(status);
    CREATE INDEX IF NOT EXISTS idx_tx_risk_score ON transactions(risk_score DESC);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_id TEXT NOT NULL,
      admin_name TEXT NOT NULL,
      action TEXT NOT NULL,
      previous_status TEXT NOT NULL,
      new_status TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      risk_score INTEGER NOT NULL,
      amount REAL NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (transaction_id) REFERENCES transactions(id)
    );

    CREATE TABLE IF NOT EXISTS alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_id TEXT NOT NULL,
      severity TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      risk_score INTEGER NOT NULL,
      amount REAL NOT NULL,
      location TEXT NOT NULL,
      acknowledged INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (transaction_id) REFERENCES transactions(id)
    );

    CREATE TABLE IF NOT EXISTS email_alert_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_id TEXT NOT NULL,
      recipient_email TEXT NOT NULL,
      risk_score INTEGER NOT NULL,
      risk_level TEXT NOT NULL,
      reasons_json TEXT NOT NULL,
      status TEXT NOT NULL,
      error_message TEXT,
      sent_at TEXT NOT NULL
    );
  `);

  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM transactions').get() as { cnt: number };
  if (countRow.cnt === 0) {
    seedSyntheticData();
  } else {
    // Recover sequence number safely
    const maxRow = db
      .prepare("SELECT id FROM transactions WHERE id LIKE 'TXN-%' ORDER BY id DESC LIMIT 1")
      .get() as { id?: string } | undefined;
    if (maxRow?.id) {
      const parsed = Number.parseInt(maxRow.id.replace('TXN-', ''), 10);
      if (Number.isFinite(parsed)) nextTxSeq = parsed + 1;
    }
  }
}

function seedSyntheticData(): void {
  const customers = generateSyntheticCustomers();
  const insertCustomer = db.prepare(`
    INSERT INTO customers (
      customer_id, segment, account_age_days, home_location, home_country,
      latitude, longitude, avg_amount, std_amount, preferred_categories_json, trusted_device_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const c of customers) {
    insertCustomer.run(
      c.customerId,
      c.segment,
      c.accountAgeDays,
      c.homeLocation,
      c.homeCountry,
      c.latitude,
      c.longitude,
      c.avgAmount,
      c.stdAmount,
      JSON.stringify(c.preferredCategories),
      c.trustedDeviceId
    );
  }

  const rand = createRng(20261220);
  const now = Date.now();
  const totalSeed = 88;
  const createdRecords: Array<{ id: string; status: TransactionStatus; riskScore: number; amount: number; ts: string; location: string }> = [];

  for (let i = 0; i < totalSeed; i++) {
    const daysAgo = (totalSeed - 1 - i) / (totalSeed / 14); // spread over 14 days
    const jitterMs = Math.floor(rand() * 3600 * 1000 * 2);
    const ts = new Date(now - daysAgo * 24 * 3600 * 1000 - jitterMs).toISOString();
    const customer = customers[Math.floor(rand() * customers.length)];

    const tx = buildSyntheticTransaction(customer, nextTxSeq++, ts, rand, 'auto');
    let finalStatus: TransactionStatus = tx.scoring.suggestedStatus;
    let reviewedBy: string | null = null;
    let reviewedAt: string | null = null;

    // Seed some historical human-reviewed decisions for a realistic banking dashboard & audit log
    const isOlder = i < totalSeed - 18;
    if (isOlder && tx.scoring.riskLevel === 'High Risk' && rand() < 0.72) {
      finalStatus = 'Blocked';
      reviewedBy = rand() < 0.5 ? 'A. Krishnan (Lead Analyst)' : 'M. Patel (Risk Officer)';
      reviewedAt = new Date(new Date(ts).getTime() + 18 * 60 * 1000).toISOString();
    } else if (isOlder && tx.scoring.riskLevel === 'Medium Risk' && rand() < 0.55) {
      finalStatus = rand() < 0.65 ? 'Approved' : 'Rejected';
      reviewedBy = rand() < 0.5 ? 'R. Verma (Fraud Ops)' : 'A. Krishnan (Lead Analyst)';
      reviewedAt = new Date(new Date(ts).getTime() + 26 * 60 * 1000).toISOString();
    }

    insertTransactionRecord({
      id: tx.id,
      customerId: tx.customerId,
      merchant: tx.merchant,
      category: tx.category,
      amount: tx.amount,
      currency: tx.currency,
      location: tx.location,
      country: tx.country,
      latitude: tx.latitude,
      longitude: tx.longitude,
      paymentMethod: tx.paymentMethod,
      deviceId: tx.deviceId,
      isNewDevice: tx.isNewDevice,
      ipRisk: tx.ipRisk,
      timestamp: tx.timestamp,
      txFrequency1h: tx.txFrequency1h,
      rapidBurst5m: tx.rapidBurst5m,
      avgCustomerSpend: tx.avgCustomerSpend,
      distanceFromHomeKm: tx.distanceFromHomeKm,
      riskScore: tx.scoring.riskScore,
      riskLevel: tx.scoring.riskLevel,
      status: finalStatus,
      flaggedReasons: tx.scoring.flaggedReasons,
      featureContributions: tx.scoring.featureContributions,
      mlModelVersion: tx.scoring.mlModelVersion,
      aiAnalysis: null,
      reviewedBy,
      reviewedAt,
    });

    createdRecords.push({
      id: tx.id,
      status: finalStatus,
      riskScore: tx.scoring.riskScore,
      amount: tx.amount,
      ts: tx.timestamp,
      location: tx.location,
    });

    if (reviewedBy && reviewedAt) {
      const action =
        finalStatus === 'Blocked'
          ? 'Mark Fraudulent'
          : finalStatus === 'Approved'
            ? 'Approve'
            : 'Reject';
      const notes =
        finalStatus === 'Blocked'
          ? 'Confirmed unauthorized cross-border attempt following customer verification.'
          : finalStatus === 'Approved'
            ? 'Cardholder confirmed legitimate travel-related purchase via SMS challenge.'
            : 'Declined after velocity check failed secondary analyst verification.';
      db.prepare(`
        INSERT INTO audit_logs (transaction_id, admin_name, action, previous_status, new_status, notes, risk_score, amount, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        tx.id,
        reviewedBy,
        action,
        'Suspicious',
        finalStatus,
        notes,
        tx.scoring.riskScore,
        tx.amount,
        reviewedAt
      );
    }

    if (tx.scoring.riskLevel === 'High Risk' || (tx.scoring.riskLevel === 'Medium Risk' && !isOlder)) {
      const severity = tx.scoring.riskLevel === 'High Risk' ? 'critical' : 'warning';
      const acknowledged = isOlder && finalStatus !== 'Suspicious' ? 1 : 0;
      db.prepare(`
        INSERT INTO alerts (transaction_id, severity, title, message, risk_score, amount, location, acknowledged, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        tx.id,
        severity,
        severity === 'critical'
          ? `High-Risk Transaction Flagged (${tx.scoring.riskScore}/100)`
          : `Unusual Activity Detected (${tx.scoring.riskScore}/100)`,
        tx.scoring.flaggedReasons[0] || `Review required for $${tx.amount.toFixed(2)} in ${tx.location}.`,
        tx.scoring.riskScore,
        tx.amount,
        tx.location,
        acknowledged,
        tx.timestamp
      );
    }
  }
}

export function allocateNextTransactionId(): string {
  return `TXN-${String(nextTxSeq++).padStart(6, '0')}`;
}

function mapTransactionRow(row: Record<string, unknown>): TransactionRecord {
  return {
    id: String(row.id),
    customerId: String(row.customer_id),
    merchant: String(row.merchant),
    category: String(row.category),
    amount: Number(row.amount),
    currency: String(row.currency),
    location: String(row.location),
    country: String(row.country),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    paymentMethod: String(row.payment_method) as PaymentMethod,
    deviceId: String(row.device_id),
    isNewDevice: Boolean(row.is_new_device),
    ipRisk: Number(row.ip_risk),
    timestamp: String(row.timestamp),
    txFrequency1h: Number(row.tx_frequency_1h),
    rapidBurst5m: Number(row.rapid_burst_5m),
    avgCustomerSpend: Number(row.avg_customer_spend),
    distanceFromHomeKm: Number(row.distance_from_home_km),
    riskScore: Number(row.risk_score),
    riskLevel: String(row.risk_level) as RiskLevel,
    status: String(row.status) as TransactionStatus,
    flaggedReasons: safeJsonParse(row.flagged_reasons_json as string, []),
    featureContributions: safeJsonParse(row.feature_contributions_json as string, []),
    mlModelVersion: String(row.ml_model_version),
    aiAnalysis: safeJsonParse<AiAnalysis | null>(row.ai_analysis_json as string | null, null),
    reviewedBy: row.reviewed_by ? String(row.reviewed_by) : null,
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
  };
}

export function insertTransactionRecord(tx: TransactionRecord): void {
  db.prepare(`
    INSERT INTO transactions (
      id, customer_id, merchant, category, amount, currency, location, country,
      latitude, longitude, payment_method, device_id, is_new_device, ip_risk,
      timestamp, tx_frequency_1h, rapid_burst_5m, avg_customer_spend,
      distance_from_home_km, risk_score, risk_level, status,
      flagged_reasons_json, feature_contributions_json, ml_model_version,
      ai_analysis_json, reviewed_by, reviewed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    tx.id,
    tx.customerId,
    tx.merchant,
    tx.category,
    tx.amount,
    tx.currency,
    tx.location,
    tx.country,
    tx.latitude,
    tx.longitude,
    tx.paymentMethod,
    tx.deviceId,
    tx.isNewDevice ? 1 : 0,
    tx.ipRisk,
    tx.timestamp,
    tx.txFrequency1h,
    tx.rapidBurst5m,
    tx.avgCustomerSpend,
    tx.distanceFromHomeKm,
    tx.riskScore,
    tx.riskLevel,
    tx.status,
    JSON.stringify(tx.flaggedReasons),
    JSON.stringify(tx.featureContributions),
    tx.mlModelVersion,
    tx.aiAnalysis ? JSON.stringify(tx.aiAnalysis) : null,
    tx.reviewedBy,
    tx.reviewedAt
  );
}

export function createAlertForTransaction(tx: TransactionRecord): AlertItem | null {
  if (tx.riskLevel === 'Low Risk') return null;
  const severity: 'warning' | 'critical' = tx.riskLevel === 'High Risk' ? 'critical' : 'warning';
  const title =
    severity === 'critical'
      ? `High-Risk Transaction Flagged (${tx.riskScore}/100)`
      : `Unusual Activity Detected (${tx.riskScore}/100)`;
  const message =
    tx.flaggedReasons[0] || `Manual review recommended for $${tx.amount.toFixed(2)} in ${tx.location}.`;

  const res = db
    .prepare(`
      INSERT INTO alerts (transaction_id, severity, title, message, risk_score, amount, location, acknowledged, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
    `)
    .run(tx.id, severity, title, message, tx.riskScore, tx.amount, tx.location, tx.timestamp);

  return {
    id: Number(res.lastInsertRowid),
    transactionId: tx.id,
    severity,
    title,
    message,
    riskScore: tx.riskScore,
    amount: tx.amount,
    location: tx.location,
    acknowledged: false,
    createdAt: tx.timestamp,
  };
}

export function getCustomers(): CustomerProfile[] {
  const rows = db.prepare('SELECT * FROM customers ORDER BY customer_id ASC').all() as Array<
    Record<string, unknown>
  >;
  return rows.map((r) => ({
    customerId: String(r.customer_id),
    segment: String(r.segment),
    accountAgeDays: Number(r.account_age_days),
    homeLocation: String(r.home_location),
    homeCountry: String(r.home_country),
    latitude: Number(r.latitude),
    longitude: Number(r.longitude),
    avgAmount: Number(r.avg_amount),
    stdAmount: Number(r.std_amount),
    preferredCategories: safeJsonParse<string[]>(r.preferred_categories_json as string, []),
    trustedDeviceId: String(r.trusted_device_id),
  }));
}

export function getCustomerById(customerId: string): CustomerProfile | null {
  const r = db
    .prepare('SELECT * FROM customers WHERE customer_id = ?')
    .get(customerId) as Record<string, unknown> | undefined;
  if (!r) return null;
  return {
    customerId: String(r.customer_id),
    segment: String(r.segment),
    accountAgeDays: Number(r.account_age_days),
    homeLocation: String(r.home_location),
    homeCountry: String(r.home_country),
    latitude: Number(r.latitude),
    longitude: Number(r.longitude),
    avgAmount: Number(r.avg_amount),
    stdAmount: Number(r.std_amount),
    preferredCategories: safeJsonParse<string[]>(r.preferred_categories_json as string, []),
    trustedDeviceId: String(r.trusted_device_id),
  };
}

export function getTransactionById(id: string): TransactionRecord | null {
  const row = db
    .prepare('SELECT * FROM transactions WHERE id = ?')
    .get(id) as Record<string, unknown> | undefined;
  return row ? mapTransactionRow(row) : null;
}

const SORT_COLUMN_MAP: Record<string, string> = {
  timestamp: 'timestamp',
  amount: 'amount',
  riskScore: 'risk_score',
  id: 'id',
  customerId: 'customer_id',
  location: 'location',
  status: 'status',
};

export interface TransactionQuery {
  search?: string;
  riskLevel?: string;
  status?: string;
  category?: string;
  sortBy?: string;
  sortDir?: string;
  limit?: number;
  offset?: number;
}

export function queryTransactions(q: TransactionQuery): {
  items: TransactionRecord[];
  total: number;
} {
  const where: string[] = [];
  const params: Array<string | number> = [];

  if (q.search && q.search.trim()) {
    const pattern = `%${q.search.trim()}%`;
    where.push(
      '(id LIKE ? OR customer_id LIKE ? OR merchant LIKE ? OR location LIKE ? OR country LIKE ? OR category LIKE ?)'
    );
    params.push(pattern, pattern, pattern, pattern, pattern, pattern);
  }

  if (q.riskLevel && ['Low Risk', 'Medium Risk', 'High Risk'].includes(q.riskLevel)) {
    where.push('risk_level = ?');
    params.push(q.riskLevel);
  }

  if (
    q.status &&
    ['Legitimate', 'Suspicious', 'Blocked', 'Approved', 'Rejected'].includes(q.status)
  ) {
    where.push('status = ?');
    params.push(q.status);
  }

  if (q.category && q.category !== 'All') {
    where.push('category = ?');
    params.push(q.category);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const sortCol = SORT_COLUMN_MAP[q.sortBy || 'timestamp'] || 'timestamp';
  const sortDir = q.sortDir === 'asc' ? 'ASC' : 'DESC';
  const limit = Math.max(1, Math.min(200, Number(q.limit || 50)));
  const offset = Math.max(0, Number(q.offset || 0));

  const totalRow = db
    .prepare(`SELECT COUNT(*) as cnt FROM transactions ${whereSql}`)
    .get(...params) as { cnt: number };

  const rows = db
    .prepare(
      `SELECT * FROM transactions ${whereSql} ORDER BY ${sortCol} ${sortDir} LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset) as Array<Record<string, unknown>>;

  return {
    items: rows.map(mapTransactionRow),
    total: Number(totalRow.cnt),
  };
}

export function saveAiAnalysis(id: string, analysis: AiAnalysis): TransactionRecord | null {
  db.prepare('UPDATE transactions SET ai_analysis_json = ? WHERE id = ?').run(
    JSON.stringify(analysis),
    id
  );
  return getTransactionById(id);
}

export function recordAdminDecision(params: {
  transactionId: string;
  action: 'Approve' | 'Reject' | 'Mark Legitimate' | 'Mark Fraudulent';
  adminName: string;
  notes: string;
}): { transaction: TransactionRecord; auditLog: AuditLogEntry } | null {
  const tx = getTransactionById(params.transactionId);
  if (!tx) return null;

  const newStatusMap: Record<typeof params.action, TransactionStatus> = {
    Approve: 'Approved',
    Reject: 'Rejected',
    'Mark Legitimate': 'Legitimate',
    'Mark Fraudulent': 'Blocked',
  };
  const newStatus = newStatusMap[params.action];
  const nowIso = new Date().toISOString();

  db.prepare(`
    UPDATE transactions
    SET status = ?, reviewed_by = ?, reviewed_at = ?
    WHERE id = ?
  `).run(newStatus, params.adminName, nowIso, tx.id);

  // Mark matching alerts as acknowledged upon human decision
  db.prepare('UPDATE alerts SET acknowledged = 1 WHERE transaction_id = ?').run(tx.id);

  const res = db
    .prepare(`
      INSERT INTO audit_logs (transaction_id, admin_name, action, previous_status, new_status, notes, risk_score, amount, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      tx.id,
      params.adminName,
      params.action,
      tx.status,
      newStatus,
      params.notes,
      tx.riskScore,
      tx.amount,
      nowIso
    );

  const updated = getTransactionById(tx.id)!;
  return {
    transaction: updated,
    auditLog: {
      id: Number(res.lastInsertRowid),
      transactionId: tx.id,
      adminName: params.adminName,
      action: params.action,
      previousStatus: tx.status,
      newStatus,
      notes: params.notes,
      riskScore: tx.riskScore,
      amount: tx.amount,
      createdAt: nowIso,
    },
  };
}

export function getAuditLogs(limit = 100): AuditLogEntry[] {
  const rows = db
    .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT ?')
    .all(Math.max(1, Math.min(500, limit))) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: Number(r.id),
    transactionId: String(r.transaction_id),
    adminName: String(r.admin_name),
    action: String(r.action) as AuditLogEntry['action'],
    previousStatus: String(r.previous_status) as TransactionStatus,
    newStatus: String(r.new_status) as TransactionStatus,
    notes: String(r.notes),
    riskScore: Number(r.risk_score),
    amount: Number(r.amount),
    createdAt: String(r.created_at),
  }));
}

export function getAlerts(limit = 40): AlertItem[] {
  const rows = db
    .prepare('SELECT * FROM alerts ORDER BY acknowledged ASC, created_at DESC, id DESC LIMIT ?')
    .all(Math.max(1, Math.min(100, limit))) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: Number(r.id),
    transactionId: String(r.transaction_id),
    severity: String(r.severity) as 'warning' | 'critical',
    title: String(r.title),
    message: String(r.message),
    riskScore: Number(r.risk_score),
    amount: Number(r.amount),
    location: String(r.location),
    acknowledged: Boolean(r.acknowledged),
    createdAt: String(r.created_at),
  }));
}

export function acknowledgeAlert(alertId: number): boolean {
  const res = db.prepare('UPDATE alerts SET acknowledged = 1 WHERE id = ?').run(alertId);
  return res.changes > 0;
}

export function acknowledgeAllAlerts(): number {
  const res = db.prepare('UPDATE alerts SET acknowledged = 1 WHERE acknowledged = 0').run();
  return Number(res.changes);
}

export function getDashboardMetrics(): DashboardMetrics {
  const allRows = db
    .prepare(
      'SELECT amount, location, country, category, timestamp, risk_score, risk_level, status FROM transactions ORDER BY timestamp ASC'
    )
    .all() as Array<{
    amount: number;
    location: string;
    country: string;
    category: string;
    timestamp: string;
    risk_score: number;
    risk_level: RiskLevel;
    status: TransactionStatus;
  }>;

  const totalTransactions = allRows.length;
  let legitimateCount = 0;
  let suspiciousCount = 0;
  let blockedCount = 0;
  let approvedCount = 0;
  let rejectedCount = 0;
  let totalVolume = 0;
  let atRiskVolume = 0;
  let riskSum = 0;

  const riskCounts: Record<RiskLevel, number> = {
    'Low Risk': 0,
    'Medium Risk': 0,
    'High Risk': 0,
  };

  const buckets = Array.from({ length: 10 }, (_, idx) => ({
    bucket: `${idx * 10}–${idx === 9 ? 100 : idx * 10 + 9}`,
    rangeStart: idx * 10,
    rangeEnd: idx === 9 ? 100 : idx * 10 + 9,
    count: 0,
  }));

  const dailyMap = new Map<
    string,
    {
      date: string;
      total: number;
      legitimate: number;
      suspicious: number;
      blocked: number;
      riskSum: number;
      volume: number;
    }
  >();

  const locMap = new Map<
    string,
    {
      location: string;
      country: string;
      total: number;
      flagged: number;
      riskSum: number;
      amount: number;
    }
  >();

  const catMap = new Map<
    string,
    { category: string; total: number; flagged: number; riskSum: number }
  >();

  for (const r of allRows) {
    totalVolume += r.amount;
    riskSum += r.risk_score;
    riskCounts[r.risk_level] = (riskCounts[r.risk_level] || 0) + 1;

    if (r.status === 'Legitimate') legitimateCount++;
    else if (r.status === 'Suspicious') {
      suspiciousCount++;
      atRiskVolume += r.amount;
    } else if (r.status === 'Blocked') {
      blockedCount++;
      atRiskVolume += r.amount;
    } else if (r.status === 'Approved') {
      approvedCount++;
      legitimateCount++;
    } else if (r.status === 'Rejected') {
      rejectedCount++;
      atRiskVolume += r.amount;
    }

    const bIdx = Math.min(9, Math.floor(r.risk_score / 10));
    buckets[bIdx].count++;

    const dateKey = r.timestamp.slice(0, 10);
    const dEntry = dailyMap.get(dateKey) || {
      date: dateKey,
      total: 0,
      legitimate: 0,
      suspicious: 0,
      blocked: 0,
      riskSum: 0,
      volume: 0,
    };
    dEntry.total++;
    dEntry.riskSum += r.risk_score;
    dEntry.volume += r.amount;
    if (r.status === 'Legitimate' || r.status === 'Approved') dEntry.legitimate++;
    else if (r.status === 'Suspicious') dEntry.suspicious++;
    else dEntry.blocked++;
    dailyMap.set(dateKey, dEntry);

    const locKey = r.location;
    const lEntry = locMap.get(locKey) || {
      location: r.location,
      country: r.country,
      total: 0,
      flagged: 0,
      riskSum: 0,
      amount: 0,
    };
    lEntry.total++;
    lEntry.riskSum += r.risk_score;
    lEntry.amount += r.amount;
    if (r.risk_level !== 'Low Risk') lEntry.flagged++;
    locMap.set(locKey, lEntry);

    const cEntry = catMap.get(r.category) || {
      category: r.category,
      total: 0,
      flagged: 0,
      riskSum: 0,
    };
    cEntry.total++;
    cEntry.riskSum += r.risk_score;
    if (r.risk_level !== 'Low Risk') cEntry.flagged++;
    catMap.set(r.category, cEntry);
  }

  const flaggedTotal = suspiciousCount + blockedCount + rejectedCount;
  const fraudDetectionRate =
    totalTransactions > 0 ? Number(((flaggedTotal / totalTransactions) * 100).toFixed(1)) : 0;

  const volumeTrend = Array.from(dailyMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-14)
    .map((d) => {
      const dt = new Date(`${d.date}T00:00:00Z`);
      const label = dt.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      });
      return {
        date: d.date,
        label,
        total: d.total,
        legitimate: d.legitimate,
        suspicious: d.suspicious,
        blocked: d.blocked,
        avgRisk: Math.round(d.riskSum / Math.max(1, d.total)),
        volume: Math.round(d.volume),
      };
    });

  const riskDistribution = (['Low Risk', 'Medium Risk', 'High Risk'] as RiskLevel[]).map(
    (level) => ({
      level,
      count: riskCounts[level],
      percentage:
        totalTransactions > 0
          ? Number(((riskCounts[level] / totalTransactions) * 100).toFixed(1))
          : 0,
    })
  );

  const topLocations = Array.from(locMap.values())
    .sort((a, b) => b.flagged - a.flagged || b.riskSum / b.total - a.riskSum / a.total)
    .slice(0, 7)
    .map((l) => ({
      location: l.location,
      country: l.country,
      total: l.total,
      flagged: l.flagged,
      avgRisk: Math.round(l.riskSum / Math.max(1, l.total)),
      amount: Math.round(l.amount),
    }));

  const categoryBreakdown = Array.from(catMap.values())
    .sort((a, b) => b.flagged - a.flagged || b.total - a.total)
    .slice(0, 7)
    .map((c) => ({
      category: c.category,
      total: c.total,
      flagged: c.flagged,
      avgRisk: Math.round(c.riskSum / Math.max(1, c.total)),
    }));

  const alertRow = db
    .prepare('SELECT COUNT(*) as cnt FROM alerts WHERE acknowledged = 0')
    .get() as { cnt: number };

  return {
    totalTransactions,
    legitimateCount,
    suspiciousCount,
    blockedCount,
    approvedCount,
    rejectedCount,
    fraudDetectionRate,
    pendingReviewCount: suspiciousCount,
    totalVolume: Math.round(totalVolume * 100) / 100,
    atRiskVolume: Math.round(atRiskVolume * 100) / 100,
    avgRiskScore: totalTransactions > 0 ? Math.round(riskSum / totalTransactions) : 0,
    unacknowledgedAlerts: Number(alertRow.cnt),
    volumeTrend,
    riskDistribution,
    scoreHistogram: buckets,
    topLocations,
    categoryBreakdown,
  };
}

export function insertEmailAlertLog(entry: {
  transactionId: string;
  recipientEmail: string;
  riskScore: number;
  riskLevel: RiskLevel;
  reasons: string[];
  status: 'sent' | 'failed';
  errorMessage?: string | null;
}): EmailAlertLogEntry {
  const sentAt = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO email_alert_logs (
      transaction_id, recipient_email, risk_score, risk_level, reasons_json, status, error_message, sent_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const info = stmt.run(
    entry.transactionId.slice(0, 64),
    entry.recipientEmail.slice(0, 180),
    Math.max(0, Math.min(100, Math.round(entry.riskScore))),
    entry.riskLevel,
    JSON.stringify(entry.reasons.slice(0, 10)),
    entry.status,
    entry.errorMessage ? entry.errorMessage.slice(0, 400) : null,
    sentAt
  );
  return {
    id: Number(info.lastInsertRowid),
    transactionId: entry.transactionId,
    recipientEmail: entry.recipientEmail,
    riskScore: Math.max(0, Math.min(100, Math.round(entry.riskScore))),
    riskLevel: entry.riskLevel,
    reasons: entry.reasons.slice(0, 10),
    status: entry.status,
    errorMessage: entry.errorMessage || null,
    sentAt,
  };
}

export function getEmailAlertLogs(limitCount = 60): EmailAlertLogEntry[] {
  const safeLimit = Math.max(1, Math.min(200, Math.round(limitCount)));
  const rows = db
    .prepare('SELECT * FROM email_alert_logs ORDER BY id DESC LIMIT ?')
    .all(safeLimit) as Array<{
    id: number;
    transaction_id: string;
    recipient_email: string;
    risk_score: number;
    risk_level: string;
    reasons_json: string;
    status: string;
    error_message: string | null;
    sent_at: string;
  }>;

  return rows.map((r) => ({
    id: Number(r.id),
    transactionId: String(r.transaction_id),
    recipientEmail: String(r.recipient_email),
    riskScore: Number(r.risk_score),
    riskLevel: r.risk_level as RiskLevel,
    reasons: safeJsonParse<string[]>(r.reasons_json, []),
    status: r.status === 'sent' ? 'sent' : 'failed',
    errorMessage: r.error_message || null,
    sentAt: String(r.sent_at),
  }));
}
