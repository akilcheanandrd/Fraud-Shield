import type { TransactionRecord } from '../types.ts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmailAddress(email: string): boolean {
  return EMAIL_RE.test(email.trim());
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toBase64UrlUtf8(str: string): string {
  const utf8Bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < utf8Bytes.length; i++) {
    binary += String.fromCharCode(utf8Bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeMimeHeader(value: string): string {
  // Strip CR/LF to prevent email header injection
  const clean = value.replace(/[\r\n]+/g, ' ').trim();
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  const utf8 = new TextEncoder().encode(clean);
  let binary = '';
  for (let i = 0; i < utf8.length; i++) {
    binary += String.fromCharCode(utf8[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

export interface SendAlertResult {
  ok: boolean;
  isAuthExpired?: boolean;
  messageId?: string;
  error?: string;
}

/**
 * Sends a formatted fraud alert email directly via Gmail REST API using the
 * user's in-memory OAuth Bearer token, clearly detailing why the transaction
 * was flagged as suspicious.
 */
export async function sendSuspiciousAlertEmail(params: {
  accessToken: string;
  recipientEmail: string;
  transaction: TransactionRecord;
  formattedAmount: string;
  formattedAvgSpend: string;
}): Promise<SendAlertResult> {
  const { accessToken, recipientEmail, transaction: tx, formattedAmount, formattedAvgSpend } = params;
  const to = recipientEmail.trim().replace(/[\r\n]+/g, '');

  if (!isValidEmailAddress(to)) {
    return { ok: false, error: 'Please provide a valid recipient email address.' };
  }

  const reasons =
    tx.flaggedReasons.length > 0
      ? tx.flaggedReasons
      : [`Risk score (${tx.riskScore}/100) exceeded configured alert threshold.`];

  const subject = `[FraudShield Alert] ${tx.riskLevel}: ${tx.id} (${formattedAmount}) — Score ${tx.riskScore}/100`;

  const topSignals = tx.featureContributions
    .slice()
    .sort((a, b) => b.contribution - a.contribution)
    .slice(0, 4);

  const htmlReasons = reasons
    .map(
      (r) =>
        `<li style="margin:6px 0;color:#7f1d1d;font-size:13px;line-height:1.45;">${escapeHtml(r)}</li>`
    )
    .join('');

  const htmlSignals = topSignals
    .map(
      (s) =>
        `<tr>
          <td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#334155;">${escapeHtml(s.label)}</td>
          <td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#0f172a;font-family:monospace;">${escapeHtml(s.signalValue)}</td>
          <td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#be123c;font-weight:700;text-align:right;font-family:monospace;">+${s.contribution.toFixed(1)} pts</td>
        </tr>`
    )
    .join('');

  const badgeBg = tx.riskLevel === 'High Risk' ? '#e11d48' : '#d97706';

  const htmlBody = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
      <div style="background:linear-gradient(125deg,#1e1b4b,#4f46e5,#0891b2);padding:20px 24px;color:#ffffff;">
        <div style="font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#a5f3fc;">FraudShield Real-Time Alert</div>
        <h1 style="margin:6px 0 0;font-size:20px;font-weight:800;">Suspicious Transaction Detected</h1>
      </div>
      <div style="padding:24px;">
        <div style="display:inline-block;padding:5px 12px;border-radius:999px;background:${badgeBg};color:#ffffff;font-size:12px;font-weight:700;">
          ${escapeHtml(tx.riskLevel)} · Score ${tx.riskScore}/100
        </div>

        <table style="width:100%;border-collapse:collapse;margin-top:16px;background:#f8fafc;border-radius:10px;overflow:hidden;">
          <tr>
            <td style="padding:8px 12px;font-size:12px;color:#64748b;">Transaction ID</td>
            <td style="padding:8px 12px;font-size:13px;font-weight:700;font-family:monospace;text-align:right;">${escapeHtml(tx.id)}</td>
          </tr>
          <tr>
            <td style="padding:8px 12px;font-size:12px;color:#64748b;">Customer ID</td>
            <td style="padding:8px 12px;font-size:13px;font-weight:600;font-family:monospace;text-align:right;">${escapeHtml(tx.customerId)}</td>
          </tr>
          <tr>
            <td style="padding:8px 12px;font-size:12px;color:#64748b;">Amount (Customer Avg)</td>
            <td style="padding:8px 12px;font-size:13px;font-weight:700;font-family:monospace;text-align:right;">${escapeHtml(formattedAmount)} (${escapeHtml(formattedAvgSpend)})</td>
          </tr>
          <tr>
            <td style="padding:8px 12px;font-size:12px;color:#64748b;">Merchant &amp; Category</td>
            <td style="padding:8px 12px;font-size:13px;text-align:right;">${escapeHtml(tx.merchant)} · ${escapeHtml(tx.category)}</td>
          </tr>
          <tr>
            <td style="padding:8px 12px;font-size:12px;color:#64748b;">Location</td>
            <td style="padding:8px 12px;font-size:13px;text-align:right;">${escapeHtml(tx.location)}, ${escapeHtml(tx.country)} (${Math.round(tx.distanceFromHomeKm)} km)</td>
          </tr>
          <tr>
            <td style="padding:8px 12px;font-size:12px;color:#64748b;">Velocity (1h / 5m Burst)</td>
            <td style="padding:8px 12px;font-size:13px;font-family:monospace;text-align:right;">${tx.txFrequency1h} tx / ${tx.rapidBurst5m} burst</td>
          </tr>
          <tr>
            <td style="padding:8px 12px;font-size:12px;color:#64748b;">Device &amp; IP Risk</td>
            <td style="padding:8px 12px;font-size:13px;text-align:right;">${tx.isNewDevice ? 'New Unrecognized Device' : 'Trusted Device'} · IP ${tx.ipRisk}/100</td>
          </tr>
        </table>

        <div style="margin-top:20px;padding:16px;background:#fef2f2;border:1px solid #fecaca;border-radius:12px;">
          <div style="font-size:13px;font-weight:700;color:#991b1b;margin-bottom:6px;">
            Why this transaction is suspicious:
          </div>
          <ul style="margin:0;padding-left:18px;">
            ${htmlReasons}
          </ul>
        </div>

        <div style="margin-top:18px;">
          <div style="font-size:12px;font-weight:700;color:#334155;margin-bottom:6px;">Top Risk Signal Contributions</div>
          <table style="width:100%;border-collapse:collapse;">
            ${htmlSignals}
          </table>
        </div>

        <p style="margin:20px 0 0;font-size:12px;color:#475569;line-height:1.5;">
          <strong>Human approval required:</strong> This transaction is held for administrator review. No real financial transaction is automatically blocked. Please inspect <strong>${escapeHtml(tx.id)}</strong> inside FraudShield's Review Queue to approve, mark legitimate, reject, or block.
        </p>
      </div>
      <div style="background:#f8fafc;padding:12px 24px;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
        Sent automatically by FraudShield · Synthetic Banking &amp; FinTech Demonstration Platform
      </div>
    </div>
  </body>
</html>`;

  const rawMime = [
    `To: ${to}`,
    `Subject: ${encodeMimeHeader(subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    htmlBody,
  ].join('\r\n');

  try {
    const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw: toBase64UrlUtf8(rawMime) }),
    });

    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        isAuthExpired: true,
        error: 'Gmail permission expired or missing. Please reconnect Google to send alert emails.',
      };
    }

    const data = (await res.json()) as { id?: string; error?: { message?: string } };
    if (!res.ok) {
      return {
        ok: false,
        error: data.error?.message || `Gmail API error (${res.status}).`,
      };
    }

    return { ok: true, messageId: data.id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error sending email via Gmail.',
    };
  }
}

export async function logEmailAlertDelivery(payload: {
  transactionId: string;
  recipientEmail: string;
  riskScore: number;
  riskLevel: TransactionRecord['riskLevel'];
  reasons: string[];
  status: 'sent' | 'failed';
  errorMessage?: string | null;
}): Promise<void> {
  try {
    await fetch('/api/email-alerts/log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    // non-fatal logging failure
  }
}
