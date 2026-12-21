import dotenv from 'dotenv';
dotenv.config();

import express, { type Request, type Response } from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import {
  acknowledgeAlert,
  acknowledgeAllAlerts,
  allocateNextTransactionId,
  createAlertForTransaction,
  getAlerts,
  getAuditLogs,
  getCustomerById,
  getCustomers,
  getDashboardMetrics,
  getEmailAlertLogs,
  getTransactionById,
  initDatabase,
  insertEmailAlertLog,
  insertTransactionRecord,
  queryTransactions,
  recordAdminDecision,
  saveAiAnalysis,
} from './server/db.ts';
import { getModelMetadata, haversineKm, scoreTransaction } from './server/mlEngine.ts';
import {
  buildSyntheticTransaction,
  CATEGORIES,
  createRng,
  findCity,
  MERCHANTS_BY_CATEGORY,
  PAYMENT_METHODS,
} from './server/syntheticData.ts';
import { analyzeTransactionWithGemini } from './server/gemini.ts';
import { decideTransactionRisk } from './server/decisions.ts';
import { attachLiveWebSockets } from './server/liveBridge.ts';
import type { PaymentMethod, SimulateInput, TransactionRecord } from './src/types.ts';

const PORT = Number(process.env.PORT || 3000);
const HIGH_RISK_CATEGORIES = new Set(['Crypto', 'Wire Transfer', 'Luxury', 'Electronics']);

initDatabase();

const app = express();
app.use(express.json({ limit: '1mb' }));

// Track connected SSE clients for live transaction stream updates
const sseClients = new Set<Response>();
function broadcastEvent(event: string, payload: unknown): void {
  const data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(data);
    } catch {
      sseClients.delete(res);
    }
  }
}

function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    str = `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function parseExportCurrency(req: Request): { code: string; rate: number } {
  const rawCode = typeof req.query.currency === 'string' ? req.query.currency.toUpperCase() : 'USD';
  const code = /^[A-Z]{3}$/.test(rawCode) ? rawCode : 'USD';
  const rawRate = typeof req.query.rate === 'string' ? Number(req.query.rate) : 1;
  const rate =
    code !== 'USD' && Number.isFinite(rawRate) && rawRate > 0 && rawRate < 1_000_000
      ? rawRate
      : 1;
  return { code, rate };
}

// Runtime RNG for live simulated transactions
let liveSeq = Date.now() & 0xfffffff;
function nextLiveRand() {
  liveSeq = (liveSeq * 1664525 + 1013904223) >>> 0;
  return liveSeq / 0xffffffff;
}

// ---- API Routes ----

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', database: 'sqlite', syntheticDataOnly: true });
});

app.get('/api/metrics', (_req: Request, res: Response) => {
  res.json(getDashboardMetrics());
});

app.get('/api/model', (_req: Request, res: Response) => {
  res.json(getModelMetadata());
});

app.get('/api/customers', (_req: Request, res: Response) => {
  res.json({ customers: getCustomers() });
});

app.get('/api/transactions', (req: Request, res: Response) => {
  const result = queryTransactions({
    search: typeof req.query.search === 'string' ? req.query.search : undefined,
    riskLevel: typeof req.query.riskLevel === 'string' ? req.query.riskLevel : undefined,
    status: typeof req.query.status === 'string' ? req.query.status : undefined,
    category: typeof req.query.category === 'string' ? req.query.category : undefined,
    sortBy: typeof req.query.sortBy === 'string' ? req.query.sortBy : 'timestamp',
    sortDir: typeof req.query.sortDir === 'string' ? req.query.sortDir : 'desc',
    limit: typeof req.query.limit === 'string' ? Number(req.query.limit) : 50,
    offset: typeof req.query.offset === 'string' ? Number(req.query.offset) : 0,
  });
  res.json(result);
});

app.get('/api/transactions/export', (req: Request, res: Response) => {
  const result = queryTransactions({
    search: typeof req.query.search === 'string' ? req.query.search : undefined,
    riskLevel: typeof req.query.riskLevel === 'string' ? req.query.riskLevel : undefined,
    status: typeof req.query.status === 'string' ? req.query.status : undefined,
    category: typeof req.query.category === 'string' ? req.query.category : undefined,
    sortBy: typeof req.query.sortBy === 'string' ? req.query.sortBy : 'timestamp',
    sortDir: typeof req.query.sortDir === 'string' ? req.query.sortDir : 'desc',
    limit: 500,
    offset: 0,
  });

  const exportCur = parseExportCurrency(req);

  const headers = [
    'Transaction ID',
    'Customer ID',
    'Timestamp (UTC)',
    'Merchant',
    'Category',
    `Amount (${exportCur.code})`,
    'Location',
    'Country',
    'Payment Method',
    'Tx Freq (1h)',
    'Rapid Burst (5m)',
    'New Device',
    'IP Risk',
    'Risk Score',
    'Risk Level',
    'Status',
    'Reviewed By',
    'Flagged Reasons',
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const tx of result.items) {
    lines.push(
      [
        tx.id,
        tx.customerId,
        tx.timestamp,
        tx.merchant,
        tx.category,
        (tx.amount * exportCur.rate).toFixed(2),
        tx.location,
        tx.country,
        tx.paymentMethod,
        tx.txFrequency1h,
        tx.rapidBurst5m,
        tx.isNewDevice ? 'Yes' : 'No',
        tx.ipRisk,
        tx.riskScore,
        tx.riskLevel,
        tx.status,
        tx.reviewedBy || '',
        tx.flaggedReasons.join('; '),
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  const filename = `fraudshield-transactions-${exportCur.code.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(lines.join('\r\n'));
});

