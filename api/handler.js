/* Vercel serverless entry: every /api/* request runs here.
   The database is one private JSON file in Vercel Blob storage (needs BLOB_READ_WRITE_TOKEN, added when the Blob store is connected).
   Speed: each warm function instance keeps the last copy in memory and asks Blob only "has it changed?" (ETag check),
   so most requests skip downloading the whole file. */
const { get, put } = require('@vercel/blob');
const core = require('../server/server.js');
const KEY = 'studyqb/db.json';
let cached = { etag: null, text: null };

async function readDbText() {
  try {
    const r = await get(KEY, { access: 'private', useCache: false, ...(cached.etag ? { ifNoneMatch: cached.etag } : {}) });
    if (!r) { cached = { etag: null, text: null }; return null; }
    if (r.statusCode === 304 && cached.text) return cached.text;
    // Never treat a failed read as an empty database: that would reopen first-time setup and overwrite everything.
    if (r.statusCode !== 200) throw new Error('Database read failed: ' + r.statusCode);
    const text = await new Response(r.stream).text();
    cached = { etag: r.blob?.etag || r.headers?.get?.('etag') || null, text };
    return text;
  } catch (e) {
    if (e && (e.name === 'BlobNotFoundError' || /not.?found/i.test(e.message || ''))) { cached = { etag: null, text: null }; return null; }
    throw e;
  }
}

const isConflict = e => e && (e.name === 'BlobPreconditionFailedError' || /precondition/i.test(String(e.message)));

/** Run one request. If another request saved first, read the new version and run again, so no change is lost. */
async function attempt(req, tries) {
  const text = await readDbText(), etag = cached.etag;
  core.setDb(text ? JSON.parse(text) : null);
  const out = await core.handleCapture(req);
  if (!core.isDirty()) return out;
  const json = core.getDbJson();
  try {
    const r = await put(KEY, json, { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json', cacheControlMaxAge: 60, ...(etag ? { ifMatch: etag } : {}) });
    cached = { etag: r?.etag || null, text: json };
    return out;
  } catch (e) {
    cached = { etag: null, text: null };
    if (!isConflict(e) || tries <= 1) throw e;
    return attempt(req, tries - 1);
  }
}
/** One at a time per instance: the core keeps the open database in memory, so requests must not overlap. */
let queue = Promise.resolve();
function run(req) { const p = queue.then(() => attempt(req, 5)); queue = p.catch(() => {}); return p; }

module.exports = async (req, res) => {
  try {
    const out = await run(req);
    res.writeHead(out.code, out.headers);
    res.end(out.body);
  } catch (e) {
    console.error(e);
    res.statusCode = 500; res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Server error — please try again' }));
  }
};
