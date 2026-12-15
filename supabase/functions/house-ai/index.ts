// House AI — the "ඔබේ නිවසට සවි කර බලන්න" section of the website.
//
// POST { image: <base64, no data: prefix>, mime: "image/jpeg" | "image/png" | "image/webp",
//        gutter: { name: "Dark Chocolate Brown", hex: "#4a3c38" } }
// →    { spec: { roof, floors, width, depth, porch, pitch, wall, roofColor }, image: <base64 jpeg/png> | null, mime }
//
// spec  = what Gemini reads from the photo; the site builds its 3D model from it.
// image = the same photo with gutters, valance board, down pipes and wall flashing drawn in.
//
// Secrets / settings (Supabase → Edge Functions → Secrets):
//   GEMINI_API_KEY   required. Google AI Studio key. Never put it in the website code.
//   ALLOWED_ORIGINS  optional, comma separated. Default: the site domain and the GitHub Pages address.
//   IMAGE_EDIT       optional. "on" = also ask a Gemini image model for a fully redrawn photo (needs a billed key).
//                    Off by default: the free vision model returns where the eaves and corners are, and the
//                    website draws the gutters, pipes and flashing on the photo itself.
//   IMAGE_MODEL      optional. Tried first; then the models in IMAGE_MODELS below.
//   VISION_MODEL     optional. Tried first; then gemini-flash-latest, gemini-3.5-flash-lite, gemini-flash-lite-latest.
//   PER_VISITOR      optional. Photos per visitor per day (default 5).
//   PER_DAY          optional. Photos for the whole site per day (default 100).
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.
//
// Deploy with "Verify JWT" OFF: the website calls it with the publishable key, which is not a JWT.
// Abuse is limited by the origin check and the per-visitor / per-day caps in supabase/18_house_ai.sql.

const env = (k: string, d = "") => Deno.env.get(k) ?? d;
const KEY = env("GEMINI_API_KEY");
const ORIGINS = env("ALLOWED_ORIGINS", "https://wahipili-savikaranno.com,https://www.wahipili-savikaranno.com,https://sourceconnect213-pixel.github.io").split(",").map((s) => s.trim()).filter(Boolean);
const IMAGE_MODELS = [env("IMAGE_MODEL"), "gemini-2.5-flash-image", "gemini-3-pro-image-preview"].filter(Boolean);
const VISION_MODELS = [env("VISION_MODEL"), "gemini-flash-latest", "gemini-3.5-flash-lite", "gemini-flash-lite-latest"].filter(Boolean);
const IMAGE_EDIT = env("IMAGE_EDIT") === "on";
const PER_VISITOR = +env("PER_VISITOR", "5");
const PER_DAY = +env("PER_DAY", "100");
const MAX_B64 = 4_000_000; // ≈ 3 MB photo; the site sends ≤ 1280 px JPEGs (~300 KB)
const GEMINI = "https://generativelanguage.googleapis.com/v1beta/models/";

function cors(origin: string | null) {
  const ok = origin && (ORIGINS.includes(origin) || ORIGINS.includes("*"));
  return {
    "Access-Control-Allow-Origin": ok ? origin! : ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
const reply = (body: unknown, status: number, h: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...h, "Content-Type": "application/json" } });

