import fs from 'node:fs';
import path from 'node:path';

const UPDATE_DIRS = ['1', '2', '3', '4'];
const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'data');

function decodeEntities(s) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function stripTags(html) {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\u200B|\u2060|\uFEFF/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseGrid(html) {
  const trs = [...html.matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)];
  const grid = [];
  const metaGrid = [];
  const occupied = new Map();

  trs.forEach((tr, r) => {
    const row = [];
    const metaRow = [];
    const tds = [...tr[1].matchAll(/<td([^>]*)>(.*?)<\/td>/gs)];
    let c = 0;
    for (const td of tds) {
      while (occupied.has(`${r},${c}`)) {
        const occ = occupied.get(`${r},${c}`);
        row[c] = row[c] ?? '';
        metaRow[c] = occ;
        c++;
      }
      const attrs = td[1];
      const rowspan = Number((attrs.match(/rowspan=["']?(\d+)/i) || [])[1] || 1);
      const colspan = Number((attrs.match(/colspan=["']?(\d+)/i) || [])[1] || 1);
      const text = stripTags(td[2]);
      for (let dr = 0; dr < rowspan; dr++) {
        for (let dc = 0; dc < colspan; dc++) {
          if (dr === 0 && dc === 0) {
            row[c + dc] = text;
            metaRow[c + dc] = { text, rowspan, colspan, isRowspanCont: false, isColspanCont: false };
          } else {
            occupied.set(`${r + dr},${c + dc}`, {
              text,
              rowspan,
              colspan,
              isRowspanCont: dr > 0,
              isColspanCont: dc > 0,
            });
            if (dr === 0) {
              row[c + dc] = text;
              metaRow[c + dc] = { text, rowspan, colspan, isRowspanCont: false, isColspanCont: true };
            }
          }
        }
      }
      c += colspan;
    }
    while (occupied.has(`${r},${c}`)) {
      const occ = occupied.get(`${r},${c}`);
      row[c] = row[c] ?? '';
      metaRow[c] = occ;
      c++;
    }
    grid.push(row);
    metaGrid.push(metaRow);
  });

  const maxCols = grid.reduce((m, r) => Math.max(m, r.length), 0);
  for (let r = 0; r < grid.length; r++) {
    while (grid[r].length < maxCols) grid[r].push('');
    while (metaGrid[r].length < maxCols) metaGrid[r].push(null);
  }
  return { grid, metaGrid };
}

const MONTHS = {
  jan: 1, januari: 1, january: 1,
  feb: 2, februari: 2, february: 2,
  mar: 3, maret: 3, march: 3,
  apr: 4, april: 4,
  mei: 5, may: 5,
  jun: 6, juni: 6, june: 6,
  jul: 7, juli: 7, july: 7,
  agu: 8, agust: 8, agustus: 8, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  okt: 10, oct: 10, oktober: 10, october: 10,
  nov: 11, nop: 11, november: 11,
  des: 12, dec: 12, desember: 12, december: 12,
};

function parseDateToken(str, fallbackYear = null) {
  if (!str) return null;
  const s = str.trim();

  let m = s.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})\b/);
  if (m) {
    const day = Number(m[1]);
    const month = Number(m[2]);
    let year = Number(m[3]);
    if (year < 100) year += 2000;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return {
        iso: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        raw: m[0],
        hasExplicitYear: true,
        year,
      };
    }
  }

  m = s.match(/\b(\d{1,2})[\s\-]*(januari|january|jan|februari|february|feb|maret|march|mar|april|apr|mei|may|juni|june|jun|juli|july|jul|agustus|agust|agu|august|aug|september|sept|sep|oktober|october|okt|oct|november|nov|desember|december|des|dec)[\s\-]*(\d{2,4})?\b/i);
  if (m) {
    const day = Number(m[1]);
    const month = MONTHS[m[2].toLowerCase()];
    let year = m[3] ? Number(m[3]) : null;
    if (year !== null && year < 100) year += 2000;
    const hasExplicitYear = year !== null;
    const finalYear = year ?? fallbackYear;
    if (month && day >= 1 && day <= 31 && finalYear) {
      return {
        iso: `${finalYear}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        raw: m[0],
        hasExplicitYear,
        year: finalYear,
      };
    }
  }
  return null;
}

function isNoHeader(val) {
  return /^(no\.?|#)$/i.test(val.trim());
}

function isSkuHeader(val) {
  return /^(sku(\s*\(.*\))?|kode(\s*barang)?|kode\/sku|no\s*sku)$/i.test(val.trim());
}

function isTableStartHeaderRow(row) {
  const nonEmpty = row.map((c) => c.trim()).filter(Boolean);
  if (nonEmpty.length < 3) return false;
  const hasNo = nonEmpty.some((c) => isNoHeader(c));
  const hasSku = nonEmpty.some((c) => isSkuHeader(c));
  const hasName = nonEmpty.some((c) =>
    /^(nama\b.*|produk|product.*|item|barang|jenis|type|warna|ukuran|size|liter|merk\/bahan|redinet|impraboard|librel|bitogrow|toples)$/i.test(c)
  );
  const hasPrice = nonEmpty.some((c) =>
    /^(r1|r2|ecer|offline|olshop|online|grosir|retail|reseller|hpp|per-kg|1kg|1zak|@kg|onsite|harga|min\s+\d+)/i.test(c)
  );
  if (hasNo && (hasSku || hasName || hasPrice)) return true;
  if (hasSku && (hasName || hasPrice)) return true;
  if (nonEmpty.some((c) => /^ukuran$/i.test(c)) && hasPrice) return true;
  if (nonEmpty.some((c) => /^bitogrow$/i.test(c)) && hasPrice) return true;
  return false;
}

function findHeaderAnchorCols(row) {
  const anchors = [];
  for (let c = 0; c < row.length; c++) {
    const val = row[c].trim();
    if (isNoHeader(val)) {
      anchors.push({ col: c, type: 'no' });
    } else if (isSkuHeader(val)) {
      const prevAnchor = anchors[anchors.length - 1];
      const hasNearbyNo = prevAnchor && prevAnchor.type === 'no' && c - prevAnchor.col <= 3;
      if (!hasNearbyNo) {
        anchors.push({ col: c, type: 'sku' });
      }
    }
  }
  if (anchors.length === 0) {
    for (let c = 0; c < row.length; c++) {
      if (/^ukuran$/i.test(row[c].trim()) && row.some((x) => /online|olshop|min\s+\d+/i.test(x))) {
        anchors.push({ col: c, type: 'ukuran' });
        break;
      }
    }
  }
  if (anchors.length === 0 && row.some((x) => /^bitogrow$/i.test(x.trim()))) {
    const c = row.findIndex((x) => /^bitogrow$/i.test(x.trim()));
    anchors.push({ col: c, type: 'custom' });
  }
  return anchors;
}

function isLikelyPriceText(val) {
  if (!val) return false;
  const s = val.trim();
  if (/^rp[\s.]*-?$/i.test(s) || s === '-') return false;
  if (/^rp\b/i.test(s)) return true;
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) return true;
  if (/^\d{4,}$/.test(s)) return true;
  return false;
}

function isExcelDateSerialPrice(val) {
  const s = (val || '').trim();
  const m = s.match(/^rp\.?\s*(4[56]\d{3}|4[56],\d{3})$/i);
  if (!m) return false;
  const num = Number(m[1].replace(/,/g, ''));
  return num >= 45500 && num <= 46600;
}

function isBlankPrice(val) {
  const s = (val || '').trim();
  return !s || s === '-' || /^rp[\s.]*-?$/i.test(s);
}

function formatRp(num) {
  return `Rp ${Math.round(num).toLocaleString('id-ID')}`;
}

function normalizePriceValue(rawVal, blockUsesDotThousands = false) {
  const s = (rawVal || '').trim();
  if (isBlankPrice(s)) {
    return { formatted: '', numeric: null, suspect: null, fixType: null };
  }

  // Google Sheets custom format "Rp."#,####(.00) — exactly 4 digits after comma
  const m4 = s.match(/^rp\.?\s*(\d{1,3}),(\d{4})(?:\.00)?$/i);
  if (m4) {
    const num = Number(`${m4[1]}${m4[2]}`);
    return {
      formatted: formatRp(num),
      numeric: num,
      suspect: num < 500 ? 'PRICE_UNDER_500' : null,
      fixType: 'SHEET_4DIGIT_FORMAT_FIXED',
    };
  }

  // Excel serial date formatted as Rp (e.g. Rp46,113 = 1 Apr 2026)
  if (isExcelDateSerialPrice(s)) {
    return {
      formatted: s,
      numeric: null,
      suspect: 'EXCEL_DATE_AS_PRICE',
      fixType: null,
    };
  }

  let body = s.replace(/^rp\.?\s*/i, '').trim();

  // Dot-thousands missing trailing zero in pure dot-thousand tables (e.g. 29.75 -> 29.750, 858.86 -> 858.860)
  if (!/^rp/i.test(s) && blockUsesDotThousands && /^\d{1,3}\.\d{2}$/.test(body)) {
    const num = Number(body.replace(/\./g, '') + '0');
    return {
      formatted: formatRp(num),
      numeric: num,
      suspect: null,
      fixType: 'TRAILING_ZERO_THOUSANDS_FIXED',
    };
  }

  let num = null;
  if (/^\d{1,3}(\.\d{3})+,00$/.test(body)) {
    num = Number(body.replace(/,00$/, '').replace(/\./g, ''));
  } else if (/^\d{1,3}(,\d{3})+\.00$/.test(body)) {
    num = Number(body.replace(/\.00$/, '').replace(/,/g, ''));
  } else if (/^\d{1,3}(\.\d{3})+$/.test(body)) {
    num = Number(body.replace(/\./g, ''));
  } else if (/^\d{1,3}(,\d{3})+$/.test(body)) {
    num = Number(body.replace(/,/g, ''));
  } else if (/^\d+$/.test(body)) {
    num = Number(body);
  } else if (/^\d+\.\d{2}$/.test(body)) {
    num = Number(body);
    return {
      formatted: s,
      numeric: num,
      suspect: num < 1000 ? 'PRICE_UNDER_1000_DECIMAL' : null,
      fixType: null,
    };
  } else {
    return { formatted: s, numeric: null, suspect: 'UNPARSEABLE_PRICE', fixType: null };
  }

  if (!Number.isFinite(num)) {
    return { formatted: s, numeric: null, suspect: 'UNPARSEABLE_PRICE', fixType: null };
  }
  if (num > 0 && num < 500) {
    return { formatted: formatRp(num), numeric: num, suspect: 'PRICE_UNDER_500', fixType: null };
  }
  return { formatted: formatRp(num), numeric: num, suspect: null, fixType: null };
}

function classifyColumns(colHeaders) {
  const roles = [];
  for (const h of colHeaders) {
    const mainClean = !isBannerOrNoiseSegment(h.main) ? h.main : '';
    const subClean = !isBannerOrNoiseSegment(h.sub) ? h.sub : '';
    const raw = (mainClean || subClean || h.top || h.main || '').trim();
    const full = h.fullLabel.trim();
    const low = raw.toLowerCase();
    const fullLow = full.toLowerCase();

    let role = 'extra';
    if (isNoHeader(raw)) {
      role = 'no';
    } else if (isSkuHeader(raw) || /\bsku\b/i.test(low)) {
      role = 'sku';
    } else if (/^(gbr|gambar|pic|picture)$/i.test(low)) {
      role = 'image';
    } else if (/^(min\s*order|min\.?\s*pembelian)\b/i.test(low) || /\b(min\s*order|min\.?\s*pembelian)\b/i.test(fullLow)) {
      role = 'attr';
    } else if (/^toko$/i.test(low)) {
      role = 'toko_flag';
    } else if (
      /^(harga|r1|r2|ecer|eceran|offline|olshop|online|grosir|retail|reseller|hpp|rsl\/project|per-kg|per-coli|1kg|1zak|@kg|onsite|normal|promo|1\s*rol|rol|\d+-\d+\s*(rol|dus|zak|pack)|>\d+|50kg\/zak|25kg\/zak|@pack|@dus|1pcs|5pcs|10pcs|1\s*kotak|1\s*dus|min\s*\d+|1roll|1m|zak\s*isi|meter)/i.test(low) ||
      /harga\s*(jual|lama|awal|asli|update|online|shop|laz|tt)/i.test(fullLow) ||
      /\b(online\s*pl|offline\s*r[12]|eceran)\b/i.test(fullLow) ||
      (/^(offline|online|olshop|reseller|hpp)/i.test(fullLow) && !/^(no|sku|nama|produk|item|size|vol|isi|berat|dimensi|warna|liter|unit|satuan|kemasan|pack|kg\/coli|fabric|dia|tinggi|tipe|spek)/i.test(low))
    ) {
      if (/^(isi|moq|kg\/coli|kg\/rol|kg\s*\/\s*ball|pcs\/|berat|dim|size|vol|pack|kemasan|1 kg ±|strata\s*qty)/i.test(low)) {
        role = 'meta';
      } else {
        role = 'price';
      }
    } else if (/^(unit|satuan)$/i.test(low)) {
      role = 'unit';
    } else if (/^(kemasan\/zak|kemasan\/pak|kemasan)$/i.test(low)) {
      role = 'kemasan';
    } else if (/^(nama\b.*|produk|product.*|item|barang|jenis|type|redinet|merk\/bahan|librel|bitogrow|toples|kode\s*barang)$/i.test(low)) {
      role = 'name';
    } else if (/^(vol(\s*\(.*\))?|size|ukuran(\s*\(.*\))?|liter|warna|dimensi|dim|spek.*|berat(\/rol|\/pc.*|\s*\(.*\))?|tipe\s*handle|dia\s*\(.*\)|tinggi\s*\(.*\)|fabric.*|%|rajut|kg|kg\/rol|sunrate|isi.*|jml|pcs|pcs\/.*|pc\/box|pack|repack|kandungan|bahan\s*aktif|fungsi|kategori|impraboard|gmp|pe\s*uv.*|strata\s*qty.*|dus\s*\(.*|1\s*kg\s*±.*)$/i.test(low)) {
      role = 'attr';
    } else if (!raw) {
      role = 'unlabelled';
    }
    roles.push({ ...h, role });
  }
  return roles;
}

function isBannerOrNoiseSegment(t) {
  if (!t) return true;
  if (/^(daftar\s+harga|price\s*list|p\s*r\s*i\s*c\s*e|pricelist|update\s*harga|harga\s+jual|lampiran|berlaku\s*:|konfidensial|-\s*price\s*list|produk,?\s*harga\s*beli|data\s+online|data\s+offline)/i.test(t)) return true;
  if (/^(pl\s+netpot|pl\s+pe\s+cor|gully\s+hidroponik|perlite\s*&|neem\s+oil|golden\s+bull|tutup\s+(pp|pet|aluminium)|harga\s+\d{1,2}\s+[a-z]+|per\s+tgl\s+\d|harga\s+0-|###)/i.test(t)) return true;
  if (/^\*|^-$|^rp[\d.,]+$|^\d{1,2}\s*[\/\-]\s*\d{1,2}\s*[\/\-]\s*\d{2,4}$|^\d{1,2}[-\/\s]+[a-z]{3,9}/i.test(t)) return true;
  return false;
}

function buildSectionLabel(top, main, sub) {
  const parts = [];
  for (const p of [top, main, sub]) {
    const t = (p || '').trim();
    if (!t || isBannerOrNoiseSegment(t)) continue;
    if (!parts.some((x) => x.toLowerCase() === t.toLowerCase())) {
      parts.push(t);
    }
  }
  return parts.join(' / ');
}

function normalizePriceKey(label) {
  return label
    .replace(/\s+/g, ' ')
    .replace(/\s*\/\s*/g, ' / ')
    .trim();
}

function canonicalizePriceColumn(rawLabel) {
  let s = rawLabel.trim();
  if (/^KOLOM_\d+$/i.test(s)) {
    return `Harga Tanpa Header (${s})`;
  }

  // Strip trailing duplicate marker like " (2)"
  const base = s.replace(/\s*\(\d+\)$/, '').trim();
  const parts = base.split(' / ').map((p) => p.trim()).filter((p) => !isBannerOrNoiseSegment(p));
  const cleaned = (parts.join(' / ') || base)
    .replace(/\blamaolshop\b/gi, 'Lama Olshop')
    .replace(/\s+/g, ' ')
    .trim();
  const low = cleaned.toLowerCase();

  let unitMod = '';
  if (/\bcurah\s*1\s*kg\b/i.test(low)) unitMod = 'Curah 1kg';
  else if (/\b25\s*kg\s*\/\s*zak\b/i.test(low)) unitMod = '25kg/Zak';
  else if (/\b50\s*kg\s*\/\s*zak\b/i.test(low)) unitMod = '50kg/Zak';
  else if (/\bper[\s-]*kg\b|\b@kg\b|\b1\s*kg\b/i.test(low)) unitMod = 'per Kg';
  else if (/\bper[\s-]*(zak|sak)(\s*\/\s*dus)?\b|\b1\s*zak\b|\bperzak\b/i.test(low)) unitMod = 'per Zak';
  else if (/\bper[\s-]*coli\b/i.test(low)) unitMod = 'per Coli';
  else if (/\b@pack\s*5kg\b/i.test(low)) unitMod = '@Pack 5kg';
  else if (/\b@pack\b|\b1\s*pack\b|\becer\s*1pack\b/i.test(low)) unitMod = 'per Pack';
  else if (/\b@dus\b|\b1\s*dus\b|\bdus\b(?!.*(>|\d+-))/i.test(low) && !/\b(>|\d+-)\s*\d*\s*dus\b/i.test(low)) unitMod = 'per Dus';
  else if (/\bper[\s-]*meter\b|\b\/m\b|\b1\s*m\b|^meter$/i.test(low)) unitMod = 'per Meter';
  else if (/\b(1\s*rol|1roll|per\s*rol|^rol$)\b/i.test(low) && !/\b(>|\d+-)\s*\d*\s*rol\b/i.test(low)) unitMod = 'per Rol';
  else if (/\b1\s*bal\b/i.test(low)) unitMod = 'per Bal';
  else if (/\b1\s*unit\b|\bperunit\b|\bper\s*unit\b/i.test(low)) unitMod = 'per Unit';
  else if (/\b1\s*kotak\b/i.test(low)) unitMod = 'per Kotak';
  else if (/\b1\s*l\b/i.test(low)) unitMod = 'per Liter';
  else if (/\b(1\s*pcs?|satuan\s*pcs)\b/i.test(low)) unitMod = '1 Pcs';

  let qtyTier = '';
  const mMin = low.match(/\bmin\s*(\d+\s*(pcs|pc|zak|roll?)?)\b/i);
  const mRange = low.match(/(>?\s*\d+(?:\s*-\s*\d+)?\s*(?:dus|zak|coli|rol|pcs|pc|box|pack|krg|bal|unit|m)\b)/i);
  const mNumOnly = low.match(/^olshop\s*\/\s*(\d+)$/i);
  if (mMin) {
    qtyTier = `Min ${mMin[1].replace(/\s+/g, '')}`;
  } else if (mRange) {
    qtyTier = mRange[1].replace(/\s+/g, ' ').trim().replace(/\b(\w)/g, (m) => m.toUpperCase());
  } else if (mNumOnly) {
    qtyTier = `Min ${mNumOnly[1]}`;
  } else if (/\b>50\b/.test(low)) qtyTier = '>50';
  else if (/\b>10-49\b|\b10-49\b/.test(low)) qtyTier = '10-49';
  else if (/\b50-99\b/.test(low)) qtyTier = '50-99';
  else if (/\b>100\b/.test(low)) qtyTier = '>100';

  if (qtyTier && /^1\s*Pcs?$/i.test(qtyTier)) {
    qtyTier = '';
    if (!unitMod) unitMod = '1 Pcs';
  }

  let res = '';
  if (/\b(lama|awal|asli)\b/i.test(low)) {
    if (/\b(olshop|online)\b/i.test(low)) {
      if (/\bpromo\b/i.test(low)) res = 'Harga Lama Olshop (Promo)';
      else res = unitMod ? `Harga Lama Olshop (${unitMod})` : 'Harga Lama Olshop';
    } else {
      res = unitMod ? `Harga Lama (${unitMod})` : 'Harga Lama';
    }
  } else if (/\bhpp\b/i.test(low)) {
    res = 'HPP';
  } else if (/\bpromo\b/i.test(low) && /\b(olshop|online)\b/i.test(low)) {
    res = 'Olshop Promo';
  } else if (/^promo$/i.test(low) || /\bpromo\b/i.test(low)) {
    res = cleaned;
  } else if (/\b(olshop|online|semua online platform|laz|shopee|ttk|tt)\b/i.test(low)) {
    if (/\b(laz|tt|shop)\b/i.test(low) && !/online\s*shop/i.test(low)) {
      res = cleaned;
    } else if (qtyTier && unitMod && unitMod !== '1 Pcs') res = `Olshop ${qtyTier} (${unitMod})`;
    else if (qtyTier) res = `Olshop (${qtyTier})`;
    else if (unitMod) res = `Olshop (${unitMod})`;
    else res = 'Olshop';
  } else if (/\br1\b/i.test(low)) {
    if (qtyTier && unitMod) res = `R1 ${qtyTier} (${unitMod})`;
    else if (qtyTier) res = `R1 ${qtyTier}`;
    else if (unitMod) res = `R1 (${unitMod})`;
    else res = 'R1';
  } else if (/\br2\b/i.test(low)) {
    if (qtyTier && unitMod) res = `R2 ${qtyTier} (${unitMod})`;
    else if (qtyTier) res = `R2 ${qtyTier}`;
    else if (unitMod) res = `R2 (${unitMod})`;
    else res = 'R2';
  } else if (/\breseller\b/i.test(low)) {
    if (/\bonsite\b|\b1\s*zak\b/i.test(low)) {
      res = unitMod ? `Reseller 1 Zak (${unitMod})` : 'Reseller 1 Zak';
    } else if (qtyTier && unitMod) res = `Reseller ${qtyTier} (${unitMod})`;
    else if (qtyTier) res = `Reseller ${qtyTier}`;
    else if (unitMod) res = `Reseller (${unitMod})`;
    else res = 'Reseller';
  } else if (/\bgrosir\b/i.test(low)) {
    if (qtyTier) res = `Grosir ${qtyTier}`;
    else res = unitMod ? `Grosir (${unitMod})` : 'Grosir';
  } else if (/\bonsite\b/i.test(low)) {
    res = 'Onsite';
  } else if (/\b(offline|ecer|eceran|toko|retail)\b/i.test(low)) {
    if (/\b1\s*zak\b/i.test(low) && unitMod) res = `Offline 1 Zak (${unitMod})`;
    else if (qtyTier && unitMod) res = `Offline / Ecer ${qtyTier} (${unitMod})`;
    else if (qtyTier) res = `Offline / Ecer ${qtyTier}`;
    else if (unitMod && unitMod !== '1 Pcs') res = `Offline / Ecer (${unitMod})`;
    else res = 'Offline / Ecer';
  } else if (/\bharga\s*update\b/i.test(low)) {
    res = 'Harga Update';
  } else if (qtyTier && unitMod) {
    res = `${qtyTier} (${unitMod})`;
  } else if (qtyTier) {
    res = qtyTier;
  } else if (unitMod) {
    res = unitMod;
  } else {
    res = cleaned;
  }
  return res.replace(/\s+/g, ' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').trim();
}

function looksLikeBannerRow(rowSlice, nextRowsLookLikeHeader) {
  const nonEmpty = rowSlice.map((x) => x.trim()).filter(Boolean);
  if (nonEmpty.length === 0) return false;
  if (nextRowsLookLikeHeader) {
    const hasPrice = nonEmpty.some((x) => /^rp[\s.]*\d/i.test(x) || /^\d{1,3}([.,]\d{3})+$/.test(x));
    if (!hasPrice) return true;
  }
  const joined = nonEmpty.join(' ');
  if (/(- PRICE LIST OFFLINE -|KONFIDENSIAL|HARGA UPDATE|DAFTAR HARGA|Kemasan ZAK|Kemasan @|Kemasan 1Kg)/i.test(joined)) {
    return true;
  }
  return false;
}

const anomalies = [];
const rawRows = [];
const fileInventory = [];
const rawPriceColCounts = new Map();
const canonicalPriceColCounts = new Map();
const rawToCanonicalMap = new Map();

function addAnomaly(type, detail) {
  anomalies.push({ id: anomalies.length + 1, type, ...detail });
}

// Manually transcribed verified rows for the 2 image-only HTML files
const IMAGE_TRANSCRIPTIONS = {
  'Update Harga/2/13 Agust.html': {
    image: 'resources/cellImage_673588232_0.jpg',
    sectionTitle: 'GULLY HIDROPONIK - 12 Aug 26',
    updatePer: '2026-08-12',
    updatePerRaw: '12 Aug 26 (Transkrip Gambar)',
    rows: [
      { sku: '35000043', name: 'GULLY HIDROPONIK 4m', satuan: 'pcs', prices: { '>100': 'Rp 169.000', '50-99': 'Rp 177.500', '10-49': 'Rp 185.000', 'ECER OFFLINE': 'Rp 198.000', 'ONLINE': 'Rp 237.500' } },
      { sku: '35000049', name: 'GULLY HIDROPONIK 2m', satuan: 'pcs', prices: { '>100': 'Rp 85.000', '50-99': 'Rp 89.000', '10-49': 'Rp 92.500', 'ECER OFFLINE': 'Rp 99.000', 'ONLINE': 'Rp 119.500' } },
      { sku: '35000040', name: 'GULLY HIDROPONIK END CAP', satuan: 'pcs', prices: { '>100': 'Rp 4.750', '50-99': 'Rp 5.000', '10-49': 'Rp 5.250', 'ECER OFFLINE': 'Rp 5.500', 'ONLINE': 'Rp 8.500' } },
      { sku: '35000041', name: 'GULLY HIDROPONIK DRAIN', satuan: 'pcs', prices: { '>100': 'Rp 6.250', '50-99': 'Rp 6.500', '10-49': 'Rp 6.750', 'ECER OFFLINE': 'Rp 7.500', 'ONLINE': 'Rp 10.500' } },
      { sku: '35000050', name: 'GULLY HIDROPONIK JOINER', satuan: 'pcs', prices: { '>100': 'Rp 6.250', '50-99': 'Rp 6.500', '10-49': 'Rp 6.750', 'ECER OFFLINE': 'Rp 7.500', 'ONLINE': 'Rp 10.500' } },
    ],
  },
  'Update Harga/3/25 nov.html': {
    image: 'resources/image_173846235_0.jpg',
    sectionTitle: 'UPDATE HARGA PRODUK - 25/11/2026',
    updatePer: '2026-11-25',
    updatePerRaw: '25/11/2026 (Transkrip Gambar)',
    rows: [
      { sku: 'CBA00085', name: 'INSEKTISIDA CENTATIN 200 EC PEMBASMI ANEKA SERANGGA - 400 ML', satuan: 'pcs', prices: { 'GROSIR': 'Rp 47.250', 'RETAIL': 'Rp 50.000', 'ONLINE': 'Rp 68.500' } },
      { sku: 'CBA00099', name: 'Plastik Mulsa Belila Lebar 120 Cm Panjang 513 Meter - 1 Roll', satuan: 'roll', prices: { 'GROSIR': 'Rp 737.000', 'RETAIL': 'Rp 778.000', 'ONLINE': 'Rp 1.075.000' } },
    ],
  },
};

function recordRow(rowObj) {
  const canonicalPrices = {};
  const rawPrices = {};
  for (const [rawKey, formattedVal] of Object.entries(rowObj.prices)) {
    if (!formattedVal) continue;
    rawPrices[rawKey] = rowObj.rawPrices?.[rawKey] ?? formattedVal;
    rawPriceColCounts.set(rawKey, (rawPriceColCounts.get(rawKey) || 0) + 1);
    const canon = canonicalizePriceColumn(rawKey);
    rawToCanonicalMap.set(rawKey, canon);
    if (!canonicalPrices[canon]) {
      canonicalPrices[canon] = formattedVal;
      canonicalPriceColCounts.set(canon, (canonicalPriceColCounts.get(canon) || 0) + 1);
    }
  }
  rawRows.push({
    ...rowObj,
    prices: canonicalPrices,
    rawPrices,
  });
}

for (const subDir of UPDATE_DIRS) {
  const absDir = path.join(ROOT, 'Update Harga', subDir);
  const files = fs.readdirSync(absDir).filter((f) => f.endsWith('.html') && f !== 'DAFTAR ISI PL PRODUK.html').sort();

  for (const file of files) {
    const relPath = `Update Harga/${subDir}/${file}`;
    const html = fs.readFileSync(path.join(absDir, file), 'utf8');
    const imgs = [...html.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)].map((m) => m[1]);
    const { grid, metaGrid } = parseGrid(html);
    const filenameDate = parseDateToken(file, 2026);

    if (IMAGE_TRANSCRIPTIONS[relPath]) {
      const tr = IMAGE_TRANSCRIPTIONS[relPath];
      addAnomaly('IMAGE_TRANSCRIBED', {
        file: relPath,
        row: 0,
        sku: '',
        product: tr.sectionTitle,
        message: `File hanya berisi gambar (${tr.image}); ${tr.rows.length} baris berhasil ditranskrip secara manual.`,
      });
      tr.rows.forEach((item, idx) => {
        recordRow({
          sourceFile: relPath,
          folder: subDir,
          filenameDate: filenameDate ? filenameDate.iso : tr.updatePer,
          sectionTitle: tr.sectionTitle,
          rowIndex: idx + 1,
          skuLama: item.sku,
          skuLamaRaw: item.sku,
          skuBaru: '',
          namaProduk: item.name,
          satuan: item.satuan,
          updatePer: tr.updatePer,
          updatePerRaw: tr.updatePerRaw,
          updatePerAssumedYear: false,
          transcribedFromImage: true,
          prices: item.prices,
        });
      });
      fileInventory.push({ file: relPath, rowsExtracted: tr.rows.length, status: 'image_transcribed', imgs });
      continue;
    }

    if (imgs.length > 0) {
      addAnomaly('FILE_WITH_IMAGE', {
        file: relPath,
        row: 0,
        sku: '',
        product: '',
        message: `File mengandung gambar (${imgs.join(', ')}) selain tabel HTML.`,
      });
    }

    const nonEmptyLines = grid.map((r) => r.filter(Boolean)).filter((r) => r.length > 0);
    const isFreeText = nonEmptyLines.length > 0 && nonEmptyLines.every((r) => r.length === 1);
    if (isFreeText) {
      addAnomaly('FREETEXT_FORMAT', {
        file: relPath,
        row: 1,
        sku: '',
        product: nonEmptyLines.map((r) => r[0]).join(' | '),
        message: 'Format teks bebas (bukan tabel kolom terstruktur).',
      });
      let extracted = 0;
      if (file === '7 des.html') {
        const currentPrices = {};
        let channel = 'OLSHOP';
        for (const [line] of nonEmptyLines) {
          if (/olshop/i.test(line)) channel = 'OLSHOP';
          else if (/retail|ofline|offline/i.test(line)) channel = 'TOKO RETAIL/OFFLINE';
          const m = line.match(/SKU\s+(\w+)\s+(.+?)\s+(Rp\.?[\d.]+)/i);
          if (m) {
            const sku = m[1];
            const name = m[2].trim();
            const norm = normalizePriceValue(m[3].trim(), false);
            if (!currentPrices[sku]) currentPrices[sku] = { sku, name, prices: {}, rawPrices: {} };
            currentPrices[sku].prices[channel] = norm.formatted || m[3].trim();
            currentPrices[sku].rawPrices[channel] = m[3].trim();
          }
        }
        for (const item of Object.values(currentPrices)) {
          recordRow({
            sourceFile: relPath,
            folder: subDir,
            filenameDate: filenameDate ? filenameDate.iso : '',
            sectionTitle: 'Update Harga (Teks Bebas)',
            rowIndex: 1,
            skuLama: item.sku,
            skuLamaRaw: item.sku,
            skuBaru: '',
            namaProduk: item.name,
            satuan: '',
            updatePer: filenameDate ? filenameDate.iso : '',
            updatePerRaw: file.replace(/\.html$/i, ''),
            updatePerAssumedYear: filenameDate ? !filenameDate.hasExplicitYear : true,
            prices: item.prices,
            rawPrices: item.rawPrices,
          });
          extracted++;
        }
      } else if (file === '8 OKT.html') {
        const line0 = nonEmptyLines[0]?.[0] || '';
        const line1 = nonEmptyLines[1]?.[0] || '';
        const m = line0.match(/(\d{6,})\s+(.+)/);
        const norm = normalizePriceValue(line1, false);
        recordRow({
          sourceFile: relPath,
          folder: subDir,
          filenameDate: filenameDate ? filenameDate.iso : '',
          sectionTitle: 'Update Harga (Teks Bebas)',
          rowIndex: 1,
          skuLama: m ? m[1] : '',
          skuLamaRaw: m ? m[1] : '',
          skuBaru: '',
          namaProduk: m ? m[2].trim() : line0,
          satuan: 'pcs',
          updatePer: filenameDate ? filenameDate.iso : '',
          updatePerRaw: file.replace(/\.html$/i, ''),
          updatePerAssumedYear: true,
          prices: { 'ONLINE SHOP': norm.formatted || line1 },
          rawPrices: { 'ONLINE SHOP': line1 },
        });
        extracted = 1;
      } else if (file === '9 des.html') {
        const prod = nonEmptyLines[1]?.[0] || 'ROUNDUP 200ml';
        const prices = {};
        const rawPrices = {};
        for (const [line] of nonEmptyLines.slice(2)) {
          const m = line.match(/^-\s*(.+?)\s+(Rp\.?[\d.]+(?:\/\w+)?)$/i);
          if (m) {
            const k = m[1].trim().toUpperCase();
            const rawV = m[2].trim();
            const norm = normalizePriceValue(rawV.replace(/\/pcs$/i, ''), false);
            prices[k] = norm.formatted || rawV;
            rawPrices[k] = rawV;
          }
        }
        recordRow({
          sourceFile: relPath,
          folder: subDir,
          filenameDate: filenameDate ? filenameDate.iso : '',
          sectionTitle: 'Update Harga (Teks Bebas)',
          rowIndex: 1,
          skuLama: '',
          skuLamaRaw: '',
          skuBaru: '',
          namaProduk: prod,
          satuan: 'pcs',
          updatePer: filenameDate ? filenameDate.iso : '',
          updatePerRaw: file.replace(/\.html$/i, ''),
          updatePerAssumedYear: true,
          prices,
          rawPrices,
        });
        extracted = 1;
      }
      fileInventory.push({ file: relPath, rowsExtracted: extracted, status: 'freetext' });
      continue;
    }

    const headerRowSet = new Set();
    for (let r = 0; r < grid.length; r++) {
      if (findHeaderAnchorCols(grid[r]).length > 0 && isTableStartHeaderRow(grid[r])) {
        headerRowSet.add(r);
      }
    }

    let activeBlocks = [];
    let fileRowCount = 0;

    function findBannerContext(headerRowIdx, startCol, endCol) {
      const titles = [];
      let foundDate = null;
      for (let r = Math.max(0, headerRowIdx - 4); r < headerRowIdx; r++) {
        const slice = grid[r].slice(startCol, endCol + 1).map((x) => x.trim()).filter(Boolean);
        if (slice.length === 0) continue;
        if (/^\d+$/.test(slice[0]) && slice.some((x) => isLikelyPriceText(x))) break;
        const uniqueSlice = [...new Set(slice)];
        const joined = uniqueSlice.join(' ');
        const dt = parseDateToken(joined, filenameDate?.year ?? 2026);
        if (dt && !foundDate) foundDate = dt;
        titles.push(joined);
      }
      if (!foundDate) {
        for (let r = grid.length - 1; r >= Math.max(0, grid.length - 4); r--) {
          const slice = grid[r].slice(startCol, endCol + 1).map((x) => x.trim()).filter(Boolean);
          if (slice.length === 1) {
            const dt = parseDateToken(slice[0], filenameDate?.year ?? 2026);
            if (dt) {
              foundDate = dt;
              break;
            }
          }
        }
      }
      return { sectionTitle: titles.join(' | '), sectionDate: foundDate };
    }

    function rowLooksLikeDataOrNote(slice) {
      const ne = slice.map((x) => x.trim()).filter(Boolean);
      if (ne.length === 0) return true;
      if (ne.some((x) => isLikelyPriceText(x))) return true;
      if (ne.some((x) => /^\d{7,10}(?:-\w+)?$/.test(x))) return true;
      if (/^\d+$/.test((slice[0] || '').trim())) return true;
      if (ne.every((x) => isBannerOrNoiseSegment(x))) return true;
      return false;
    }

    for (let r = 0; r < grid.length; r++) {
      const row = grid[r];
      const anchors = findHeaderAnchorCols(row);
      const existingNonOverlappingToRun = [];

      if (anchors.length > 0 && isTableStartHeaderRow(row)) {
        const newBlocks = [];
        for (let i = 0; i < anchors.length; i++) {
          const startCol = anchors[i].col;
          const nextAnchorCol = i + 1 < anchors.length ? anchors[i + 1].col : row.length;
          const subRow = grid[r + 1];
          const topRow = r > 0 ? grid[r - 1] : null;

          // Determine true right boundary without crossing blank separator gaps into existing right-side blocks
          let endCol = startCol;
          for (let c = startCol; c < nextAnchorCol; c++) {
            const hasMain = Boolean((row[c] || '').trim());
            const hasSub = Boolean(subRow && (subRow[c] || '').trim() && !headerRowSet.has(r + 1));
            const hitsExistingRightBlock = activeBlocks.some(
              (oldB) => oldB.startCol > startCol && c >= oldB.startCol
            );
            if (hitsExistingRightBlock) break;

            if (hasMain || hasSub) {
              endCol = c;
            } else {
              // Blank cell in both main and sub headers: look ahead up to 2 cols for internal gaps (without crossing into existing right-side blocks)
              let hasInternalAhead = false;
              for (let look = 1; look <= 2 && c + look < nextAnchorCol; look++) {
                const hitsExisting = activeBlocks.some((oldB) => oldB.startCol > startCol && c + look >= oldB.startCol);
                if (hitsExisting) break;
                const lm = (row[c + look] || '').trim();
                const ls = subRow && !headerRowSet.has(r + 1) ? (subRow[c + look] || '').trim() : '';
                if (lm || ls) {
                  hasInternalAhead = true;
                  break;
                }
              }
              if (hasInternalAhead) {
                continue;
              }
              break;
            }
          }

          // Check subRow: ONLY treat as subHeader if it has distinct column sublabels, NOT a repeated banner like TUTUP PP
          let hasSubHeader = false;
          if (subRow && !headerRowSet.has(r + 1)) {
            const subSlice = subRow.slice(startCol, endCol + 1).map((x) => x.trim());
            const nonEmptySub = subSlice.filter(Boolean);
            const firstCellSub = subSlice[0];
            const uniqueSubCount = new Set(nonEmptySub).size;
            const looksLikeGroupBanner = uniqueSubCount === 1 && nonEmptySub.length >= 2;
            const looksLikeData =
              /^\d+$/.test(firstCellSub) ||
              nonEmptySub.some((x) => /^rp[\s.]*\d/i.test(x) || /^\d{1,3}([.,]\d{3})+$/.test(x) || /^\d{7,10}$/.test(x));
            if (nonEmptySub.length > 0 && !looksLikeData && !looksLikeGroupBanner) {
              hasSubHeader = true;
            }
          }

          const topSlice = topRow ? topRow.slice(startCol, endCol + 1) : [];
          const useTopRow = Boolean(topRow) && !rowLooksLikeDataOrNote(topSlice);

          // Include adjacent unlabelled trailing price columns (max +3 cols) before any next anchor/existing block
          const maxPossibleRight = Math.min(
            nextAnchorCol,
            ...activeBlocks.filter((b) => b.startCol > startCol).map((b) => b.startCol)
          );
          for (let offset = 1; offset <= 3 && endCol + 1 < maxPossibleRight; offset++) {
            const cand = endCol + 1;
            const hasTrailingPrice = [1, 2, 3].some((dr) => {
              const drRow = grid[r + (hasSubHeader ? 1 : 0) + dr];
              return drRow && isLikelyPriceText(drRow[cand]);
            });
            if (hasTrailingPrice && !(row[cand] || '').trim()) {
              endCol = cand;
            } else {
              break;
            }
          }

          const colHeaders = [];
          for (let c = startCol; c <= endCol; c++) {
            const top = useTopRow ? (topRow[c] || '').trim() : '';
            const main = (row[c] || '').trim();
            const sub = hasSubHeader ? (subRow[c] || '').trim() : '';
            const fullLabel = buildSectionLabel(top, main, sub) || (main ? main : `KOLOM_${c + 1}`);
            colHeaders.push({ col: c, top, main, sub, fullLabel });
          }

          const classified = classifyColumns(colHeaders);
          const banner = findBannerContext(r, startCol, endCol);

          // Detect if this block predominantly uses dot-thousands without "Rp" (like 15 des.html)
          let dotThousandsCount = 0;
          let rpCount = 0;
          for (let pr = r + 1; pr < Math.min(grid.length, r + 25); pr++) {
            for (const pc of classified.filter((c) => c.role === 'price')) {
              const v = (grid[pr][pc.col] || '').trim();
              if (/^\d{1,3}(\.\d{3})+$/.test(v)) dotThousandsCount++;
              if (/^rp/i.test(v)) rpCount++;
            }
          }

          let maxHeaderRowspan = 1;
          for (let c = startCol; c <= endCol; c++) {
            const rs = metaGrid[r]?.[c]?.rowspan || 1;
            if (rs > maxHeaderRowspan && rs <= 4) maxHeaderRowspan = rs;
          }

          newBlocks.push({
            startCol,
            endCol,
            columns: classified,
            sectionTitle: banner.sectionTitle,
            sectionDate: banner.sectionDate,
            headerEndRow: Math.max(r + (hasSubHeader ? 1 : 0), r + maxHeaderRowspan - 1),
            lastPrimaryName: '',
            lastSize: '',
            subGroupTitle: '',
            usesDotThousandsNoRp: dotThousandsCount >= 3 && rpCount === 0,
          });
        }

        // Preserve non-overlapping existing blocks AND allow them to still extract data on row `r`!
        const preserved = activeBlocks.filter((oldB) =>
          newBlocks.every((nb) => nb.endCol < oldB.startCol || nb.startCol > oldB.endCol)
        );
        for (const pb of preserved) {
          if (r > pb.headerEndRow) existingNonOverlappingToRun.push(pb);
        }

        activeBlocks = preserved.concat(newBlocks).sort((a, b) => a.startCol - b.startCol);
        if (existingNonOverlappingToRun.length === 0) continue;
      }

      if (activeBlocks.length === 0) continue;
      const blocksToProcess = existingNonOverlappingToRun.length > 0 ? existingNonOverlappingToRun : activeBlocks;
      const upcomingHeaderSoon = headerRowSet.has(r + 1) || headerRowSet.has(r + 2);

      for (const block of blocksToProcess) {
        if (r <= block.headerEndRow) continue;

        // Build effective slice resolving data-row rowspan continuations
        const effectiveRow = [...row];
        for (let c = block.startCol; c <= block.endCol; c++) {
          if (!effectiveRow[c] && metaGrid[r]?.[c]?.isRowspanCont && metaGrid[r][c].text) {
            effectiveRow[c] = metaGrid[r][c].text;
          }
        }

        const slice = effectiveRow.slice(block.startCol, block.endCol + 1);
        const rawSliceNonEmpty = row.slice(block.startCol, block.endCol + 1).map((x) => x.trim()).filter(Boolean);
        if (rawSliceNonEmpty.length === 0) continue;

        if (rawSliceNonEmpty.length === 1 && parseDateToken(rawSliceNonEmpty[0], 2026)) continue;
        if (looksLikeBannerRow(row.slice(block.startCol, block.endCol + 1), upcomingHeaderSoon)) continue;

        const uniqueNonEmpty = [...new Set(rawSliceNonEmpty)];
        if (uniqueNonEmpty.length === 1 && !/^rp[\s.]*\d/i.test(uniqueNonEmpty[0]) && !/^\d+$/.test(uniqueNonEmpty[0])) {
          block.subGroupTitle = uniqueNonEmpty[0];
          continue;
        }

        if (/^(harga\s+dapat\s+berubah|catatan|nb:|note|ket:|\*\s*sku|-\s*sku\s+yg)/i.test(uniqueNonEmpty[0])) continue;

        // Skip stray sub-header lines (e.g. >10 ROL | 5-10 ROL | ECER with zero numeric prices)
        const priceColsAll = block.columns.filter((c) => c.role === 'price' || c.role === 'unlabelled');
        const priceCellValues = priceColsAll.map((pc) => (effectiveRow[pc.col] || '').trim()).filter(Boolean);
        if (
          priceCellValues.length > 0 &&
          priceCellValues.every((v) => /^(>?\d+-\d+\s*\w*|>\d+\s*\w*|ecer|grosir|r1|r2|1\s*rol|per\s*meter|1\s*unit|harga)$/i.test(v))
        ) {
          continue;
        }

        const skuCol = block.columns.find((c) => c.role === 'sku');
        const nameCols = block.columns.filter((c) => c.role === 'name');
        const attrCols = block.columns.filter((c) => c.role === 'attr');
        const unitCol = block.columns.find((c) => c.role === 'unit');
        const kemasanCol = block.columns.find((c) => c.role === 'kemasan');
        const priceCols = priceColsAll;

        let rawSku = skuCol ? (effectiveRow[skuCol.col] || '').trim() : '';
        if (!rawSku && block.startCol > 0 && /bitogrow/i.test(block.columns[0]?.main || '')) {
          rawSku = (effectiveRow[block.startCol - 1] || '').trim();
        }

        let nameParts = [...new Set(nameCols.map((c) => (effectiveRow[c.col] || '').trim()).filter(Boolean))];
        const sizeCol = attrCols.find((c) => /^size$/i.test(c.main.trim()));
        if (sizeCol) {
          const sv = (effectiveRow[sizeCol.col] || '').trim();
          if (sv) block.lastSize = sv;
        }

        const attrParts = [...new Set(
          attrCols
            .map((c) => {
              let v = (effectiveRow[c.col] || '').trim();
              if (!v && c === sizeCol && block.lastSize) v = block.lastSize;
              return v;
            })
            .filter((v) => v && v !== '0' && v !== '-' && !/^all$/i.test(v))
        )];

        let carriedName = false;
        if (nameCols.length === 1 && nameParts.length === 0 && attrParts.length > 0 && block.lastPrimaryName) {
          nameParts = [block.lastPrimaryName];
          carriedName = true;
        } else if (nameParts.length > 0) {
          block.lastPrimaryName = nameParts[0];
        }

        const cleanSku = /^(-|0|\?+|n\/a)$/i.test(rawSku) ? '' : rawSku;

        const prices = {};
        const rawPrices = {};
        let hasAnyPriceValue = false;
        let onlyExcelDateSerial = true;
        const usedKeys = new Map();

        for (const pc of priceCols) {
          const rawVal = (effectiveRow[pc.col] || '').trim();
          if (!rawVal) continue;
          if (pc.role === 'unlabelled' && !isLikelyPriceText(rawVal)) continue;
          if (isBlankPrice(rawVal)) continue;

          const norm = normalizePriceValue(rawVal, block.usesDotThousandsNoRp);
          if (norm.suspect !== 'EXCEL_DATE_AS_PRICE') {
            onlyExcelDateSerial = false;
          }

          let key = normalizePriceKey(pc.fullLabel);
          if (usedKeys.has(key)) {
            const count = usedKeys.get(key) + 1;
            usedKeys.set(key, count);
            key = `${key} (${count})`;
          } else {
            usedKeys.set(key, 1);
          }

          prices[key] = norm.formatted || rawVal;
          rawPrices[key] = rawVal;
          hasAnyPriceValue = true;

          if (norm.fixType) {
            addAnomaly(norm.fixType, {
              file: relPath,
              row: r + 1,
              sku: cleanSku,
              product: nameParts.join(' '),
              message: `Kolom "${key}" diperbaiki otomatis dari "${rawVal}" -> "${norm.formatted}".`,
            });
          }
          if (norm.suspect) {
            addAnomaly('SUSPECT_PRICE', {
              file: relPath,
              row: r + 1,
              sku: cleanSku,
              product: nameParts.join(' '),
              message: `Kolom "${key}" bernilai "${rawVal}" (${norm.suspect}).`,
            });
          }
          if (key.startsWith('KOLOM_')) {
            addAnomaly('UNLABELLED_PRICE_COL', {
              file: relPath,
              row: r + 1,
              sku: cleanSku,
              product: nameParts.join(' '),
              message: `Harga "${rawVal}" berada di kolom tanpa header (${key}).`,
            });
          }
        }

        if (!rawSku && nameParts.length === 0 && attrParts.length === 0) {
          if (hasAnyPriceValue) {
            addAnomaly(onlyExcelDateSerial ? 'EXCEL_DATE_AS_PRICE' : 'FLOATING_PRICE_ROW', {
              file: relPath,
              row: r + 1,
              sku: '',
              product: '',
              message: `Baris memiliki nilai (${JSON.stringify(rawPrices)}) tanpa SKU atau Nama Produk.`,
            });
          }
          continue;
        }

        let namaProduk = [...nameParts, ...attrParts].join(' ').replace(/\s+/g, ' ').trim();
        if (nameParts.length === 0 && block.sectionTitle) {
          const prefix = block.sectionTitle.split('|')[0].replace(/\s*-\s*\d{1,2}.*$/, '').trim();
          if (prefix && !namaProduk.toLowerCase().includes(prefix.toLowerCase().split(' ')[0])) {
            namaProduk = `${prefix} — ${namaProduk}`;
          }
        }
        if (block.subGroupTitle && /^tutup\s+(pp|pet|aluminium)/i.test(block.subGroupTitle)) {
          namaProduk = `${namaProduk} [${block.subGroupTitle}]`;
        }
        if (nameCols.some((c) => /^librel$/i.test(c.main)) && !/librel/i.test(namaProduk)) {
          namaProduk = `LIBREL ${namaProduk}`;
        }
        if (nameCols.some((c) => /^bitogrow$/i.test(c.main)) && !/bitogrow/i.test(namaProduk)) {
          namaProduk = `BIOTOGROW ${namaProduk}`;
        }

        let satuan = unitCol ? (effectiveRow[unitCol.col] || '').trim() : '';
        if (!satuan && kemasanCol) satuan = (effectiveRow[kemasanCol.col] || '').trim();
        if (!satuan) {
          const packCol = block.columns.find((c) => /^(pack|kg|isi)$/i.test(c.main.trim()) && /^[a-zA-Z]+$/.test((effectiveRow[c.col] || '').trim()));
          if (packCol) satuan = (effectiveRow[packCol.col] || '').trim();
        }
        if (satuan === '0' || satuan === '-') satuan = '';

        const effectiveDate = block.sectionDate || filenameDate;
        const updatePer = effectiveDate ? effectiveDate.iso : '';
        const updatePerRaw = block.sectionDate ? block.sectionDate.raw : file.replace(/\.html$/i, '');

        if (!cleanSku) {
          addAnomaly('MISSING_SKU', {
            file: relPath,
            row: r + 1,
            sku: rawSku,
            product: namaProduk,
            message: rawSku ? `SKU bernilai "${rawSku}" (kosong/placeholder).` : 'Kolom SKU kosong atau tidak tersedia.',
          });
        } else if (/[;\/]|\?/.test(cleanSku)) {
          addAnomaly('MULTI_OR_SUSPECT_SKU', {
            file: relPath,
            row: r + 1,
            sku: cleanSku,
            product: namaProduk,
            message: `SKU mengandung pemisah atau tanda tanya: "${cleanSku}".`,
          });
        }

        if (nameParts.length === 0) {
          addAnomaly('INFERRED_PRODUCT_NAME', {
            file: relPath,
            row: r + 1,
            sku: cleanSku,
            product: namaProduk,
            message: `Tidak ada kolom Nama Produk tunggal; digabung dari judul & atribut: "${namaProduk}".`,
          });
        } else if (carriedName) {
          addAnomaly('CARRIED_FORWARD_NAME', {
            file: relPath,
            row: r + 1,
            sku: cleanSku,
            product: namaProduk,
            message: `Nama produk kosong di baris ini, diteruskan dari baris atas (${block.lastPrimaryName}).`,
          });
        }

        if (block.sectionDate && filenameDate && block.sectionDate.iso !== filenameDate.iso) {
          if (!block._dateMismatchLogged) {
            block._dateMismatchLogged = true;
            addAnomaly('DATE_MISMATCH', {
              file: relPath,
              row: r + 1,
              sku: '',
              product: block.sectionTitle || block.subGroupTitle || '',
              message: `Tanggal di dalam sheet (${block.sectionDate.iso} / "${block.sectionDate.raw}") berbeda dengan nama file (${filenameDate.iso}).`,
            });
          }
        }

        recordRow({
          sourceFile: relPath,
          folder: subDir,
          filenameDate: filenameDate ? filenameDate.iso : '',
          sectionTitle: [block.sectionTitle, block.subGroupTitle].filter(Boolean).join(' — '),
          rowIndex: r + 1,
          skuLama: cleanSku,
          skuLamaRaw: rawSku,
          skuBaru: '',
          namaProduk,
          satuan,
          updatePer,
          updatePerRaw,
          updatePerAssumedYear: effectiveDate ? !effectiveDate.hasExplicitYear : true,
          prices,
          rawPrices,
        });
        fileRowCount++;
      }
    }

    fileInventory.push({ file: relPath, rowsExtracted: fileRowCount, status: fileRowCount > 0 ? 'ok' : 'empty' });
  }
}

// Group & resolve latest updated item per SKU Lama (or Nama Produk + Satuan when SKU absent)
const grouped = new Map();
for (const row of rawRows) {
  const key = row.skuLama
    ? `SKU:${row.skuLama.toUpperCase()}`
    : `NAME:${row.namaProduk.toUpperCase()}|${row.satuan.toUpperCase()}`;
  if (!grouped.has(key)) grouped.set(key, []);
  grouped.get(key).push(row);
}

const latestItems = [];
for (const [, list] of grouped.entries()) {
  const sorted = [...list].sort((a, b) => {
    const d1 = (b.updatePer || '').localeCompare(a.updatePer || '');
    if (d1 !== 0) return d1;
    const d2 = (b.filenameDate || '').localeCompare(a.filenameDate || '');
    if (d2 !== 0) return d2;
    const f = Number(b.folder) - Number(a.folder);
    if (f !== 0) return f;
    return (b.rowIndex || 0) - (a.rowIndex || 0);
  });

  const newestDate = sorted[0].updatePer;
  const atNewestDate = sorted.filter((x) => x.updatePer === newestDate);

  if (atNewestDate.length > 1) {
    const sigs = new Set(atNewestDate.map((x) => JSON.stringify(x.prices)));
    if (sigs.size > 1) {
      addAnomaly('SAME_DATE_PRICE_CONFLICT', {
        file: [...new Set(atNewestDate.map((x) => x.sourceFile))].join(' vs '),
        row: atNewestDate[0].rowIndex,
        sku: atNewestDate[0].skuLama,
        product: atNewestDate[0].namaProduk,
        message: `Muncul ${atNewestDate.length}x pada tanggal terupdate sama (${newestDate}) dengan harga berbeda; diprioritaskan dari ${sorted[0].sourceFile}.`,
      });
    }
  }

  const mergedPrices = {};
  for (const entry of atNewestDate) {
    for (const [k, v] of Object.entries(entry.prices)) {
      if (!mergedPrices[k] && v) {
        mergedPrices[k] = v;
      }
    }
  }

  latestItems.push({
    skuLama: sorted[0].skuLama,
    skuBaru: '',
    namaProduk: sorted[0].namaProduk,
    satuan: sorted[0].satuan,
    updatePer: newestDate,
    updatePerRaw: sorted[0].updatePerRaw,
    sourceFile: sorted[0].sourceFile,
    occurrences: list.length,
    prices: mergedPrices,
  });
}

latestItems.sort((a, b) => {
  const d = (b.updatePer || '').localeCompare(a.updatePer || '');
  if (d !== 0) return d;
  return (a.namaProduk || '').localeCompare(b.namaProduk || '', 'id');
});

const priceColumns = [...canonicalPriceColCounts.entries()]
  .map(([name, count]) => ({ name, count }))
  .sort((a, b) => b.count - a.count);

const priceColumnMapping = [...rawPriceColCounts.entries()]
  .map(([rawName, count]) => ({
    rawName,
    canonicalName: rawToCanonicalMap.get(rawName) || rawName,
    count,
  }))
  .sort((a, b) => b.count - a.count);

const anomalySummary = {};
for (const a of anomalies) {
  anomalySummary[a.type] = (anomalySummary[a.type] || 0) + 1;
}

// === NORMALISASI TAHAP 1: R1 (Reseller Bottom), R2 (Reseller Tertinggi), Ecer (Offline/Ecer), Online (Olshop Tertinggi) ===
function parseRpForStage1(str) {
  if (!str) return null;
  const s = String(str).trim();
  if (!s || s === '-' || /^rp[\s.]*-?$/i.test(s)) return null;
  const m4 = s.match(/^rp\.?\s*(\d{1,3}),(\d{4})(?:\.00)?$/i);
  if (m4) return Number(m4[1] + m4[2]);
  let b = s.replace(/^rp\.?\s*/i, '').trim();
  if (/^\d{1,3}(\.\d{3})+,00$/.test(b)) b = b.replace(/,00$/, '').replace(/\./g, '');
  else if (/^\d{1,3}(,\d{3})+\.00$/.test(b)) b = b.replace(/\.00$/, '').replace(/,/g, '');
  else if (/^\d+,00$/.test(b)) b = b.replace(/,00$/, '');
  else if (/^\d+,\d{1,2}$/.test(b)) b = b.replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(b)) b = b.replace(/\./g, '');
  else if (/^\d{1,3}(,\d{3})+$/.test(b)) b = b.replace(/,/g, '');
  else if (/^\d+$/.test(b)) { /* digits */ }
  else if (/^\d+\.\d{2}$/.test(b)) return Number(b);
  else return null;
  const n = Number(b);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function classifyColBucket(col) {
  const low = col.toLowerCase();
  if (/^(harga\s*lama|hpp\b)/.test(low)) return null;
  if (/^harga\s*tanpa\s*header/i.test(low)) return null;

  let unitGroup = 'unit';
  if (/\b(per\s*coli|per\s*zak|25kg\/zak|50kg\/zak|per\s*bal)\b/i.test(low)) unitGroup = 'zak';
  else if (/\b(per\s*dus)\b/i.test(low)) unitGroup = 'dus';
  else if (/\b(per\s*kg|curah\s*1kg)\b/i.test(low)) unitGroup = 'kg';
  else if (/\b(per\s*meter)\b/i.test(low)) unitGroup = 'meter';
  else if (/\b(per\s*rol|rol\b|roll\b)/i.test(low)) unitGroup = 'rol';

  const isBundle =
    /\bmin\s*(?:[2-9]|\d{2,})\s*(?:pcs|zak|roll)?\b/i.test(low) ||
    /^olshop\s*\(min\s*(?:10|100|150|300|1000|10000)\)$/i.test(low);

  if (/^(olshop|online|semua online)/i.test(low)) {
    return { bucket: 'online', unitGroup, isBundle, col };
  }
  if (/^(offline|ecer|promo\s*ecer|harga\s*per\s*ball)/i.test(low)) {
    if (/(>|\b\d+-\d+\s*(rol|pcs|dus|zak|bal)\b|\b5\s*rol\b|\b51-100\b)/i.test(low)) {
      return { bucket: 'reseller', unitGroup, isBundle: false, col, explicitR2: false };
    }
    return { bucket: 'ecer', unitGroup, isBundle: false, col };
  }
  if (/^(r1|r2|reseller|grosir|onsite|rsl\s*\/|>|1-4|2-4|5-10|25-50|2-9|5-49|min\s*5|min\s*25|min\s*15|harga\s*[12]$)/i.test(low)) {
    return { bucket: 'reseller', unitGroup, isBundle: false, col, explicitR2: /^(r2\b|harga\s*2$)/i.test(low) };
  }
  if (/^(25kg\/zak|50kg\/zak|1\s*rol|per\s*dus|per\s*rol)$/i.test(low)) {
    return { bucket: 'reseller', unitGroup, isBundle: false, col, explicitR2: false };
  }
  if (/^harga\s*update$/i.test(low)) {
    return { bucket: 'ecer', unitGroup, isBundle: false, col };
  }
  return null;
}

function normalizeRowToStage1(row) {
  const cands = [];
  for (const [col, val] of Object.entries(row.prices || {})) {
    const num = parseRpForStage1(val);
    if (num === null) continue;
    const info = classifyColBucket(col);
    if (!info) continue;
    cands.push({ ...info, num });
  }

  let onlineCands = cands.filter((c) => c.bucket === 'online');
  const nonBundleOnline = onlineCands.filter((c) => !c.isBundle);
  if (nonBundleOnline.length > 0) onlineCands = nonBundleOnline;

  let resCands = cands.filter((c) => c.bucket === 'reseller');
  let ecerCands = cands.filter((c) => c.bucket === 'ecer');

  const hasZak = cands.some((c) => c.unitGroup === 'zak');
  const hasKg = cands.some((c) => c.unitGroup === 'kg');
  if (hasZak && hasKg) {
    const onlineHasZak = onlineCands.some((c) => c.unitGroup === 'zak');
    const ecerHasZak = ecerCands.some((c) => c.unitGroup === 'zak');
    const target = onlineHasZak && ecerHasZak ? 'zak' : onlineCands.some((c) => c.unitGroup === 'kg') ? 'kg' : null;
    if (target) {
      const keepTarget = (arr) => {
        const sub = arr.filter((c) => c.unitGroup === target);
        return sub.length ? sub : arr;
      };
      onlineCands = keepTarget(onlineCands);
      resCands = keepTarget(resCands);
      ecerCands = keepTarget(ecerCands);
    }
  } else if (hasZak && onlineCands.some((c) => c.unitGroup === 'zak') && resCands.some((c) => c.unitGroup === 'zak')) {
    const zakRes = resCands.filter((c) => c.unitGroup === 'zak');
    if (zakRes.length) resCands = zakRes;
  }

  const hasRol = cands.some((c) => c.unitGroup === 'rol');
  const hasMeter = cands.some((c) => c.unitGroup === 'meter');
  if (hasRol && hasMeter) {
    const keepNonMeter = (arr) => {
      const sub = arr.filter((c) => c.unitGroup !== 'meter');
      return sub.length ? sub : arr;
    };
    onlineCands = keepNonMeter(onlineCands);
    resCands = keepNonMeter(resCands);
    ecerCands = keepNonMeter(ecerCands);
  }

  const onlineMax = onlineCands.length ? Math.max(...onlineCands.map((c) => c.num)) : null;
  const ecerMax = ecerCands.length ? Math.max(...ecerCands.map((c) => c.num)) : null;

  const cap = ecerMax || onlineMax;
  if (cap) {
    if (resCands.some((c) => c.num <= cap * 1.5)) {
      resCands = resCands.filter((c) => c.num <= cap * 2.5 || c.unitGroup !== 'dus');
    }
    if (resCands.some((c) => c.num >= cap / 5 && c.num <= cap * 2)) {
      resCands = resCands.filter((c) => c.num >= cap / 8);
    }
  }

  let r1 = null;
  let r2 = null;
  if (resCands.length === 1) {
    if (resCands[0].explicitR2) r2 = resCands[0].num;
    else r1 = resCands[0].num;
  } else if (resCands.length >= 2) {
    const nums = resCands.map((c) => c.num);
    r1 = Math.min(...nums);
    r2 = Math.max(...nums);
  }

  return {
    skuLama: row.skuLama || '',
    skuBaru: '',
    namaProduk: row.namaProduk || '',
    satuan: row.satuan || '',
    updatePer: row.updatePer || row.updatePerRaw || '',
    sourceFile: row.sourceFile || '',
    folder: row.folder || '',
    rowIndex: row.rowIndex || 0,
    r1: r1 !== null ? formatRp(r1) : '',
    r2: r2 !== null ? formatRp(r2) : '',
    ecer: ecerMax !== null ? formatRp(ecerMax) : '',
    online: onlineMax !== null ? formatRp(onlineMax) : '',
  };
}

const stage1Raw = rawRows.map(normalizeRowToStage1);
const stage1Latest = latestItems.map(normalizeRowToStage1);

// === NORMALISASI TAHAP 2: Komparasi dengan Master Barang Accurate/Barang & Jasa.html ===
function parseMasterAccurate() {
  const masterPath = path.join(ROOT, 'Master Barang Accurate', 'Barang & Jasa.html');
  if (!fs.existsSync(masterPath)) return [];
  const html = fs.readFileSync(masterPath, 'utf8');
  const trs = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  const decode = (s) =>
    s
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const items = [];
  for (const tr of trs) {
    const tds = [...tr[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => decode(m[1]));
    if (tds.length >= 6 && tds[0] !== 'No.' && tds[2]) {
      items.push({
        no: tds[0],
        kategori: tds[1],
        kode: tds[2],
        nama: tds[3],
        jenis: tds[4],
        satuan: tds[5],
      });
    }
  }
  return items;
}

const S2_STOP = new Set([
  'dan', 'atau', 'untuk', 'yang', 'di', 'ke', 'dari', 'per', 'isi', 'uk', 'ukuran', 'tanpa', 'dengan', 'plus', 'new', 'ori', 'original',
  'repack', 'repacking', 'kemasan', 'harga', 'daftar', 'produk', 'update', 'promo', 'bonus', 'free', 'gratis', 'inc', 'incl', 'include',
  'dalam', 'warna', 'random', 'serbaguna', 'tanaman', 'pertanian', 'hidroponik', 'pembasmi', 'hama', 'gulma', 'jamur', 'serangga', 'penyakit',
  'alat', 'ukur', 'air', 'buah', 'daun', 'bunga', 'sayuran', 'ikan', 'kucing', 'hewan', 'pakan', 'pupuk', 'insektisida', 'fungisida',
  'herbisida', 'pestisida', 'zpt', 'zat', 'pengatur', 'tumbuh', 'bahan', 'aktif', 'satuan', 'pcs', 'pc', 'btl', 'botol', 'pack', 'pak',
  'set', 'unit', 'kg', 'gr', 'g', 'ml', 'l', 'ltr', 'liter', 'lt', 'cm', 'mm', 'mtr', 'm', 'meter', 'roll', 'rol', 'dus', 'krg', 'karung',
  'zak', 'ball', 'bal', 'ikat', 'ikt', 'tbl', 'tebal', 'lebar', 'panjang', 'tinggi', 'diameter', 'lubang', 'cap', 'merek', 'merk', 'by',
  'revisi', 'oke', 'konversi', 'hapus', 'pt', 'cv', 'tani', 'netafarm', 'pabrik', 'sampai', 'akar', 'liar', 'rumput', 'pe', 'hdpe', 'plastik',
  'jaring', 'kain', 'kantong', 'pot', 'tanah', 'media', 'tanam', 'filter', 'tdk', 'jual', 'type', 'tipe', 'no', 'anti', 'obat', 'super',
  'benih', 'biji', 'bibit',
]);

const S2_GENERIC_NOUNS = new Set([
  'meroke', 'mutiara', 'kebomas', 'pak', 'cba', 'belila', 'mulsa', 'paranet', 'walet', 'beringin', 'coolnet', 'swallow', 'arwana', 'netpot',
  'botol', 'toples', 'polybag', 'polibag', 'tray', 'semai', 'rockwool', 'sprayer', 'elektrik', 'manual', 'handsprayer', 'patimura',
  'selang', 'sambungan', 'konektor', 'nepel', 'kran', 'valve', 'drip', 'em4', 'flanel', 'acrylic', 'felt', 'gembor', 'misty', 'asena',
  'cannon', 'qne', 'clay', 'ball', 'leca', 'hydroton', 'kale', 'taro', 'cimory', 'agro', 'tutup', 'pipa', 'gully', 'mikro', 'npk', 'kno3',
  'impraboard', 'tempat', 'minum', 'ayam', 'unggas', 'planter', 'bag', 'easy', 'grow', 'logo', 'standar', 'standard',
]);

const S2_BRANDS = [
  'meroke', 'petrokimia', 'kebomas', 'kujang', 'nitrea', 'yara', 'yaramila', 'yaraliva', 'yaratera', 'pak tani', 'patimura',
  'hercules', 'coolnet', 'swallow', 'arwana', 'walet', 'beringin', 'bayer', 'syngenta', 'basf', 'nufarm', 'cba',
  'dgw', 'cap kapal', 'begrow', 'speland', 'cultilene', 'prayon', 'hortipray', 'mahkota',
];
const S2_COLORS = ['hitam', 'putih', 'biru', 'hijau', 'merah', 'kuning', 'pink', 'coklat', 'bening', 'transparan', 'orange', 'oranye', 'abu', 'silver', 'gold', 'ungu', 'polos', 'clear'];
const S2_ACCESSORIES = [
  'pemotong', 'pelubang', 'gergaji', 'tutup', 'leher', 'battery', 'baterai', 'charger', 'pump', 'pompa', 'selang',
  'spraygun', 'sabuk', 'nozzle', 'konektor', 'sambungan', 'adapter', 'kran', 'knee', 'tee', 'endcap', 'joiner', 'drain',
  'penjepit', 'alas', 'potongan', 'sampler', 'drilling', 'skrew', 'screw', 'channel', 'baut', 'wiggle',
];

function s2NormText(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/\brp(?=\d)/g, '')
    .replace(/(\d+)\s*\/\s*(\d+)\s*(?:inch|inc|")/gi, (_, a, b) => `${Number(a) / Number(b)}inch `)
    .replace(/(\d+(?:\.\d+)?)\s*"/g, '$1inch ')
    .replace(/\bprima\s*feed\s*(?:pf\s*)?(\d{3,4})\b/gi, 'prima feed pf$1')
    .replace(/\bp\.\s*(\d{3,4})\b/g, 'p$1')
    .replace(/\bp\s+(\d{3,4})\b/g, 'p$1')
    .replace(/\b(tbl|tebal|t)\s*(\d{2,3})(?:\s*(?:mc|micron|mikron))?\b/g, 'tbl$2')
    .replace(/\b(tipe|type)\s*(\d+(?:\.\d+)?)\b/g, 'tipe$2')
    .replace(/(\d+(?:\.\d+)?)\s*(sl|ec|sc|wp|sp|wg|wdg|ew)\b/g, '$1$2')
    .replace(/[^a-z0-9.+%]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function s2ExtractFeatures(nama, satuan, sku) {
  const full = `${nama || ''} ${satuan || ''}`;
  const skuUp = String(sku || '').trim().toUpperCase().replace(/\s*-\s*/g, '-');
  const norm = s2NormText(full);

  const isGranuleChem = /\b(furadan|curater|nemacur|regen|marshall|karate)\b/i.test(norm);
  const weightsG = new Set();
  for (const m of norm.matchAll(/\b(\d+(?:\.\d+)?)\s*(kg|kilo|gr|gram|g)(?![a-z])/g)) {
    const val = parseFloat(m[1]);
    if (!val || val > 10000) continue;
    if (isGranuleChem && val === 3 && m[2].startsWith('g')) continue;
    const g = m[2].startsWith('k') ? Math.round(val * 1000) : Math.round(val);
    if (g > 0) weightsG.add(g);
  }

  const volsMl = new Set();
  for (const m of norm.matchAll(/\b(\d+(?:\.\d+)?)\s*(liter|ltr|lt|l|ml|cc)(?![a-z])/g)) {
    const idx = m.index || 0;
    if (idx > 0 && /gr\s*$/.test(norm.slice(Math.max(0, idx - 6), idx))) continue;
    const val = parseFloat(m[1]);
    if (!val || val > 10000) continue;
    const ml = m[2].startsWith('l') ? Math.round(val * 1000) : Math.round(val);
    if (ml > 0) volsMl.add(ml);
  }

  const pcts = new Set([...norm.matchAll(/\b(\d+(?:\.\d+)?)\s*%/g)].map((m) => m[1]));
  const wxL = new Set();
  for (const m of norm.matchAll(/\b(?:\d{3}\s*x\s*)?(\d+(?:\.\d+)?\s*(?:cm|mm|m)?\s*x\s*\d+(?:\.\d+)?\s*(?:cm|mm|m)?(?:\s*x\s*\d+(?:\.\d+)?\s*(?:cm|mm|m)?)?)\b/g)) {
    wxL.add(m[1].replace(/\s+/g, '').replace(/(?:cm|mm|m)(?=x|\s|$)/g, ''));
  }
  const cmMmInch = new Set();
  for (const m of norm.matchAll(/\b(\d+(?:\.\d+)?)\s*(cm|mm|inch|inc)\b/g)) {
    cmMmInch.add(m[1] + (m[2].startsWith('inc') ? 'inch' : m[2]));
  }
  const meters = new Set();
  for (const m of norm.matchAll(/\b(\d+(?:\.\d+)?)\s*(meter|mtr|m)\b/g)) {
    meters.add(m[1] + 'm');
  }
  const pCodes = new Set([...norm.matchAll(/\bp(\d{3,4})\b/g)].map((m) => 'p' + m[1]));
  const pfCodes = new Set([...norm.matchAll(/\bpf(\d{3,4})\b/g)].map((m) => 'pf' + m[1]));
  const tbls = new Set([...norm.matchAll(/\btbl(\d{2,3})\b/g)].map((m) => m[1]));
  const tipes = new Set([...norm.matchAll(/\btipe(\d+(?:\.\d+)?)\b/g)].map((m) => m[1]));
  const formulas = new Set([...norm.matchAll(/\b(\d+(?:\.\d+)?(?:sl|ec|sc|wp|sp|wg|wdg|ew))\b/g)].map((m) => m[1]));
  const brands = new Set(S2_BRANDS.filter((b) => new RegExp(`\\b${b}\\b`).test(norm)));

  const packQtys = new Set();
  for (const m of norm.matchAll(/\b(\d+)\s*(pcs|pc|btl|botol|sch|sachet|ekor|lubang|lbg|cubes?)\b/g)) {
    const q = Number(m[1]);
    if (q > 1) packQtys.add(q);
  }
  const skuQtyMatch = skuUp.match(/-(\d{1,4})(?:[A-Z]|$|\()/);
  if (skuQtyMatch && !skuUp.includes('KG') && !skuUp.includes('1M')) {
    const q = Number(skuQtyMatch[1]);
    if (q > 1 && q <= 2000) packQtys.add(q);
  }

  let unitMode = 'single';
  const satLow = (satuan || '').toLowerCase();
  if (/-(R|ROLL)$/.test(skuUp) || /\b(rol|roll)\b/.test(satLow) || /\broll?\b/.test(norm)) {
    if (!/-(1M|1MTR|MTR|01)$/.test(skuUp) && !/\bmtr\b/.test(satLow)) unitMode = 'roll';
  }
  if (/-(1M|1MTR|MTR|01)$/.test(skuUp) || /\b(mtr|meter)\b/.test(satLow)) unitMode = 'mtr';
  else if (/-(D|DUS|15BT)$/.test(skuUp) || /\b(dus|kardus)\b/.test(satLow) || /\b(1\s*dus|kardus|per\s*dus)\b/.test(norm)) unitMode = 'dus';
  else if (/-(KRG|ZAK)$/.test(skuUp) || /\b(krg|karung|zak)\b/.test(satLow) || /\b(karung|per\s*zak)\b/.test(norm)) unitMode = 'zak';
  else if (packQtys.size > 0) {
    const maxQ = Math.max(...packQtys);
    if (maxQ >= 5) unitMode = 'bundle_' + maxQ;
  } else if (/-(BL|BALL)$/.test(skuUp) || /\b(ball|per\s*ball)\b/.test(norm)) unitMode = 'bundle_1000';
  else if (/-(IKAT|IKT)$/.test(skuUp) || /\b(ikat|ikt)\b/.test(satLow) || /\b1\s*ikat\b/.test(norm)) unitMode = 'ikat';

  const colors = new Set();
  const words = new Set();
  const distinctive = new Set();
  const isSpecTok = (w) =>
    /^\d+(?:\.\d+)?$/.test(w) ||
    /^\d+(?:\.\d+)?(?:kg|kilo|gr|gram|g|liter|ltr|lt|l|ml|cc|cm|mm|inch|inc|meter|mtr|m|mc|micron|%)$/.test(w) ||
    /^\d+(?:\.\d+)?x\d+/.test(w);

  for (let w of norm.split(' ')) {
    w = w.replace(/^\.+|\.+$/g, '');
    if (!w || S2_STOP.has(w) || isSpecTok(w)) continue;
    if (S2_COLORS.includes(w)) {
      colors.add(w === 'oranye' ? 'orange' : w === 'transparan' || w === 'clear' ? 'bening' : w);
    } else if (w.length >= 2) {
      words.add(w);
      if (!S2_GENERIC_NOUNS.has(w)) distinctive.add(w);
    }
  }
  const acc = new Set([...words].filter((w) => S2_ACCESSORIES.includes(w)));
  const hasUnsizedLiter =
    volsMl.size === 0 &&
    (/\bliter\b/i.test(satLow) || /\b(liter|ltr)\b/.test(norm)) &&
    /\b(?:liter|ltr)?\s*(?:1|4|10|20|25|40|50|60)\b/i.test(nama || '');
  return {
    weightsG,
    volsMl,
    pcts,
    wxL,
    cmMmInch,
    meters,
    pCodes,
    pfCodes,
    tbls,
    tipes,
    formulas,
    brands,
    packQtys,
    unitMode,
    colors,
    words,
    distinctive,
    acc,
    skuUp,
    hasUnsizedLiter,
  };
}

function s2SetsOverlap(a, b) {
  for (const x of a) if (b.has(x)) return true;
  return false;
}
function s2SetsConflict(a, b) {
  if (a.size === 0 || b.size === 0) return false;
  return !s2SetsOverlap(a, b);
}
function s2MaxConflict(a, b) {
  if (a.size === 0 || b.size === 0) return false;
  return Math.max(...a) !== Math.max(...b);
}
function s2IsCompatible(f1, f2) {
  if (s2MaxConflict(f1.weightsG, f2.weightsG)) return false;
  if (s2MaxConflict(f1.volsMl, f2.volsMl)) return false;
  if (s2SetsConflict(f1.pcts, f2.pcts)) return false;
  if (s2SetsConflict(f1.wxL, f2.wxL)) return false;
  if (s2SetsConflict(f1.cmMmInch, f2.cmMmInch)) return false;
  if (s2SetsConflict(f1.meters, f2.meters)) return false;
  if (s2SetsConflict(f1.pCodes, f2.pCodes)) return false;
  if (s2SetsConflict(f1.pfCodes, f2.pfCodes)) return false;
  if (s2SetsConflict(f1.tbls, f2.tbls)) return false;
  if (s2SetsConflict(f1.tipes, f2.tipes)) return false;
  if (s2SetsConflict(f1.formulas, f2.formulas)) return false;
  if (s2SetsConflict(f1.brands, f2.brands)) return false;
  if (s2SetsConflict(f1.colors, f2.colors)) return false;
  if ((f1.acc.size > 0) !== (f2.acc.size > 0)) return false;
  if (f1.acc.size > 0 && !s2SetsOverlap(f1.acc, f2.acc)) return false;
  return true;
}

const masterItems = parseMasterAccurate().map((m) => ({
  ...m,
  feat: s2ExtractFeatures(m.nama, m.satuan, m.kode),
}));
const masterByKode = new Map(masterItems.map((m) => [m.kode.toUpperCase(), m]));
const masterByNormKode = new Map(masterItems.map((m) => [m.kode.toUpperCase().replace(/\s*-\s*/g, '-'), m]));
const masterByBase = new Map();
for (const m of masterItems) {
  const base = m.kode.toUpperCase().split(/[-(\s]/)[0];
  if (!masterByBase.has(base)) masterByBase.set(base, []);
  masterByBase.get(base).push(m);
}

function matchStage1RowToMaster(row) {
  const skuRaw = (row.skuLama || '').trim();
  const skuUp = skuRaw.toUpperCase();
  const skuNorm = skuUp.replace(/\s*-\s*/g, '-');

  let matched = null;
  let matchType = 'unmatched';

  if (skuUp && masterByKode.has(skuUp)) {
    matched = masterByKode.get(skuUp);
    matchType = 'exact-sku';
  } else if (skuNorm && masterByNormKode.has(skuNorm)) {
    matched = masterByNormKode.get(skuNorm);
    matchType = 'sku-dash-norm';
  } else {
    const f1 = s2ExtractFeatures(row.namaProduk, row.satuan, row.skuLama);

    if (skuNorm) {
      const base = skuNorm.split(/[-(\s]/)[0];
      const siblings = masterByBase.get(base);
      if (siblings && siblings.length) {
        const scored = [];
        for (const m of siblings) {
          if (/REVISI HAPUS/i.test(m.kode)) continue;
          if (!s2IsCompatible(f1, m.feat)) continue;
          if (f1.unitMode !== m.feat.unitMode) {
            const satM = (m.satuan || '').toLowerCase();
            if (f1.unitMode === 'mtr' && (satM === 'mtr' || m.feat.unitMode === 'mtr')) { /* ok */ }
            else if (f1.unitMode === 'single' && m.feat.unitMode === 'single') { /* ok */ }
            else continue;
          }
          let sc = 10;
          if (/REVISI/i.test(m.kode)) sc -= 5;
          if (m.jenis === 'INV') sc += 1;
          scored.push({ m, sc });
        }
        scored.sort((a, b) => b.sc - a.sc);
        if (scored.length) {
          matched = scored[0].m;
          matchType = 'sku-base-variant';
        }
      }
    }

    if (!matched) {
      let best = null;
      let bestScore = 0;
      const isServiceRow = /\b(jasa|bibit\s*ikan)\b/i.test(row.namaProduk || '');
      for (const m of masterItems) {
        if (/REVISI HAPUS/i.test(m.kode)) continue;
        if (m.jenis === 'SVC' && !isServiceRow) continue;
        if (!s2IsCompatible(f1, m.feat)) continue;
        if (f1.hasUnsizedLiter && m.feat.volsMl.size > 0) continue;
        if (f1.unitMode !== m.feat.unitMode) {
          const satM = (m.satuan || '').toLowerCase();
          if (f1.unitMode === 'mtr' && satM === 'mtr') { /* ok */ }
          else continue;
        }

        let wordOverlap = 0;
        for (const w of f1.words) if (m.feat.words.has(w)) wordOverlap++;
        let distOverlap = 0;
        for (const d of f1.distinctive) if (m.feat.distinctive.has(d)) distOverlap++;

        if (wordOverlap < 1 || distOverlap < 1) continue;
        const distCoverage = f1.distinctive.size ? distOverlap / f1.distinctive.size : 0;
        const hasExactSpec =
          s2SetsOverlap(f1.weightsG, m.feat.weightsG) ||
          s2SetsOverlap(f1.volsMl, m.feat.volsMl) ||
          s2SetsOverlap(f1.wxL, m.feat.wxL) ||
          s2SetsOverlap(f1.cmMmInch, m.feat.cmMmInch) ||
          s2SetsOverlap(f1.pCodes, m.feat.pCodes);

        if (distCoverage < 0.5 && wordOverlap < 3) continue;
        if (wordOverlap === 1 && !(distOverlap === 1 && hasExactSpec && f1.distinctive.size <= 2)) continue;

        let score = wordOverlap * 3 + distOverlap * 4 + distCoverage * 10;
        if (s2SetsOverlap(f1.weightsG, m.feat.weightsG)) score += 6;
        if (s2SetsOverlap(f1.volsMl, m.feat.volsMl)) score += 6;
        if (s2SetsOverlap(f1.wxL, m.feat.wxL)) score += 6;
        if (s2SetsOverlap(f1.cmMmInch, m.feat.cmMmInch)) score += 5;
        if (s2SetsOverlap(f1.pCodes, m.feat.pCodes)) score += 8;
        if (s2SetsOverlap(f1.colors, m.feat.colors)) score += 3;
        if (/REVISI/i.test(m.kode)) score -= 4;
        if (skuUp && skuUp.slice(-4) === m.kode.toUpperCase().slice(-4)) score += 8;

        if (score > bestScore) {
          bestScore = score;
          best = m;
        }
      }
      if (best && bestScore >= 16) {
        matched = best;
        matchType = 'unique-name';
      }
    }
  }

  return {
    skuLama: row.skuLama || '',
    skuBaru: matched ? matched.kode : '',
    namaProduk: matched ? matched.nama : (row.namaProduk || ''),
    satuan: matched ? (matched.satuan || row.satuan || '') : (row.satuan || ''),
    updatePer: row.updatePer || '',
    r1: row.r1 || '',
    r2: row.r2 || '',
    ecer: row.ecer || '',
    online: row.online || '',
    namaProdukAsli: row.namaProduk || '',
    satuanAsli: row.satuan || '',
    matchType,
    sourceFile: row.sourceFile || '',
    folder: row.folder || '',
    rowIndex: row.rowIndex || 0,
  };
}

const stage2Raw = stage1Raw.map(matchStage1RowToMaster);
const stage2Latest = stage1Latest.map(matchStage1RowToMaster);

const metaPayload = {
  generatedAt: new Date().toISOString(),
  stats: {
    totalFiles: fileInventory.length,
    totalRawRows: rawRows.length,
    totalLatestItems: latestItems.length,
    totalStage1Raw: stage1Raw.length,
    totalStage1Latest: stage1Latest.length,
    totalMasterItems: masterItems.length,
    totalStage2RawMatched: stage2Raw.filter((r) => Boolean(r.skuBaru)).length,
    totalStage2LatestMatched: stage2Latest.filter((r) => Boolean(r.skuBaru)).length,
    totalPriceColumns: priceColumns.length,
    totalRawPriceColumns: priceColumnMapping.length,
    totalAnomalies: anomalies.length,
  },
  priceColumns,
  priceColumnMapping,
  anomalySummary,
  fileInventory,
};

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, 'meta.json'), JSON.stringify(metaPayload));
fs.writeFileSync(path.join(OUT_DIR, 'latest.json'), JSON.stringify(latestItems));
fs.writeFileSync(path.join(OUT_DIR, 'raw.json'), JSON.stringify(rawRows));
fs.writeFileSync(path.join(OUT_DIR, 'anomalies.json'), JSON.stringify(anomalies));
fs.writeFileSync(path.join(OUT_DIR, 'stage1_raw.json'), JSON.stringify(stage1Raw));
fs.writeFileSync(path.join(OUT_DIR, 'stage1_latest.json'), JSON.stringify(stage1Latest));
fs.writeFileSync(path.join(OUT_DIR, 'stage2_raw.json'), JSON.stringify(stage2Raw));
fs.writeFileSync(path.join(OUT_DIR, 'stage2_latest.json'), JSON.stringify(stage2Latest));

console.log('=== EXTRACTION & NORMALIZATION COMPLETE ===');
console.log('Total files:', fileInventory.length);
console.log('Zero-row files:', fileInventory.filter((f) => f.rowsExtracted === 0));
console.log('Total raw rows:', rawRows.length);
console.log('Total latest items:', latestItems.length);
console.log('Stage 1 raw rows:', stage1Raw.length, '| Stage 1 latest rows:', stage1Latest.length);
console.log(
  'Stage 2 matched (latest):',
  stage2Latest.filter((r) => Boolean(r.skuBaru)).length,
  '/',
  stage2Latest.length,
  '| (raw):',
  stage2Raw.filter((r) => Boolean(r.skuBaru)).length,
  '/',
  stage2Raw.length
);
console.log('Canonical price columns:', priceColumns.length, '(from', priceColumnMapping.length, 'raw headers)');
console.log('Anomaly summary:', anomalySummary);
