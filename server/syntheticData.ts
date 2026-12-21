import type { CustomerProfile, PaymentMethod } from '../src/types.ts';
import { haversineKm, scoreTransaction, type ScoringResult } from './mlEngine.ts';

export interface CityInfo {
  city: string;
  country: string;
  lat: number;
  lon: number;
  highRiskCorridor?: boolean;
}

export const CITIES: CityInfo[] = [
  { city: 'New York, NY', country: 'USA', lat: 40.7128, lon: -74.006 },
  { city: 'Chicago, IL', country: 'USA', lat: 41.8781, lon: -87.6298 },
  { city: 'San Francisco, CA', country: 'USA', lat: 37.7749, lon: -122.4194 },
  { city: 'Austin, TX', country: 'USA', lat: 30.2672, lon: -97.7431 },
  { city: 'Boston, MA', country: 'USA', lat: 42.3601, lon: -71.0589 },
  { city: 'London', country: 'UK', lat: 51.5072, lon: -0.1276 },
  { city: 'Toronto', country: 'Canada', lat: 43.6532, lon: -79.3832 },
  { city: 'Singapore', country: 'Singapore', lat: 1.3521, lon: 103.8198 },
  { city: 'Frankfurt', country: 'Germany', lat: 50.1109, lon: 8.6821 },
  { city: 'Tokyo', country: 'Japan', lat: 35.6762, lon: 139.6503 },
  { city: 'Sydney', country: 'Australia', lat: -33.8688, lon: 151.2093 },
  { city: 'Lagos', country: 'Nigeria', lat: 6.5244, lon: 3.3792, highRiskCorridor: true },
  { city: 'Bucharest', country: 'Romania', lat: 44.4268, lon: 26.1025, highRiskCorridor: true },
  { city: 'Dubai', country: 'UAE', lat: 25.2048, lon: 55.2708, highRiskCorridor: true },
  { city: 'São Paulo', country: 'Brazil', lat: -23.5505, lon: -46.6333, highRiskCorridor: true },
];

export const MERCHANTS_BY_CATEGORY: Record<string, string[]> = {
  Groceries: ['Harbor Fresh Market', 'Metro Pantry Co.', 'Oakridge Grocers', 'Northside Foods'],
  Dining: ['Saffron Table', 'Cedar Bistro', 'Riverwalk Cafe', 'Union Roast House'],
  Retail: ['Evergreen Apparel', 'Beacon Home Goods', 'Summit Department', 'Alder & Co.'],
  Electronics: ['Apex Digital Hub', 'CircuitWorks Online', 'Nova Tech Direct', 'Vector Electronics'],
  Travel: ['Skyline Airways', 'Meridian Hotels', 'Continental Rail', 'Harborline Car Rental'],
  Crypto: ['BitVault Exchange', 'CoinBridge Global', 'NovaChain Markets', 'DeltaX Digital'],
  'Wire Transfer': ['GlobalPay Clearing', 'Meridian FX Remit', 'SwiftBridge Transfer', 'Atlas Wire Desk'],
  Luxury: ['Maison Laurent', 'Sterling Horology', 'Belvedere Jewelers', 'Verve Couture'],
  Utilities: ['Metro Power & Light', 'ClearNet Fiber', 'Civic Water Authority'],
  Subscriptions: ['StreamCore Media', 'CloudDesk Suite', 'Pulse Fitness Pass'],
};

export const CATEGORIES = Object.keys(MERCHANTS_BY_CATEGORY);

export const PAYMENT_METHODS: PaymentMethod[] = [
  'Credit Card',
  'Debit Card',
  'Wire Transfer',
  'Digital Wallet',
  'ACH Transfer',
];

const HIGH_RISK_CATEGORIES = new Set(['Crypto', 'Wire Transfer', 'Luxury', 'Electronics']);

function pick<T>(arr: T[], rand: () => number): T {
  return arr[Math.floor(rand() * arr.length)];
}

export function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

export function findCity(location: string, country?: string): CityInfo {
  const lower = location.toLowerCase();
  const exact = CITIES.find(
    (c) => c.city.toLowerCase() === lower || lower.includes(c.city.split(',')[0].toLowerCase())
  );
  if (exact) return exact;
  if (country) {
    const byCountry = CITIES.find((c) => c.country.toLowerCase() === country.toLowerCase());
    if (byCountry) return byCountry;
  }
  return {
    city: location,
    country: country || 'International',
    lat: 48.8566,
    lon: 2.3522,
    highRiskCorridor: country ? ['Nigeria', 'Romania', 'UAE', 'Brazil'].includes(country) : false,
  };
}

export function generateSyntheticCustomers(): CustomerProfile[] {
  const rand = createRng(90210);
  const segments = ['Retail Checking', 'Premier Banking', 'Business Basic', 'Student Account', 'Wealth Private'];
  const homeCities = CITIES.slice(0, 10);
  const customers: CustomerProfile[] = [];

  for (let i = 1; i <= 24; i++) {
    const id = `CUST-${String(1000 + i)}`;
    const home = homeCities[(i - 1) % homeCities.length];
    const segment = pick(segments, rand);
    const avgBase =
      segment === 'Wealth Private'
        ? 620
        : segment === 'Business Basic'
          ? 480
          : segment === 'Premier Banking'
            ? 310
            : segment === 'Student Account'
              ? 68
              : 145;
    const avgAmount = Math.round(avgBase * (0.8 + rand() * 0.45));
    const stdAmount = Math.max(25, Math.round(avgAmount * (0.35 + rand() * 0.15)));
    const preferred = ['Groceries', 'Dining', 'Retail', 'Utilities', 'Subscriptions'];
    if (segment === 'Business Basic' || segment === 'Wealth Private') {
      preferred.push('Travel');
    }

    customers.push({
      customerId: id,
      segment,
      accountAgeDays: Math.floor(90 + rand() * 1800),
      homeLocation: home.city,
      homeCountry: home.country,
      latitude: home.lat,
      longitude: home.lon,
      avgAmount,
      stdAmount,
      preferredCategories: preferred,
      trustedDeviceId: `DEV-${(10000 + i * 37).toString(16).toUpperCase()}`,
    });
  }

  return customers;
}