async function sha(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// one use for this visitor, if the daily caps allow it
async function take(ip: string) {
  const url = env("SUPABASE_URL"), service = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !service) return true; // no database → no cap (local testing)
  const r = await fetch(`${url}/rest/v1/rpc/house_ai_take`, {
    method: "POST",
    headers: { apikey: service, Authorization: `Bearer ${service}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_who: await sha(service.slice(-16) + ip), p_per_who: PER_VISITOR, p_per_day: PER_DAY }),
  });
  if (!r.ok) throw new Error("limit check failed: " + r.status + " " + (await r.text()).slice(0, 200));
  return (await r.json()) === true;
}

async function gemini(models: string[], body: unknown) {
  const errs: string[] = [];
  const call = (m: string) => fetch(GEMINI + m + ":generateContent", {
    method: "POST",
    headers: { "x-goog-api-key": KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  for (const m of models) {
    let r = await call(m);
    if (r.status === 503) { await r.body?.cancel(); await new Promise((ok) => setTimeout(ok, 1500)); r = await call(m); } // busy: one more try
    if (r.ok) return await r.json();
    errs.push(`${m}: ${r.status} ${(await r.text()).slice(0, 400)}`);
    if (![400, 404, 500, 503].includes(r.status)) break; // a quota / key problem is the same for every model
  }
  throw new Error(errs.join(" | "));
}

const SPEC_SCHEMA = {
  type: "OBJECT",
  properties: {
    is_house: { type: "BOOLEAN" },
    roof: { type: "STRING", enum: ["hip", "gable"] },
    floors: { type: "INTEGER" },
    width: { type: "NUMBER" },
    depth: { type: "NUMBER" },
    porch: { type: "BOOLEAN" },
    pitch: { type: "NUMBER" },
    wall: { type: "STRING" },
    roofColor: { type: "STRING" },
    eaves: { type: "ARRAY", items: { type: "OBJECT", properties: { a: { type: "ARRAY", items: { type: "NUMBER" } }, b: { type: "ARRAY", items: { type: "NUMBER" } } }, required: ["a", "b"] } },
    pipes: { type: "ARRAY", items: { type: "OBJECT", properties: { top: { type: "ARRAY", items: { type: "NUMBER" } }, bottom: { type: "ARRAY", items: { type: "NUMBER" } } }, required: ["top", "bottom"] } },
    flashing: { type: "ARRAY", items: { type: "OBJECT", properties: { a: { type: "ARRAY", items: { type: "NUMBER" } }, b: { type: "ARRAY", items: { type: "NUMBER" } } }, required: ["a", "b"] } },
  },
  required: ["is_house", "roof", "floors", "width", "depth", "porch", "pitch", "wall", "roofColor", "eaves", "pipes", "flashing"],
};

const SPEC_PROMPT = `You look at a photo of a house in Sri Lanka for a rain-gutter installer.
Return JSON only.
is_house: false if the photo does not show the outside of a building.
roof: "hip" if the roof slopes down on all four sides, "gable" if it has two slopes and triangular end walls.
floors: 1 or 2.
width: the length of the front wall in feet (estimate from doors ≈ 7 ft high, windows, people). depth: the side wall in feet.
porch: true if there is a lean-to roof over a verandah or porch against the main wall.
pitch: the main roof slope in degrees (usually 15–30).
wall: the main wall colour as #rrggbb. roofColor: the roof sheet / tile colour as #rrggbb.
Points are [y, x] normalized to 0-1000 (y down from the top of the photo, x across from the left).
eaves: each visible bottom edge of a roof (main roof and porch roof) — the outer drip edge of the roof sheets, where a rain gutter hangs. Give the two end points a and b exactly on that edge. Follow the actual roof edge pixels; do not use ceiling, beam, wall or window lines. Skip the sloping edges of gable triangles and ridges.
pipes: down pipe routes at the outer ends of those eaves next to a wall corner or post: top = the point on the roof edge, bottom = the point straight below where the wall or post meets the ground.
flashing: each visible line where a lower roof (porch / verandah / lean-to) meets a wall above it, end points a and b.
Use empty arrays when nothing of that kind is visible.`;

const editPrompt = (name: string, hex: string) =>
  `Edit this photo of a house. Keep the house, roof, walls, windows, garden, sky, lighting and camera angle exactly the same — do not redesign anything.
Add a complete, professionally installed rainwater system in ${name} (${hex}) colour pre-painted steel, the kind A.D. Engineering fits in Sri Lanka:
- box-profile rain gutters along every lower roof edge (eave), sitting just under the roof sheets, with stop ends at open ends and corner pieces where eaves meet;
- a flat valance (fascia) board cover behind the gutters along the same eaves;
- square 4" down pipes from gutter outlets at the corners, with 45° bends back to the wall, wall clips, and a shoe at the ground;
- metal wall flashing wherever a lower roof (porch / verandah / lean-to) meets a wall.
Do not add these to gable (triangle) ends. Photorealistic, matching the photo's light and shadows.`;

Deno.serve(async (req) => {
  const h = cors(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return reply({ error: "POST only" }, 405, h);
  const origin = req.headers.get("origin");
  if (!ORIGINS.includes("*") && (!origin || !ORIGINS.includes(origin))) return reply({ error: "origin not allowed" }, 403, h);
  if (!KEY) return reply({ error: "not configured" }, 503, h);

  let image = "", mime = "", gname = "Dark Chocolate Brown", ghex = "#4a3c38";
  try {
    const b = await req.json();
    image = String(b.image || "");
    mime = String(b.mime || "");
    if (b.gutter && /^#[0-9a-f]{6}$/i.test(b.gutter.hex)) ghex = b.gutter.hex;
    if (b.gutter && typeof b.gutter.name === "string") gname = b.gutter.name.replace(/[^\w\s-]/g, "").slice(0, 40) || gname;
  } catch { return reply({ error: "bad request" }, 400, h); }
  if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) return reply({ error: "photo type" }, 400, h);
  if (!image || image.length > MAX_B64 || !/^[A-Za-z0-9+/=]+$/.test(image)) return reply({ error: "photo size" }, 413, h);

  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  try {
    if (!(await take(ip))) return reply({ error: "limit" }, 429, h);
  } catch (e) { console.error(e); return reply({ error: "server" }, 500, h); }

  const photo = { inlineData: { mimeType: mime, data: image } };
  const [specR, editR] = await Promise.allSettled([
    gemini(VISION_MODELS, {
      contents: [{ role: "user", parts: [photo, { text: SPEC_PROMPT }] }],
      generationConfig: { responseMimeType: "application/json", responseSchema: SPEC_SCHEMA, temperature: 0.2 },
    }),
    IMAGE_EDIT ? gemini(IMAGE_MODELS, {
      contents: [{ role: "user", parts: [photo, { text: editPrompt(gname, ghex) }] }],
      generationConfig: { responseModalities: ["TEXT", "IMAGE"] },
    }) : Promise.resolve(null),
  ]);

  let spec: Record<string, unknown> | null = null;
  if (specR.status === "fulfilled") {
    try { spec = JSON.parse(specR.value.candidates?.[0]?.content?.parts?.find((p: { text?: string }) => p.text)?.text || "null"); }
    catch { spec = null; }
  } else console.error("vision", specR.reason);
  if (spec && spec.is_house === false) return reply({ error: "not a house" }, 422, h);

  let out: { data: string; mimeType: string } | null = null;
  if (editR.status === "fulfilled" && editR.value) {
    const c = editR.value.candidates?.[0];
    out = c?.content?.parts?.find((p: { inlineData?: unknown }) => p.inlineData)?.inlineData ?? null;
    if (!out) console.error("image: no picture", JSON.stringify({ finish: c?.finishReason, block: editR.value.promptFeedback,
      text: c?.content?.parts?.map((p: { text?: string }) => p.text).join(" ").slice(0, 300) }));
  } else if (editR.status === "rejected") console.error("image", editR.reason);

  if (!spec && !out) return reply({ error: "ai failed" }, 502, h);
  return reply({ spec, image: out?.data ?? null, mime: out?.mimeType ?? null }, 200, h);
});
