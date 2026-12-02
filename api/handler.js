/* Vercel serverless entry: every /api/* request runs here.
   The database is one private JSON file in Vercel Blob storage (needs BLOB_READ_WRITE_TOKEN, added when the Blob store is connected). */
const { get, put } = require('@vercel/blob');
const core = require('../server/server.js');
const KEY = 'studyqb/db.json';

async function readDb() {
  try {
    const r = await get(KEY, { access: 'private', useCache: false });
    if (!r || r.statusCode !== 200) return null;
    return JSON.parse(await new Response(r.stream).text());
  } catch (e) {
    if (e && (e.name === 'BlobNotFoundError' || /not.?found/i.test(e.message || ''))) return null;
    throw e;
  }
}

module.exports = async (req, res) => {
  try {
    core.setDb(await readDb());
    const out = await core.handleCapture(req);
    if (core.isDirty()) await put(KEY, core.getDbJson(), { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json', cacheControlMaxAge: 60 });
    res.writeHead(out.code, out.headers);
    res.end(out.body);
  } catch (e) {
    console.error(e);
    res.statusCode = 500; res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Server error — storage may not be connected yet' }));
  }
};