app.get('/api/transactions/:id', (req: Request, res: Response) => {
  const tx = getTransactionById(String(req.params.id));
  if (!tx) {
    res.status(404).json({ error: 'Transaction not found.' });
    return;
  }
  res.json(tx);
});

app.post('/api/transactions/simulate', (req: Request, res: Response) => {
  const scenarioInput = req.body?.scenario;
  const scenario =
    scenarioInput === 'normal' ||
    scenarioInput === 'medium_anomaly' ||
    scenarioInput === 'high_fraud'
      ? scenarioInput
      : 'auto';

  const customers = getCustomers();
  if (customers.length === 0) {
    res.status(500).json({ error: 'Synthetic customer baseline is unavailable.' });
    return;
  }

  const rand = createRng(Math.floor(nextLiveRand() * 0xffffffff));
  const customer = customers[Math.floor(rand() * customers.length)];
  const idStr = allocateNextTransactionId();
  const idNum = Number.parseInt(idStr.replace('TXN-', ''), 10);
  const nowIso = new Date().toISOString();

  const generated = buildSyntheticTransaction(customer, idNum, nowIso, rand, scenario);
  const record: TransactionRecord = {
    id: generated.id,
    customerId: generated.customerId,
    merchant: generated.merchant,
    category: generated.category,
    amount: generated.amount,
    currency: generated.currency,
    location: generated.location,
    country: generated.country,
    latitude: generated.latitude,
    longitude: generated.longitude,
    paymentMethod: generated.paymentMethod,
    deviceId: generated.deviceId,
    isNewDevice: generated.isNewDevice,
    ipRisk: generated.ipRisk,
    timestamp: generated.timestamp,
    txFrequency1h: generated.txFrequency1h,
    rapidBurst5m: generated.rapidBurst5m,
    avgCustomerSpend: generated.avgCustomerSpend,
    distanceFromHomeKm: generated.distanceFromHomeKm,
    riskScore: generated.scoring.riskScore,
    riskLevel: generated.scoring.riskLevel,
    status: generated.scoring.suggestedStatus,
    flaggedReasons: generated.scoring.flaggedReasons,
    featureContributions: generated.scoring.featureContributions,
    mlModelVersion: generated.scoring.mlModelVersion,
    aiAnalysis: null,
    reviewedBy: null,
    reviewedAt: null,
  };

  insertTransactionRecord(record);
  const alert = createAlertForTransaction(record);
  const metrics = getDashboardMetrics();

  broadcastEvent('transaction', { transaction: record, alert, metrics });
  res.status(201).json({ transaction: record, alert, metrics });
});

