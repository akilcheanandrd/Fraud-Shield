import type { AiAnalysis, TransactionRecord } from '../src/types.ts';
import { getDefaultAi } from './aiClients.ts';

function getGeminiClient() {
  return getDefaultAi();
}

const ANALYSIS_MODEL = 'gemini-helium';

const ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description: 'Concise 2-3 sentence executive fraud investigation summary.',
    },
    whyFlagged: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 4 concrete bullet points explaining why this transaction was scored as it was.',
    },
    unusualPatterns: {
      type: 'array',
      items: { type: 'string' },
      description: '2 to 4 unusual spending, frequency, velocity, location, or device patterns detected.',
    },
    recommendation: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['Approve', 'Hold for Verification', 'Reject & Block'],
          description: 'Recommended human administrator decision.',
        },
        rationale: {
          type: 'string',
          description: 'Clear rationale explaining the recommended next step for the analyst.',
        },
        confidence: {
          type: 'string',
          enum: ['Low', 'Medium', 'High'],
          description: 'Confidence level in this analytical assessment.',
        },
      },
      required: ['action', 'rationale', 'confidence'],
    },
    investigationSteps: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 4 practical human verification steps before finalizing a decision.',
    },
  },
  required: ['summary', 'whyFlagged', 'unusualPatterns', 'recommendation', 'investigationSteps'],
};

export async function analyzeTransactionWithGemini(
  tx: TransactionRecord
): Promise<AiAnalysis> {
  const ai = getGeminiClient();

  const prompt = [
    'Analyze the following synthetic banking transaction for fraud risk and produce a structured investigation briefing for a human banking administrator.',
    'Note: This is synthetic demonstration data. Human approval is mandatory before any financial block or rejection.',
    '',
    `Transaction ID: ${tx.id}`,
    `Customer ID: ${tx.customerId}`,
    `Amount: $${tx.amount.toFixed(2)} ${tx.currency} (Customer historical avg: $${tx.avgCustomerSpend.toFixed(2)})`,
    `Merchant: ${tx.merchant} (${tx.category})`,
    `Location: ${tx.location}, ${tx.country} (${Math.round(tx.distanceFromHomeKm)} km from home region)`,
    `Payment Method: ${tx.paymentMethod}`,
    `Timestamp (UTC): ${tx.timestamp}`,
    `Hourly Frequency (1h): ${tx.txFrequency1h} transactions`,
    `Rapid Burst Velocity (5m): ${tx.rapidBurst5m} transactions`,
    `Device: ${tx.deviceId} (${tx.isNewDevice ? 'UNRECOGNIZED NEW DEVICE' : 'Trusted known device'})`,
    `IP/Proxy Risk Score: ${tx.ipRisk}/100`,
    `ML Risk Score: ${tx.riskScore}/100 (${tx.riskLevel})`,
    `Current Status: ${tx.status}`,
    `Model Flagged Reasons: ${tx.flaggedReasons.join(' | ')}`,
    'Top ML Feature Contributions:',
    ...tx.featureContributions.map(
      (f) => `- ${f.label}: ${f.signalValue} (impact: ${f.contribution} pts, severity: ${f.severity})`
    ),
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: ANALYSIS_MODEL,
    system_instruction:
      'You are FraudShield AI, a senior banking fraud risk analyst. Provide objective, concise, evidence-based explanations grounded strictly in the provided transaction metrics. Always reinforce human-in-the-loop review and never claim to automatically block transactions.',
    input: prompt,
    store: false,
    generation_config: {
      thinking_level: 'low',
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: ANALYSIS_SCHEMA,
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty fraud analysis response.');
  }

  let parsed: Omit<AiAnalysis, 'analyzedAt' | 'model'>;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Gemini returned invalid JSON while generating the fraud investigation report.');
  }

  return {
    summary: String(parsed.summary || ''),
    whyFlagged: Array.isArray(parsed.whyFlagged) ? parsed.whyFlagged.map(String) : [],
    unusualPatterns: Array.isArray(parsed.unusualPatterns) ? parsed.unusualPatterns.map(String) : [],
    recommendation: {
      action:
        parsed.recommendation?.action === 'Approve' ||
        parsed.recommendation?.action === 'Reject & Block' ||
        parsed.recommendation?.action === 'Hold for Verification'
          ? parsed.recommendation.action
          : 'Hold for Verification',
      rationale: String(parsed.recommendation?.rationale || ''),
      confidence:
        parsed.recommendation?.confidence === 'Low' ||
        parsed.recommendation?.confidence === 'High' ||
        parsed.recommendation?.confidence === 'Medium'
          ? parsed.recommendation.confidence
          : 'Medium',
    },
    investigationSteps: Array.isArray(parsed.investigationSteps)
      ? parsed.investigationSteps.map(String)
      : [],
    analyzedAt: new Date().toISOString(),
    model: ANALYSIS_MODEL,
  };
}
