import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

const rawFee = Number.parseInt(process.env.SITE_FEE_BPS ?? '500', 10);
const clampedFeeBps = Number.isFinite(rawFee)
  ? Math.min(1000, Math.max(400, rawFee))
  : 500;

export const config = {
  port: Number.parseInt(process.env.PORT ?? '3000', 10) || 3000,
  publicUrl: (process.env.PUBLIC_URL || 'http://localhost:3000').replace(/\/+$/, ''),
  mode: process.env.HUGOSMP_MODE === 'live' ? 'live' : 'test',

  siteName: process.env.SITE_NAME || 'Spielhalle für HugoSMP',
  operatorName: process.env.OPERATOR_NAME || '[Vor- und Nachname eintragen]',
  operatorStreet: process.env.OPERATOR_STREET || '[Straße und Hausnummer]',
  operatorCity: process.env.OPERATOR_CITY || '[PLZ Ort]',
  operatorCountry: process.env.OPERATOR_COUNTRY || 'Deutschland',
  operatorContact: process.env.OPERATOR_CONTACT || 'kontakt@example.de',
  hostingProvider: process.env.HOSTING_PROVIDER || '[Hosting-Anbieter eintragen]',
  externalAvatars: process.env.EXTERNAL_AVATARS === 'true',

  // HugoSMP Rule 6.9: 4% to 10% (400 to 1000 bps). Half tax, half site share.
  feeBps: clampedFeeBps,
  minStake: 1000, // HugoPay API spec: min 1.000 whole dollars
  maxStake: 50_000_000,

  sessionSecret:
    process.env.SESSION_SECRET ||
    crypto.createHash('sha256').update(process.cwd() + '-dev-only').digest('hex'),
  verifyToken: process.env.HUGOSMP_VERIFY_TOKEN || '',

  // HugoAuth OIDC
  oauthIssuer: 'https://www.hugosmp.net/oauth',
  oauthAuthorizeUrl: 'https://www.hugosmp.net/oauth/authorize',
  oauthTokenUrl: 'https://api.hugosmp.net/oauth/token',
  oauthJwksUrl: 'https://api.hugosmp.net/oauth/keys',
  clientId: process.env.HUGOSMP_CLIENT_ID || '',
  clientSecret: process.env.HUGOSMP_CLIENT_SECRET || '',
  redirectUri:
    process.env.HUGOSMP_REDIRECT_URI ||
    `${(process.env.PUBLIC_URL || 'http://localhost:3000').replace(/\/+$/, '')}/auth/callback`,

  // HugoPay / Read API
  apiBaseUrl: 'https://api.hugosmp.net',
  hugopayKey: process.env.HUGOPAY_KEY || '',
  hugoreadKey: process.env.HUGOREAD_KEY || process.env.HUGOPAY_KEY || '',

  // Feature flags derived from real credentials
  get oauthConfigured() {
    return Boolean(this.clientId && this.clientSecret);
  },
  get hugopayConfigured() {
    return Boolean(this.hugopayKey);
  },
  get hugoreadConfigured() {
    return Boolean(this.hugoreadKey);
  },
  get isSimulator() {
    return !this.oauthConfigured || !this.hugopayConfigured;
  },
};

export function calcFeeBreakdown(stakePerPlayer, playerCount = 2, feeBps = config.feeBps) {
  const total = stakePerPlayer * playerCount;
  const fee = Math.floor((total * feeBps) / 10000);
  const tax = Math.floor(fee / 2);
  const share = fee - tax;
  const toShare = total - fee;
  return { stakePerPlayer, playerCount, total, feeBps, fee, tax, share, toShare };
}