app.post('/api/transactions/score', (req: Request, res: Response) => {
  const input = (req.body || {}) as SimulateInput;
  const customers = getCustomers();
  const customer =
    (input.customerId ? getCustomerById(String(input.customerId)) : null) || customers[0];

  if (!customer) {
    res.status(400).json({ error: 'Customer profile not found.' });
    return;
  }

  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
    res.status(400).json({ error: 'Amount must be a valid positive number up to $10,000,000.' });
    return;
  }

  const category =
    typeof input.category === 'string' && CATEGORIES.includes(input.category)
      ? input.category
      : 'Electronics';
  const paymentMethod: PaymentMethod =
    typeof input.paymentMethod === 'string' &&
    PAYMENT_METHODS.includes(input.paymentMethod as PaymentMethod)
      ? (input.paymentMethod as PaymentMethod)
      : 'Credit Card';
  const cityInfo = findCity(
    typeof input.location === 'string' && input.location.trim()
      ? input.location.trim()
      : customer.homeLocation,
    typeof input.country === 'string' && input.country.trim() ? input.country.trim() : undefined
  );
  const merchant =
    typeof input.merchant === 'string' && input.merchant.trim()
      ? input.merchant.trim().slice(0, 80)
      : (MERCHANTS_BY_CATEGORY[category]?.[0] || 'Custom Merchant');

  const txFrequency1h = Math.max(1, Math.min(30, Math.round(Number(input.txFrequency1h || 1))));
  const rapidBurst5m = Math.max(1, Math.min(15, Math.round(Number(input.rapidBurst5m || 1))));
  const isNewDevice = Boolean(input.isNewDevice);
  const ipRisk = Math.max(0, Math.min(100, Math.round(Number(input.ipRisk ?? 15))));
  const hourOfDay =
    input.hourOfDay !== undefined
      ? Math.max(0, Math.min(23, Math.round(Number(input.hourOfDay))))
      : new Date().getUTCHours();

  const distanceFromHomeKm = Math.round(
    haversineKm(customer.latitude, customer.longitude, cityInfo.lat, cityInfo.lon)
  );
  const amountZScore = (amount - customer.avgAmount) / Math.max(15, customer.stdAmount);

  const scoring = scoreTransaction({
    amountZScore,
    amount,
    avgCustomerSpend: customer.avgAmount,
    txFrequency1h,
    rapidBurst5m,
    distanceFromHomeKm,
    isCrossBorder: cityInfo.country !== customer.homeCountry,
    isHighRiskCountry: Boolean(cityInfo.highRiskCorridor),
    isUnusualCategory:
      !customer.preferredCategories.includes(category) || HIGH_RISK_CATEGORIES.has(category),
    isOffHours: hourOfDay >= 0 && hourOfDay < 5,
    isNewDevice,
    ipRisk,
    accountAgeDays: customer.accountAgeDays,
  });

  let savedTransaction: TransactionRecord | undefined;
  if (input.saveToDb) {
    const id = allocateNextTransactionId();
    const now = new Date();
    now.setUTCHours(hourOfDay);
    const deviceId = isNewDevice
      ? `DEV-${Math.floor(0xa0000 + nextLiveRand() * 0x5ffff).toString(16).toUpperCase()}`
      : customer.trustedDeviceId;

    savedTransaction = {
      id,
      customerId: customer.customerId,
      merchant,
      category,
      amount: Math.round(amount * 100) / 100,
      currency: 'USD',
      location: cityInfo.city,
      country: cityInfo.country,
      latitude: cityInfo.lat,
      longitude: cityInfo.lon,
      paymentMethod,
      deviceId,
      isNewDevice,
      ipRisk,
      timestamp: now.toISOString(),
      txFrequency1h,
      rapidBurst5m,
      avgCustomerSpend: customer.avgAmount,
      distanceFromHomeKm,
      riskScore: scoring.riskScore,
      riskLevel: scoring.riskLevel,
      status: scoring.suggestedStatus,
      flaggedReasons: scoring.flaggedReasons,
      featureContributions: scoring.featureContributions,
      mlModelVersion: scoring.mlModelVersion,
      aiAnalysis: null,
      reviewedBy: null,
      reviewedAt: null,
    };

    insertTransactionRecord(savedTransaction);
    const alert = createAlertForTransaction(savedTransaction);
    const metrics = getDashboardMetrics();
    broadcastEvent('transaction', { transaction: savedTransaction, alert, metrics });
  }

  res.json({
    ...scoring,
    distanceFromHomeKm,
    avgCustomerSpend: customer.avgAmount,
    isSyntheticDemo: true,
    savedTransaction,
  });
});

app.post('/api/transactions/:id/review', (req: Request, res: Response) => {
  const id = String(req.params.id);
  const action = req.body?.action;
  const validActions = ['Approve', 'Reject', 'Mark Legitimate', 'Mark Fraudulent'];
  if (!validActions.includes(action)) {
    res.status(400).json({ error: 'Invalid administrator review action.' });
    return;
  }

  const adminName =
    typeof req.body?.adminName === 'string' && req.body.adminName.trim()
      ? req.body.adminName.trim().slice(0, 64)
      : 'Banking Admin';
  const notes =
    typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 500) : '';

  const updated = recordAdminDecision({
    transactionId: id,
    action,
    adminName,
    notes,
  });

  if (!updated) {
    res.status(404).json({ error: 'Transaction not found.' });
    return;
  }

  const metrics = getDashboardMetrics();
  broadcastEvent('review', {
    transaction: updated.transaction,
    auditLog: updated.auditLog,
    metrics,
  });

  res.json({ ...updated, metrics });
});

