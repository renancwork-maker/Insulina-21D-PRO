import assert from 'node:assert/strict';
import handler, { config } from '../netlify/functions/cakto-webhook.mjs';

Object.assign(process.env, {
  CAKTO_WEBHOOK_SECRET: 'test-cakto-secret',
  CAKTO_BASIC_PRODUCT_ID: 'basic-product',
  CAKTO_PREMIUM_PRODUCT_ID: 'vip-product',
  CAKTO_PURCHASE_EMAIL_ENABLED: 'false',
  SUPABASE_URL: 'https://mock.invalid',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-role',
});
const purchases = [];
const refunds = [];
const newUsers = [];
const contacts = [];
let existingProfile = true;
let phoneInUse = false;
globalThis.fetch = async (url, options) => {
  const { hostname, pathname } = new URL(url);
  assert.equal(hostname, 'mock.invalid');
  if (pathname.endsWith('/profiles')) return Response.json(existingProfile ? [{ id: 'test-user' }] : []);
  if (pathname.endsWith('/auth/v1/admin/users')) {
    if (options.method === 'GET') return Response.json({users:[]});
    const user=JSON.parse(options.body);
    newUsers.push(user);
    if (phoneInUse && user.phone) return Response.json({code:'phone_exists',message:'Phone number already registered by another user'},{status:422});
    return Response.json({id:'new-user',email:user.email});
  }
  if (pathname.endsWith('/wiapy_apply_payment')) {
    purchases.push(JSON.parse(options.body));
    return Response.json('paid');
  }
  if (pathname.endsWith('/wiapy_refund_payment')) {
    refunds.push(JSON.parse(options.body));
    return Response.json(true);
  }
  if (pathname.endsWith('/clube_vip_attribute')) return Response.json(true);
  if (pathname.endsWith('/wiapy_purchase_contacts')) {
    if (options.method === 'POST') contacts.push(JSON.parse(options.body));
    return new Response(null, { status: 204 });
  }
  throw Error('Unexpected request: ' + pathname);
};
const secret = process.env.CAKTO_WEBHOOK_SECRET;
const order = {
  id: 'order-1', status: 'paid', amount: 39.9,
  product: { id: 'basic-product' }, customer: { email: 'Buyer@example.com' },
};
const send = (body) => handler(new Request('https://app.example/api/cakto-webhook', {
  method: 'POST', body: JSON.stringify(body),
}));
const approved = { secret, event: 'purchase_approved', data: order };
assert.equal(config.path, '/api/cakto-webhook');
assert.equal((await send({ ...approved, secret: 'invalid' })).status, 401);
assert.equal((await send({ ...approved, data: { ...order, status: 'waiting_payment' } })).status, 400);
assert.equal((await send({ ...approved, data: { ...order, amount: '39.999' } })).status, 400);
assert.equal((await (await send({ ...approved, data: { ...order, product: { id: 'other' } } })).json()).ignored, 'other_product');
assert.equal(purchases.length, 0);

assert.equal((await send(approved)).status, 200);
assert.equal((await send(approved)).status, 200);
assert.deepEqual(purchases[0], purchases[1]);
assert.equal(purchases[0].p_payment_id, 'cakto-order-1');
assert.equal(purchases[0].p_amount_cents, 3990);
assert.equal(purchases[0].p_tier, 'basic');
assert.equal(purchases[0].p_email, 'buyer@example.com');
assert.equal((await send({ ...approved, data: { ...order, id: 'order-vip', product: { id: 'vip-product' } } })).status, 200);
assert.equal(purchases[2].p_tier, 'premium');
assert.equal((await send({ secret, event: 'refund', data: { id: order.id, product: order.product } })).status, 200);
assert.deepEqual(refunds, [{ p_payment_id: 'cakto-order-1' }]);
const withPhone={...approved,data:{...order,id:'order-phone',customer:{email:'customer@example.com',phone:'(11) 91234-5678'}}};
assert.equal((await send(withPhone)).status,200);
assert.equal(newUsers.length,0);
assert.equal(purchases.at(-1).p_user_id,'test-user');
existingProfile=false;
assert.equal((await send(withPhone)).status,200);
assert.equal(newUsers[0].phone,'+5511912345678');
assert.equal(newUsers[0].phone_confirm,false);
assert.equal(purchases.at(-1).p_user_id,'new-user');
assert.equal(contacts.at(-1).phone_digits,'11912345678');
phoneInUse=true;
assert.equal((await send({...withPhone,data:{...withPhone.data,id:'duplicate-phone'}})).status,200);
assert.equal(newUsers.at(-2).phone,'+5511912345678');
assert.equal(newUsers.at(-1).phone,undefined);
console.log('OK: Cakto secret, approved orders, product mapping, retries, amount and refund.');
