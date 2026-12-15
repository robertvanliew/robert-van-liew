// Minimal Stripe REST helper (no SDK). The key lives only in the STRIPE_SECRET_KEY environment variable on Vercel.
// The leading underscore keeps Vercel from deploying this file as its own endpoint.

function enabled() { return !!process.env.STRIPE_SECRET_KEY; }

// Flatten { a: { b: 1 }, c: [ { d: 2 } ] } into Stripe's form encoding: a[b]=1&c[0][d]=2
function encode(obj, prefix, out) {
  out = out || new URLSearchParams();
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') encode(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

async function stripe(method, path, params) {
  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
      ...(params ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
    },
    body: params ? encode(params).toString() : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((data.error && data.error.message) || `Stripe error ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

module.exports = { enabled, stripe, encode };