app.post('/api/transactions/:id/analyze', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const force = Boolean(req.body?.force);
  const tx = getTransactionById(id);

  if (!tx) {
    res.status(404).json({ error: 'Transaction not found.' });
    return;
  }

  if (tx.aiAnalysis && !force) {
    res.json({ analysis: tx.aiAnalysis, cached: true });
    return;
  }

  try {
    const analysis = await analyzeTransactionWithGemini(tx);
    saveAiAnalysis(tx.id, analysis);
    res.json({ analysis, cached: false });
  } catch (error) {
    const err = error as Error & { statusCode?: number; status?: number };
    const statusCode =
      err.statusCode || (typeof err.status === 'number' && err.status >= 400 ? err.status : 502);
    console.error('[FraudShield Gemini Error]', err.message);
    res.status(statusCode).json({
      error: err.message || 'Unable to generate AI fraud analysis right now.',
    });
  }
});

app.post('/api/transactions/:id/decide', async (req: Request, res: Response) => {
  const id = String(req.params.id);
  const tx = getTransactionById(id);
  if (!tx) {
    res.status(404).json({ error: 'Transaction not found.' });
    return;
  }
  try {
    const decision = await decideTransactionRisk(tx);
    res.json({ decision });
  } catch (error) {
    const err = error as Error & { statusCode?: number; status?: number };
    const statusCode =
      err.statusCode || (typeof err.status === 'number' && err.status >= 400 ? err.status : 502);
    console.error('[FraudShield Decisions API Error]', err.message);
    res.status(statusCode).json({
      error: err.message || 'Unable to score calibrated fraud decision right now.',
    });
  }
});

app.get('/api/alerts', (_req: Request, res: Response) => {
  res.json({ alerts: getAlerts(40) });
});

app.post('/api/alerts/:id/acknowledge', (req: Request, res: Response) => {
  const alertId = Number(req.params.id);
  if (!Number.isFinite(alertId)) {
    res.status(400).json({ error: 'Invalid alert ID.' });
    return;
  }
  const ok = acknowledgeAlert(alertId);
  if (!ok) {
    res.status(404).json({ error: 'Alert not found.' });
    return;
  }
  res.json({ ok: true, metrics: getDashboardMetrics() });
});

app.post('/api/alerts/acknowledge-all', (_req: Request, res: Response) => {
  const count = acknowledgeAllAlerts();
  res.json({ acknowledged: count, metrics: getDashboardMetrics() });
});

app.get('/api/audit-logs', (_req: Request, res: Response) => {
  res.json({ logs: getAuditLogs(200) });
});

app.get('/api/email-alerts', (_req: Request, res: Response) => {
  res.json({ logs: getEmailAlertLogs(80) });
});

app.post('/api/email-alerts/log', (req: Request, res: Response) => {
  const body = req.body || {};
  const transactionId = typeof body.transactionId === 'string' ? body.transactionId.trim() : '';
  const recipientEmail = typeof body.recipientEmail === 'string' ? body.recipientEmail.trim() : '';
  const status = body.status === 'sent' ? 'sent' : body.status === 'failed' ? 'failed' : null;
  if (!transactionId || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail) || !status) {
    res.status(400).json({ error: 'Invalid email alert log payload.' });
    return;
  }
  const riskLevel =
    body.riskLevel === 'High Risk' || body.riskLevel === 'Medium Risk' || body.riskLevel === 'Low Risk'
      ? body.riskLevel
      : 'Medium Risk';
  const saved = insertEmailAlertLog({
    transactionId,
    recipientEmail,
    riskScore: Number(body.riskScore || 0),
    riskLevel,
    reasons: Array.isArray(body.reasons) ? body.reasons.map(String) : [],
    status,
    errorMessage: typeof body.errorMessage === 'string' ? body.errorMessage : null,
  });
  res.status(201).json({ entry: saved });
});

app.get('/api/audit-logs/export', (req: Request, res: Response) => {
  const logs = getAuditLogs(500);
  const exportCur = parseExportCurrency(req);
  const headers = [
    'Log ID',
    'Timestamp (UTC)',
    'Transaction ID',
    'Administrator',
    'Action',
    'Previous Status',
    'New Status',
    'Risk Score',
    `Amount (${exportCur.code})`,
    'Notes',
  ];
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const log of logs) {
    lines.push(
      [
        log.id,
        log.createdAt,
        log.transactionId,
        log.adminName,
        log.action,
        log.previousStatus,
        log.newStatus,
        log.riskScore,
        (log.amount * exportCur.rate).toFixed(2),
        log.notes,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  const filename = `fraudshield-audit-log-${exportCur.code.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(lines.join('\r\n'));
});

app.get('/api/stream', (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
  sseClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(heartbeat);
      sseClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
});

// ---- Frontend Hosting (Vite dev middleware or static dist/) ----
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve('dist/index.html'));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  attachLiveWebSockets(httpServer);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`FraudShield server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start FraudShield server:', err);
  process.exit(1);
});
