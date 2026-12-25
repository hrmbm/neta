import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const MASTER_DIR = path.join(__dirname, 'Master Barang Accurate');
const UPDATE_DIR = path.join(__dirname, 'Update Harga');
const SHARED_RESOURCES_DIR = path.join(UPDATE_DIR, '4', 'resources');
const UPDATE_SUBDIRS = ['1', '2', '3', '4'];

function toEncodedUrl(relPath) {
  return '/' + relPath.split('/').map(encodeURIComponent).join('/');
}

function buildCatalog() {
  const gidMap = new Map();
  const folders = {};

  for (const sub of UPDATE_SUBDIRS) {
    const absDir = path.join(UPDATE_DIR, sub);
    if (!fs.existsSync(absDir)) continue;

    const files = fs
      .readdirSync(absDir)
      .filter((name) => name.endsWith('.html'))
      .sort((a, b) => a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' }));

    folders[sub] = files.map((name) => {
      const relPath = `Update Harga/${sub}/${name}`;
      const absPath = path.join(absDir, name);
      const html = fs.readFileSync(absPath, 'utf8');
      const match = html.match(/id="(\d+)R0"/);
      const gid = match ? match[1] : null;
      const url = toEncodedUrl(relPath);
      if (gid && !gidMap.has(gid)) {
        gidMap.set(gid, url);
      }
      return { name, relPath, url, gid };
    });
  }

  return { gidMap, folders };
}

const { gidMap, folders } = buildCatalog();
const app = express();

app.get('/api/sheets', (_req, res) => {
  res.json({
    master: {
      name: 'Barang & Jasa.html',
      url: toEncodedUrl('Master Barang Accurate/Barang & Jasa.html'),
    },
    toc: {
      name: 'DAFTAR ISI PL PRODUK.html',
      url: toEncodedUrl('Update Harga/4/DAFTAR ISI PL PRODUK.html'),
    },
    folders,
  });
});

app.get('/gid/:gid', (req, res) => {
  const target = gidMap.get(req.params.gid);
  if (!target) {
    return res.status(404).type('text/plain; charset=utf-8').send(`Sheet gid=${req.params.gid} not found in exported repository.`);
  }
  return res.redirect(target);
});

function sendSafeFile(res, rootDir, relSubPath) {
  const resolved = path.resolve(rootDir, relSubPath);
  const rootWithSep = rootDir.endsWith(path.sep) ? rootDir : rootDir + path.sep;
  if (!resolved.startsWith(rootWithSep)) {
    return res.status(403).type('text/plain; charset=utf-8').send('Forbidden');
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    return res.status(404).type('text/plain; charset=utf-8').send('Not found');
  }
  return res.sendFile(resolved);
}

app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();

  let decoded;
  try {
    decoded = decodeURIComponent(req.path);
  } catch {
    return res.status(400).type('text/plain; charset=utf-8').send('Bad request');
  }

  // Rewrite internal Google Sheets #gid links in DAFTAR ISI PL PRODUK.html in-flight
  // so every exported sheet link works without altering the original HTML file on disk.
  if (decoded === '/Update Harga/4/DAFTAR ISI PL PRODUK.html') {
    const tocPath = path.join(UPDATE_DIR, '4', 'DAFTAR ISI PL PRODUK.html');
    let html = fs.readFileSync(tocPath, 'utf8');
    html = html.replace(/target="_blank"\s+href="#gid=(\d+)"/g, (_full, gid) => {
      const targetUrl = gidMap.get(gid);
      if (targetUrl) {
        return `href="${targetUrl}"`;
      }
      return `title="Not exported in repository (gid=${gid})" style="color:#888;text-decoration:line-through;cursor:not-allowed;" href="#gid=${gid}"`;
    });
    return res.type('text/html; charset=utf-8').send(html);
  }

  // Folders 1, 2, and 3 reference relative `resources/sheet.css` and `resources/*.jpg`
  // which are stored in `Update Harga/4/resources`.
  const sharedResMatch = decoded.match(/^\/Update Harga\/[123]\/resources\/(.+)$/);
  if (sharedResMatch) {
    return sendSafeFile(res, SHARED_RESOURCES_DIR, sharedResMatch[1]);
  }

  if (decoded.startsWith('/Update Harga/')) {
    return sendSafeFile(res, UPDATE_DIR, decoded.slice('/Update Harga/'.length));
  }

  if (decoded.startsWith('/Master Barang Accurate/')) {
    return sendSafeFile(res, MASTER_DIR, decoded.slice('/Master Barang Accurate/'.length));
  }

  if (decoded.startsWith('/data/')) {
    return sendSafeFile(res, path.join(__dirname, 'data'), decoded.slice('/data/'.length));
  }

  return next();
});

app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`SKU & Price List Archive running at http://${HOST}:${PORT} (${gidMap.size} price-list sheets indexed)`);
});