export interface GeneratedTxData {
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
  ipRisk: number;
  timestamp: string;
  txFrequency1h: number;
  rapidBurst5m: number;
  avgCustomerSpend: number;
  distanceFromHomeKm: number;
  scoring: ScoringResult;
}

export function buildSyntheticTransaction(
  customer: CustomerProfile,
  idSeq: number,
  timestampIso: string,
  rand: () => number,
  scenario: 'normal' | 'medium_anomaly' | 'high_fraud' | 'auto' = 'auto'
): GeneratedTxData {
  let effectiveScenario: 'normal' | 'medium_anomaly' | 'high_fraud' =
    scenario === 'auto'
      ? rand() < 0.72
        ? 'normal'
        : rand() < 0.56
          ? 'medium_anomaly'
          : 'high_fraud'
      : scenario;

  const homeCity: CityInfo = {
    city: customer.homeLocation,
    country: customer.homeCountry,
    lat: customer.latitude,
    lon: customer.longitude,
  };

  let city = homeCity;
  let category: string;
  let amount: number;
  let txFrequency1h: number;
  let rapidBurst5m: number;
  let isNewDevice: boolean;
  let ipRisk: number;
  let paymentMethod: PaymentMethod;

  if (effectiveScenario === 'high_fraud') {
    const distantCities = CITIES.filter(
      (c) => c.highRiskCorridor || c.country !== customer.homeCountry
    );
    city = pick(distantCities, rand);
    category = pick(['Crypto', 'Wire Transfer', 'Luxury', 'Electronics'], rand);
    const mult = 3.8 + rand() * 8.5;
    amount = Math.round(customer.avgAmount * mult * 100) / 100;
    txFrequency1h = 5 + Math.floor(rand() * 7);
    rapidBurst5m = 2 + Math.floor(rand() * 4);
    isNewDevice = true;
    ipRisk = Math.floor(65 + rand() * 34);
    paymentMethod = pick(['Wire Transfer', 'Credit Card', 'Digital Wallet'], rand);
  } else if (effectiveScenario === 'medium_anomaly') {
    city = rand() < 0.55 ? pick(CITIES.filter((c) => c.city !== customer.homeLocation), rand) : homeCity;
    category = pick(['Electronics', 'Travel', 'Luxury', 'Retail', 'Wire Transfer'], rand);
    const mult = 2.0 + rand() * 2.6;
    amount = Math.round(customer.avgAmount * mult * 100) / 100;
    txFrequency1h = 3 + Math.floor(rand() * 4);
    rapidBurst5m = rand() < 0.45 ? 2 + Math.floor(rand() * 2) : 1;
    isNewDevice = rand() < 0.6;
    ipRisk = Math.floor(32 + rand() * 38);
    paymentMethod = pick(PAYMENT_METHODS, rand);
  } else {
    city = homeCity;
    category = pick(customer.preferredCategories, rand);
    const zNoise = (rand() - 0.35) * 1.4;
    amount = Math.max(8.5, Math.round((customer.avgAmount + zNoise * customer.stdAmount) * 100) / 100);
    txFrequency1h = 1 + (rand() < 0.25 ? 1 : 0);
    rapidBurst5m = 1;
    isNewDevice = rand() < 0.06;
    ipRisk = Math.floor(4 + rand() * 20);
    paymentMethod = pick(['Credit Card', 'Debit Card', 'Digital Wallet', 'ACH Transfer'], rand);
  }

  const merchantList = MERCHANTS_BY_CATEGORY[category] || ['General Merchant'];
  const merchant = pick(merchantList, rand);
  const deviceId = isNewDevice
    ? `DEV-${Math.floor(0xa0000 + rand() * 0x5ffff).toString(16).toUpperCase()}`
    : customer.trustedDeviceId;

  const distanceFromHomeKm = Math.round(
    haversineKm(customer.latitude, customer.longitude, city.lat, city.lon)
  );
  const amountZScore = (amount - customer.avgAmount) / Math.max(15, customer.stdAmount);
  const hour = new Date(timestampIso).getUTCHours();

  const scoring = scoreTransaction({
    amountZScore,
    amount,
    avgCustomerSpend: customer.avgAmount,
    txFrequency1h,
    rapidBurst5m,
    distanceFromHomeKm,
    isCrossBorder: city.country !== customer.homeCountry,
    isHighRiskCountry: Boolean(city.highRiskCorridor),
    isUnusualCategory:
      !customer.preferredCategories.includes(category) || HIGH_RISK_CATEGORIES.has(category),
    isOffHours: hour >= 0 && hour < 5,
    isNewDevice,
    ipRisk,
    accountAgeDays: customer.accountAgeDays,
  });

  return {
    id: `TXN-${String(idSeq).padStart(6, '0')}`,
    customerId: customer.customerId,
    merchant,
    category,
    amount,
    currency: 'USD',
    location: city.city,
    country: city.country,
    latitude: city.lat,
    longitude: city.lon,
    paymentMethod,
    deviceId,
    isNewDevice,
    ipRisk,
    timestamp: timestampIso,
    txFrequency1h,
    rapidBurst5m,
    avgCustomerSpend: customer.avgAmount,
    distanceFromHomeKm,
    scoring,
  };
}
