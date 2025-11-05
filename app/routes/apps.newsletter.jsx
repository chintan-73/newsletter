// app/routes/apps.newsletter.jsx
import { authenticate } from "../shopify.server";

const CREATE_CUSTOMER = `#graphql
mutation customerCreate($input: CustomerInput!) {
  customerCreate(input: $input) {
    userErrors { field message }
    customer { id phone displayName createdAt }
  }
}`;

const FIND_BY_PHONE = `#graphql
query findByPhone($q: String!) {
  customers(first: 1, query: $q) {
    edges { node { id phone } }
  }
}`;

const TAGS_ADD = `#graphql
mutation tagsAdd($id: ID!, $tags: [String!]!) {
  tagsAdd(id: $id, tags: $tags) {
    node { id }
    userErrors { field message }
  }
}`;

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...extraHeaders },
  });
}

function toE164(raw, def = "+91") {
  const cleaned = String(raw || "").trim().replace(/[^\d+]/g, "");
  if (!cleaned) return "";
  if (cleaned.startsWith("+")) return cleaned;
  return def + cleaned.replace(/^0+/, "");
}
const E164 = /^\+[1-9]\d{1,14}$/;

export async function loader({ request }) {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      },
    });
  }
  await authenticate.public.appProxy(request);
  return new Response("Use POST /apps/newsletter", { status: 405 });
}

export async function action({ request }) {
  let headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };

  if (request.method === "OPTIONS") return new Response(null, { headers });
  if (request.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method Not Allowed" }, 405, headers);
  }

  let admin;
  try {
    const auth = await authenticate.public.appProxy(request);
    admin = auth?.admin;
    if (auth?.cors) headers = { ...headers, ...auth.cors };
  } catch {
    return jsonResponse({ ok: false, error: "Invalid proxy signature" }, 401, headers);
  }
  if (!admin) {
    return jsonResponse({ ok: false, error: "App not installed" }, 401, headers);
  }

  let phone = "";
  try {
    const ct = request.headers.get("content-type") || "";
    if (ct.includes("application/json")) {
      const body = await request.json();
      phone = (body?.phone || "").toString().trim();
    } else {
      const form = await request.formData();
      phone = (form.get("phone") || "").toString().trim();
    }
  } catch {}

  phone = toE164(phone, "+91");
  if (!E164.test(phone)) {
    return jsonResponse(
      { ok: false, error: "Phone must start with + and be E.164 like +911234567890" },
      400,
      headers
    );
  }

  try {
    
    const resp = await admin.graphql(CREATE_CUSTOMER, { variables: { input: { phone } } });
    const body = await resp.json();
    const payload = body?.data?.customerCreate;
    const errs = payload?.userErrors || [];
    const customer = payload?.customer || null;

    if (customer?.id) {
      
      await admin.graphql(TAGS_ADD, { variables: { id: customer.id, tags: ["newsletter"] } });
      return jsonResponse({ ok: true, created: true, customer }, 200, headers);
    }

    if (errs.length && !customer) {
      const dup = errs.find((e) => /already|taken|exists/i.test(String(e?.message || "")));
      if (dup) {
        
        const find = await admin.graphql(FIND_BY_PHONE, { variables: { q: `phone:${phone}` } });
        const findJson = await find.json();
        const existingId = findJson?.data?.customers?.edges?.[0]?.node?.id;
        if (existingId) {
          await admin.graphql(TAGS_ADD, { variables: { id: existingId, tags: ["newsletter"] } });
          return jsonResponse({ ok: true, created: false, reason: "already_exists" }, 200, headers);
        }
        return jsonResponse({ ok: true, created: false, reason: "already_exists" }, 200, headers);
      }
      return jsonResponse({ ok: false, error: "Validation failed", errors: errs }, 400, headers);
    }

    return jsonResponse({ ok: true, created: true, customer }, 200, headers);
  } catch (e) {
    return jsonResponse({ ok: false, error: "Server error", details: e?.message }, 500, headers);
  }
}
