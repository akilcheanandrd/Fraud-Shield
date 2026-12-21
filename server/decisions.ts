import type { TransactionRecord } from '../src/types.ts';
import { getDecisionsAi } from './aiClients.ts';

export interface DecisionTriageResult {
  transactionId: string;
  model: 'gemini-decision-2';
  evaluatedAt: string;
  isHighRiskFraud: {
    probability: number;
    confidence: number;
  };
  velocityAnomaly: {
    probability: number;
    confidence: number;
  };
  recommendedQueue: {
    choice: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
  urgencyRubric: {
    score: number;
    normalized: number;
    confidence: number;
    topLevelLabel: string;
    legend: Record<string, string>;
    probabilities: Record<string, number>;
  };
  policyVerdict: 'Clear' | 'Standard Review' | 'Urgent Hold Review';
}

const URGENCY_CRITERIA = [
  'Routine: normal customer profile, no escalation required.',
  'Low attention: minor anomaly worth passive logging.',
  'Moderate review: analyst check recommended within normal SLA.',
  'High urgency: multiple correlated fraud indicators requiring prompt human review.',
  'Critical hold: severe anomaly combination requiring immediate human sign-off before settlement.',
];

export async function decideTransactionRisk(
  tx: TransactionRecord
): Promise<DecisionTriageResult> {
  const decisionsAi = getDecisionsAi();

  const payload = {
    transaction_id: tx.id,
    customer_id: tx.customerId,
    amount_usd: tx.amount,
    historical_avg_usd: tx.avgCustomerSpend,
    merchant: tx.merchant,
    category: tx.category,
    location: `${tx.location}, ${tx.country}`,
    distance_from_home_km: Math.round(tx.distanceFromHomeKm),
    payment_method: tx.paymentMethod,
    tx_frequency_1h: tx.txFrequency1h,
    rapid_burst_5m: tx.rapidBurst5m,
    is_new_device: tx.isNewDevice,
    ip_risk_score: tx.ipRisk,
    ml_risk_score: tx.riskScore,
    ml_risk_level: tx.riskLevel,
    flagged_reasons: tx.flaggedReasons,
  };

  const result = await decisionsAi.decisions.create({
    model: 'gemini-decision-2',
    input: [
      {
        type: 'text',
        text: `Synthetic banking transaction record for fraud triage (human-in-the-loop required before blocking):\n${JSON.stringify(payload)}`,
      },
    ],
    questions: {
      is_high_risk_fraud: {
        type: 'noul',
        instructions:
          'Does this synthetic transaction exhibit strong fraud indicators warranting human fraud intervention?',
        criteria: {
          true_description:
            'High anomaly convergence across amount deviation, velocity, cross-border distance, new device, or IP risk.',
          false_description:
            'Consistent with normal customer spending patterns or only minor isolated variation.',
        },
      },
      velocity_anomaly: {
        type: 'noul',
        instructions:
          'Are the 1-hour frequency or 5-minute rapid burst counts abnormally elevated suggesting automated or card-testing behavior?',
        criteria: {
          true_description: 'Rapid bursts or elevated hourly frequency outside routine single-purchase behavior.',
          false_description: 'Routine low frequency purchase cadence.',
        },
      },
      recommended_queue: {
        type: 'choice',
        instructions: 'Which human banking operations queue should handle this transaction next?',
        criteria: {
          auto_clear: 'Low-risk legitimate purchase aligned with baseline history.',
          standard_review: 'Minor or single-signal anomaly suitable for routine analyst queue.',
          urgent_escalation: 'Strong multi-factor anomaly requiring immediate senior fraud analyst review.',
          compliance_hold: 'Extreme cross-border wire/crypto/high-value risk needing compliance verification.',
          other: 'Ambiguous pattern outside standard routing buckets.',
        },
      },
      urgency_rubric: {
        type: 'score',
        instructions: 'Rate the analyst review urgency for this transaction on the 5-level rubric.',
        criteria: URGENCY_CRITERIA,
      },
    },
  });

  if (!result.answers) {
    throw new Error('Gemini Decisions API did not return answers for this transaction.');
  }

  const fraudAns = result.answers.is_high_risk_fraud;
  const velAns = result.answers.velocity_anomaly;
  const queueAns = result.answers.recommended_queue;
  const urgAns = result.answers.urgency_rubric;

  if (
    fraudAns?.type !== 'noul' ||
    velAns?.type !== 'noul' ||
    queueAns?.type !== 'choice' ||
    urgAns?.type !== 'score'
  ) {
    throw new Error('Unexpected response shape from Gemini Decisions API.');
  }

  const topLevelEntry = Object.entries(urgAns.probabilities).sort(([, a], [, b]) => b - a)[0];
  const topLevelLabel = topLevelEntry ? urgAns.legend[topLevelEntry[0]] || '' : '';

  const policyVerdict: DecisionTriageResult['policyVerdict'] =
    fraudAns.noul >= 0.72 || queueAns.choice === 'urgent_escalation' || queueAns.choice === 'compliance_hold'
      ? 'Urgent Hold Review'
      : fraudAns.noul >= 0.35 || queueAns.choice === 'standard_review'
        ? 'Standard Review'
        : 'Clear';

  return {
    transactionId: tx.id,
    model: 'gemini-decision-2',
    evaluatedAt: new Date().toISOString(),
    isHighRiskFraud: {
      probability: fraudAns.noul,
      confidence: fraudAns.confidence,
    },
    velocityAnomaly: {
      probability: velAns.noul,
      confidence: velAns.confidence,
    },
    recommendedQueue: {
      choice: queueAns.choice,
      confidence: queueAns.confidence,
      probabilities: queueAns.probabilities,
    },
    urgencyRubric: {
      score: urgAns.score,
      normalized: urgAns.score / (URGENCY_CRITERIA.length - 1),
      confidence: urgAns.confidence,
      topLevelLabel,
      legend: urgAns.legend,
      probabilities: urgAns.probabilities,
    },
    policyVerdict,
  };
}
