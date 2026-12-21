export type RiskLevel = 'Low Risk' | 'Medium Risk' | 'High Risk';

export type TransactionStatus =
  | 'Legitimate'
  | 'Suspicious'
  | 'Blocked'
  | 'Approved'
  | 'Rejected';

export type PaymentMethod =
  | 'Credit Card'
  | 'Debit Card'
  | 'Wire Transfer'
  | 'Digital Wallet'
  | 'ACH Transfer';

export interface FeatureContribution {
  feature: string;
  label: string;
  signalValue: string;
  normalizedValue: number; // 0..1
  weight: number;
  contribution: number; // points added to risk logit / score
  severity: 'normal' | 'elevated' | 'high';
}

export interface AiAnalysis {
  summary: string;
  whyFlagged: string[];
  unusualPatterns: string[];
  recommendation: {
    action: 'Approve' | 'Hold for Verification' | 'Reject & Block';
    rationale: string;
    confidence: 'Low' | 'Medium' | 'High';
  };
  investigationSteps: string[];
  analyzedAt: string;
  model: string;
}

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

export interface TransactionRecord {
  id: string;
  customerId: string;
  merchant: string;
  category: string;
  amount: number;
  currency: string;
  location: string;
  country: string;
  latitude: number;
  longitude: number;
  paymentMethod: PaymentMethod;
  deviceId: string;
  isNewDevice: boolean;
  ipRisk: number; // 0..100
  timestamp: string; // ISO string
  txFrequency1h: number;
  rapidBurst5m: number;
  avgCustomerSpend: number;
  distanceFromHomeKm: number;
  riskScore: number; // 0..100
  riskLevel: RiskLevel;
  status: TransactionStatus;
  flaggedReasons: string[];
  featureContributions: FeatureContribution[];
  mlModelVersion: string;
  aiAnalysis: AiAnalysis | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
}

export interface AuditLogEntry {
  id: number;
  transactionId: string;
  adminName: string;
  action: 'Approve' | 'Reject' | 'Mark Legitimate' | 'Mark Fraudulent';
  previousStatus: TransactionStatus;
  newStatus: TransactionStatus;
  notes: string;
  riskScore: number;
  amount: number;
  createdAt: string;
}

export interface AlertItem {
  id: number;
  transactionId: string;
  severity: 'warning' | 'critical';
  title: string;
  message: string;
  riskScore: number;
  amount: number;
  location: string;
  acknowledged: boolean;
  createdAt: string;
}

export interface EmailAlertSettings {
  enabled: boolean;
  recipientEmail: string;
  triggerMode: 'suspicious_and_high' | 'high_risk_only';
  minRiskScore: number;
}

export interface EmailAlertLogEntry {
  id: number;
  transactionId: string;
  recipientEmail: string;
  riskScore: number;
  riskLevel: RiskLevel;
  reasons: string[];
  status: 'sent' | 'failed';
  errorMessage: string | null;
  sentAt: string;
}

export interface CustomerProfile {
  customerId: string;
  segment: string;
  accountAgeDays: number;
  homeLocation: string;
  homeCountry: string;
  latitude: number;
  longitude: number;
  avgAmount: number;
  stdAmount: number;
  preferredCategories: string[];
  trustedDeviceId: string;
}

export interface DashboardMetrics {
  totalTransactions: number;
  legitimateCount: number;
  suspiciousCount: number;
  blockedCount: number;
  approvedCount: number;
  rejectedCount: number;
  fraudDetectionRate: number; // percentage
  pendingReviewCount: number;
  totalVolume: number;
  atRiskVolume: number;
  avgRiskScore: number;
  unacknowledgedAlerts: number;
  volumeTrend: Array<{
    date: string;
    label: string;
    total: number;
    legitimate: number;
    suspicious: number;
    blocked: number;
    avgRisk: number;
    volume: number;
  }>;
  riskDistribution: Array<{
    level: RiskLevel;
    count: number;
    percentage: number;
  }>;
  scoreHistogram: Array<{
    bucket: string;
    rangeStart: number;
    rangeEnd: number;
    count: number;
  }>;
  topLocations: Array<{
    location: string;
    country: string;
    total: number;
    flagged: number;
    avgRisk: number;
    amount: number;
  }>;
  categoryBreakdown: Array<{
    category: string;
    total: number;
    flagged: number;
    avgRisk: number;
  }>;
}

export interface SimulateInput {
  customerId?: string;
  merchant?: string;
  category?: string;
  amount?: number;
  location?: string;
  country?: string;
  paymentMethod?: PaymentMethod;
  txFrequency1h?: number;
  rapidBurst5m?: number;
  isNewDevice?: boolean;
  ipRisk?: number;
  hourOfDay?: number;
  forceFraudScenario?: boolean;
  saveToDb?: boolean;
}

export interface ScorePreviewResult {
  riskScore: number;
  riskLevel: RiskLevel;
  suggestedStatus: TransactionStatus;
  flaggedReasons: string[];
  featureContributions: FeatureContribution[];
  mlModelVersion: string;
  distanceFromHomeKm: number;
  avgCustomerSpend: number;
  isSyntheticDemo: true;
  savedTransaction?: TransactionRecord;
}

export interface ModelMetadata {
  name: string;
  version: string;
  algorithm: string;
  trainingSamples: number;
  accuracy: number;
  precision: number;
  recall: number;
  rocAuc: number;
  lastTrainedAt: string;
  features: Array<{
    name: string;
    weight: number;
    description: string;
  }>;
}
