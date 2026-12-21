import type { RiskLevel, TransactionStatus } from '../types.ts';

export function formatCurrency(amount: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatCompactCurrency(amount: number): string {
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(2)}M`;
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(1)}K`;
  return formatCurrency(amount);
}

export function formatDateTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatRelativeTime(iso: string): string {
  const dt = new Date(iso).getTime();
  if (Number.isNaN(dt)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - dt) / 1000));
  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export function getRiskTextColor(level: RiskLevel): string {
  switch (level) {
    case 'High Risk':
      return 'text-[#B91C1C]';
    case 'Medium Risk':
      return 'text-[#B45309]';
    default:
      return 'text-[#15803D]';
  }
}

export function getRiskBarColor(score: number): string {
  if (score >= 70) return '#DC2626';
  if (score >= 38) return '#D97706';
  return '#16A34A';
}

export function getStatusStyle(status: TransactionStatus): {
  text: string;
  dot: string;
  label: string;
} {
  switch (status) {
    case 'Blocked':
      return { text: 'text-[#991B1B] font-semibold', dot: 'bg-[#DC2626]', label: 'Blocked' };
    case 'Rejected':
      return { text: 'text-[#B91C1C] font-medium', dot: 'bg-[#EF4444]', label: 'Rejected' };
    case 'Suspicious':
      return { text: 'text-[#92400E] font-semibold', dot: 'bg-[#D97706]', label: 'Suspicious' };
    case 'Approved':
      return { text: 'text-[#1E40AF] font-medium', dot: 'bg-[#2563EB]', label: 'Approved' };
    default:
      return { text: 'text-[#166534] font-medium', dot: 'bg-[#16A34A]', label: 'Legitimate' };
  }
}

export function triggerCsvDownload(url: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
