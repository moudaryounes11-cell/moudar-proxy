const https = require('https');
const http  = require('http');

const PORT        = process.env.PORT || 3001;
const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY || '';
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || 'https://moudar.com';

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => data += chunk);
    req.on('end',  () => {
      try { resolve(JSON.parse(data)); }
      catch(e) { reject(new Error('JSON invalide')); }
    });
    req.on('error', reject);
  });
}

function callAnthropic(payload) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payload);
    const options = {
      hostname: 'api.anthropic.com',
      path:     '/v1/messages',
      method:   'POST',
      headers: {
        'Content-Type':      'application/json',
        'x-api-key':         ANTHROPIC_KEY,
        'anthropic-version': '2023-06-01',
        'Content-Length':    Buffer.byteLength(body)
      }
    };
    const req = https.request(options, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch(e) { reject(new Error('Réponse non parseable')); }
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers['origin'] || '';
  const allowed = origin === ALLOWED_ORIGIN || origin.startsWith('http://localhost') || origin.startsWith('http://127.0.0.1');
  res.setHeader('Access-Control-Allow-Origin',  allowed ? origin : ALLOWED_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ status: 'ok', service: 'MOUDAR LLM Proxy', key_configured: ANTHROPIC_KEY.length > 0 }));
  }

  if (req.method === 'POST' && req.url === '/api/llm') {
    if (!ANTHROPIC_KEY) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'ANTHROPIC_API_KEY non configurée.' }));
    }
    try {
      const incoming = await readBody(req);
      const payload = {
        model:      incoming.model      || 'claude-sonnet-4-20250514',
        max_tokens: incoming.max_tokens || 2048,
        system:     incoming.system     || 'Tu es MOUDAR®, expert en Sciences de l\'Implémentation. Réponds en français. Cite les cadres CFIR, RE-AIM, EPIS, ERIC, Proctor, NPT, FRAME.',
        messages:   incoming.messages   || []
      };
      const result = await callAnthropic(payload);
      res.writeHead(result.status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result.body));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Route non trouvée' }));
});

server.listen(PORT, () => {
  console.log('MOUDAR LLM Proxy démarré sur le port ' + PORT);
  console.log('Clé Anthropic : ' + (ANTHROPIC_KEY ? 'configurée' : 'MANQUANTE'));
});
