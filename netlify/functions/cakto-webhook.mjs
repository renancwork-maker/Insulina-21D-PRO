import { timingSafeEqual } from 'node:crypto';
import { processPurchase } from './wiapy-webhook.mjs';

const reply = (body, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store' },
});
const fail = (error, status) => reply({ ok: false, error }, status);
const productIds = (value = '') => value.split(',').map(id => id.trim()).filter(Boolean);
const eventStatus = new Map([
  ['purchase_approved', 'paid'],
  ['refund', 'refunded'],
  ['chargeback', 'chargedback'],
]);

function secretMatches(received, expected) {
  if (typeof received !== 'string') return false;
  const incoming = Buffer.from(received);
  const configured = Buffer.from(expected);
  return incoming.length === configured.length && timingSafeEqual(incoming, configured);
}

function toCents(amount) {
  const decimal = typeof amount === 'number' || typeof amount === 'string' ? String(amount) : '';
  if (!/^\d+(\.\d{1,2})?$/.test(decimal)) return NaN;
  const [reais, fraction = ''] = decimal.split('.');
  return Number(reais) * 100 + Number(fraction.padEnd(2, '0'));
}

export default async function handler(request) {
  if (request.method !== 'POST') return fail('method_not_allowed', 405);
  const secret = process.env.CAKTO_WEBHOOK_SECRET;
  if (!secret) return fail('not_configured', 503);

  let body;
  try { body = await request.json(); } catch { return fail('invalid_json', 400); }
  if (!secretMatches(body?.secret, secret)) return fail('not_authorized', 401);
  const status = eventStatus.get(body.event);
  if (!status) return reply({ ok: true, ignored: 'unsupported_event' });

  const basic = productIds(process.env.CAKTO_BASIC_PRODUCT_ID);
  const premium = productIds(process.env.CAKTO_PREMIUM_PRODUCT_ID);
  if (!basic.length && !premium.length) return fail('not_configured', 503);
  if (basic.some(id => premium.includes(id))) return fail('product_configuration_error', 503);

  const order = body.data;
  const product = order?.product?.id;
  if (typeof product !== 'string' || !product.trim()) return fail('missing_product_id', 400);
  const tier = basic.includes(product) ? 'basic' : premium.includes(product) ? 'premium' : null;
  if (!tier) return reply({ ok: true, ignored: 'other_product' });
  if (typeof order.id !== 'string' || !order.id.trim()) return fail('missing_payment_id', 400);
  if (status === 'paid' && order.status !== 'paid') return fail('payment_not_paid', 400);

  const purchaseEmails = status === 'paid' && process.env.CAKTO_PURCHASE_EMAIL_ENABLED !== 'false';
  const required = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY',
    ...(purchaseEmails ? ['RESEND_API_KEY', 'RESEND_FROM_EMAIL', 'APP_URL'] : [])];
  if (required.some(key => !process.env[key])) return fail('not_configured', 503);

  // Prefix provider IDs because the app uses one transaction ledger for access.
  // Refund events can be handled using the order ID alone.
  return processPurchase({
    payment: { id: `cakto-${order.id}`, status, amount: toCents(order.amount) },
    customer: order.customer,
  }, { checkoutId: `cakto-${product}`, tier, purchaseEmails, provider: 'cakto' });
}

export const config = { path: '/api/cakto-webhook' };
