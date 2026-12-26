/* GEARQO — shared tool engine. Every tool page has <div id="tool" data-t="slug">
   and loads this file; the matching builder renders a working tool into that div.
   Everything runs locally in the visitor's browser; nothing is uploaded. */
(function () {
  'use strict';

  /* ---------- pure math (also unit-tested) ---------- */
  var TV = {
    bmi: function (kg, cm) {
      if (!kg || !cm) return null;
      var m = cm / 100, v = kg / (m * m);
      var cat = v < 18.5 ? 'Underweight' : v < 25 ? 'Normal' : v < 30 ? 'Overweight' : 'Obese';
      return { value: Math.round(v * 10) / 10, category: cat };
    },
    loan: function (amount, ratePct, years) {
      if (!amount || !years) return null;
      var r = (ratePct || 0) / 1200, n = years * 12, pmt;
      if (r === 0) pmt = amount / n;
      else { var f = Math.pow(1 + r, n); pmt = amount * r * f / (f - 1); }
      return { monthly: Math.round(pmt * 100) / 100, total: Math.round(pmt * n * 100) / 100, interest: Math.round((pmt * n - amount) * 100) / 100 };
    },
    age: function (dob, now) {
      if (!(dob instanceof Date) || isNaN(dob) || dob > now) return null;
      var y = now.getFullYear() - dob.getFullYear();
      var m = now.getMonth() - dob.getMonth();
      var d = now.getDate() - dob.getDate();
      if (d < 0) { m--; d += new Date(now.getFullYear(), now.getMonth(), 0).getDate(); }
      if (m < 0) { y--; m += 12; }
      var totalDays = Math.floor((now - dob) / 86400000);
      return { years: y, months: m, days: d, totalDays: totalDays };
    },
    pctOf: function (x, y) { return x / 100 * y; },
    whatPct: function (x, y) { return y === 0 ? null : x / y * 100; },
    pctChange: function (a, b) { return a === 0 ? null : (b - a) / a * 100; },
    discount: function (price, pct) { var off = price * pct / 100; return { off: off, final: price - off }; }
  };

  /* ---------- pure helpers for the designer batch + file transfer (unit-tested) ---------- */
  TV.fmtBytes = function (n) {
    if (!n || n <= 0) return '0 B';
    var u = ['B', 'KB', 'MB', 'GB', 'TB'], i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
    return (n / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2) + ' ' + u[i];
  };
  TV.mixHex = function (hex, target, f) {
    var a = hexToRgb(hex), b = hexToRgb(target);
    return rgbToHex(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f);
  };
  TV.tintsShades = function (hex, n) {
    var tints = [], shades = [], i, f;
    for (i = 1; i <= n; i++) { f = i / (n + 1); tints.push(TV.mixHex(hex, '#ffffff', f)); shades.push(TV.mixHex(hex, '#000000', f)); }
    return { base: hex, tints: tints, shades: shades };
  };
  TV.quantize = function (data, maxColors) {
    var px = [], i;
    for (i = 0; i + 3 < data.length; i += 4) {
      if (data[i + 3] < 125) continue;
      px.push([data[i], data[i + 1], data[i + 2]]);
    }
    if (!px.length) return [];
    var total = px.length;
    function rangeOf(box) {
      var mn = [255, 255, 255], mx = [0, 0, 0];
      box.forEach(function (p) { for (var c = 0; c < 3; c++) { if (p[c] < mn[c]) mn[c] = p[c]; if (p[c] > mx[c]) mx[c] = p[c]; } });
      return [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]];
    }
    function avgOf(box) {
      var s = [0, 0, 0];
      box.forEach(function (p) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; });
      var n = box.length || 1;
      return [Math.round(s[0] / n), Math.round(s[1] / n), Math.round(s[2] / n)];
    }
    var boxes = [px], guard = 0;
    while (boxes.length < maxColors && guard++ < 64) {
      var bi = -1, bScore = -1, bCh = 0;
      boxes.forEach(function (box, idx) {
        if (box.length < 2) return;
        var r = rangeOf(box), ch = 0, c;
        for (c = 1; c < 3; c++) if (r[c] > r[ch]) ch = c;
        var score = r[ch] * box.length;
        if (score > bScore) { bScore = score; bi = idx; bCh = ch; }
      });
      if (bi < 0) break;
      var box = boxes.splice(bi, 1)[0];
      box.sort(function (a, b) { return a[bCh] - b[bCh]; });
      var mid = box.length >> 1;
      boxes.push(box.slice(0, mid), box.slice(mid));
    }
    var raw = boxes.map(function (b) {
      var a = avgOf(b);
      return { r: a[0], g: a[1], b: a[2], count: b.length };
    });
    raw.sort(function (a, b) { return b.count - a.count; });
    /* merge near-identical colours (median-cut often splits one big colour into twins) */
    var out = [];
    raw.forEach(function (c) {
      var hit = null;
      for (var i = 0; i < out.length; i++) {
        var d = Math.abs(out[i].r - c.r) + Math.abs(out[i].g - c.g) + Math.abs(out[i].b - c.b);
        if (d < 42) { hit = out[i]; break; }
      }
      if (hit) {
        var n = hit.count + c.count;
        hit.r = Math.round((hit.r * hit.count + c.r * c.count) / n);
        hit.g = Math.round((hit.g * hit.count + c.g * c.count) / n);
        hit.b = Math.round((hit.b * hit.count + c.b * c.count) / n);
        hit.count = n;
      } else out.push(c);
    });
    out.forEach(function (c) { c.hex = rgbToHex(c.r, c.g, c.b); c.share = Math.round(c.count / total * 1000) / 10; });
    out.sort(function (a, b) { return b.count - a.count; });
    return out;
  };
  TV.svgOptimize = function (src, opts) {
    opts = opts || {};
    var s = String(src == null ? '' : src).trim();
    if (!/<svg[\s>]/i.test(s)) return { ok: false, err: 'No <svg> tag found — paste a complete SVG file.' };
    var before = s.length, out = s;
    if (opts.comments) out = out.replace(/<!--[\s\S]*?-->/g, '');
    if (opts.metadata) {
      out = out.replace(/<\?xml[\s\S]*?\?>/g, '');
      out = out.replace(/<!DOCTYPE[\s\S]*?>/gi, '');
      out = out.replace(/<metadata[\s\S]*?<\/metadata>/gi, '');
      out = out.replace(/\s+(inkscape|sodipodi):[a-zA-Z-]+="[^"]*"/g, '');
      out = out.replace(/\s+(inkscape|sodipodi):[a-zA-Z-]+='[^']*'/g, '');
      out = out.replace(/<sodipodi:namedview[\s\S]*?\/>/gi, '');
    }
    if (opts.dims) {
      out = out.replace(/<svg([^>]*?)>/i, function (m, attrs) {
        if (!/viewBox\s*=/i.test(attrs)) return m;
        var a = attrs.replace(/\s+(width|height)\s*=\s*"[^"]*"/gi, '').replace(/\s+(width|height)\s*=\s*'[^']*'/gi, '');
        return '<svg' + a + '>';
      });
    }
    if (opts.whitespace) out = out.replace(/>\s+</g, '><').replace(/\s{2,}/g, ' ').trim();
    if (!/<svg[\s>]/i.test(out)) return { ok: false, err: 'Optimising broke the SVG — try switching an option off.' };
    return { ok: true, out: out, before: before, after: out.length };
  };
  TV.typeScale = function (base, ratio) {
    var names = { '-2': 'Tiny', '-1': 'Small', '0': 'Body text', '1': 'H6', '2': 'H5', '3': 'H4', '4': 'H3', '5': 'H2', '6': 'H1' };
    var out = [], st, px;
    for (st = -2; st <= 6; st++) {
      px = base * Math.pow(ratio, st);
      out.push({ step: st, name: names[String(st)], px: Math.round(px * 100) / 100, rem: Math.round(px / 16 * 10000) / 10000 });
    }
    return out;
  };
  TV.ico = function (pngs) {
    var head = 6, off = head + pngs.length * 16, total = off, i;
    for (i = 0; i < pngs.length; i++) total += pngs[i].data.length;
    var buf = new ArrayBuffer(total), v = new DataView(buf), u8 = new Uint8Array(buf);
    v.setUint16(0, 0, true); v.setUint16(2, 1, true); v.setUint16(4, pngs.length, true);
    pngs.forEach(function (p, idx) {
      var e = head + idx * 16, b = p.size >= 256 ? 0 : p.size;
      u8[e] = b; u8[e + 1] = b; u8[e + 2] = 0; u8[e + 3] = 0;
      v.setUint16(e + 4, 1, true); v.setUint16(e + 6, 32, true);
      v.setUint32(e + 8, p.data.length, true); v.setUint32(e + 12, off, true);
      u8.set(p.data, off); off += p.data.length;
    });
    return buf;
  };
  TV.pattern = function (kind, o) {
    var t = o.tile, fg = o.fg, bg = o.bg, sw = o.sw || 2;
    var dot = o.dot || Math.max(2, Math.round(t * 0.14)), inner = '';
    if (bg && bg !== 'none') inner += '<rect width="' + t + '" height="' + t + '" fill="' + bg + '"/>';
    if (kind === 'dots') inner += '<circle cx="' + (t / 2) + '" cy="' + (t / 2) + '" r="' + dot + '" fill="' + fg + '"/>';
    else if (kind === 'grid') inner += '<path d="M' + t + ' 0H0V' + t + '" fill="none" stroke="' + fg + '" stroke-width="' + sw + '"/>';
    else if (kind === 'diagonal') inner += '<path d="M0 ' + t + 'L' + t + ' 0" fill="none" stroke="' + fg + '" stroke-width="' + sw + '"/>';
    else if (kind === 'waves') inner += '<path d="M0 ' + (t / 2) + ' Q' + (t / 4) + ' 0 ' + (t / 2) + ' ' + (t / 2) + ' T' + t + ' ' + (t / 2) + '" fill="none" stroke="' + fg + '" stroke-width="' + sw + '"/>';
    else if (kind === 'checker') { var hf = t / 2; inner += '<rect width="' + hf + '" height="' + hf + '" fill="' + fg + '"/><rect x="' + hf + '" y="' + hf + '" width="' + hf + '" height="' + hf + '" fill="' + fg + '"/>'; }
    else if (kind === 'plus') {
      var L = Math.round(t * 0.56), w = Math.max(2, sw * 2);
      inner += '<rect x="' + ((t - w) / 2) + '" y="' + ((t - L) / 2) + '" width="' + w + '" height="' + L + '" fill="' + fg + '"/><rect x="' + ((t - L) / 2) + '" y="' + ((t - w) / 2) + '" width="' + L + '" height="' + w + '" fill="' + fg + '"/>';
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + t + '" height="' + t + '" viewBox="0 0 ' + t + ' ' + t + '">' + inner + '</svg>';
  };
  TV.blobRadius = function (v) {
    return v[0] + '% ' + v[1] + '% ' + v[2] + '% ' + v[3] + '% / ' + v[4] + '% ' + v[5] + '% ' + v[6] + '% ' + v[7] + '%';
  };
  /* ---------- business / accounts math (unit-tested) ---------- */
  TV.bizLoan = function (amount, ratePct, months, feePct) {
    if (!(amount > 0) || !(months > 0)) return null;
    var r = (ratePct || 0) / 1200, n = Math.round(months), pmt;
    if (r === 0) pmt = amount / n;
    else { var f = Math.pow(1 + r, n); pmt = amount * r * f / (f - 1); }
    var fee = amount * (feePct || 0) / 100;
    var bal = amount, years = [], yPrin = 0, yInt = 0, totPay = 0, totInt = 0;
    for (var m = 1; m <= n; m++) {
      var interest = bal * r, prin = pmt - interest;
      if (m === n || prin > bal) prin = bal;
      var pay = prin + interest;
      bal -= prin; yPrin += prin; yInt += interest; totPay += pay; totInt += interest;
      if (m % 12 === 0 || m === n) {
        years.push({ year: years.length + 1, principal: Math.round(yPrin * 100) / 100, interest: Math.round(yInt * 100) / 100, balance: Math.round(Math.max(bal, 0) * 100) / 100 });
        yPrin = 0; yInt = 0;
      }
    }
    return { emi: Math.round(pmt * 100) / 100, total: Math.round(totPay * 100) / 100, interest: Math.round(totInt * 100) / 100, fee: Math.round(fee * 100) / 100, grandTotal: Math.round((totPay + fee) * 100) / 100, years: years };
  };
  TV.gratuity = function (basicMonthly, years) {
    if (!(basicMonthly > 0) || !(years > 0)) return null;
    if (years < 1) return { days: 0, amount: 0, eligible: false, capped: false };
    var daily = basicMonthly / 30;
    var full = Math.floor(years), frac = years - full;
    var days = Math.min(full, 5) * 21 + Math.max(0, full - 5) * 30;
    days += frac * (full < 5 ? 21 : 30);
    var amount = days * daily, cap = basicMonthly * 24, capped = false;
    if (amount > cap) { amount = cap; capped = true; }
    return { days: Math.round(days * 100) / 100, amount: Math.round(amount * 100) / 100, eligible: true, capped: capped };
  };
  /* ---------- HR & workers math (unit-tested) ---------- */
  TV.dateOnly = function (iso) {
    var p = String(iso || '').split('-');
    if (p.length !== 3) return null;
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    return isNaN(d) ? null : d;
  };
  TV.isoOf = function (d) {
    function p(n) { return ('0' + n).slice(-2); }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  };
  TV.dayCounts = function (fromIso, toIso, weekend) {
    var a = TV.dateOnly(fromIso), b = TV.dateOnly(toIso);
    if (!a || !b || b < a) return null;
    var wk = {}, total = 0, work = 0;
    (weekend || []).forEach(function (d) { wk[d] = true; });
    var d = new Date(a.getTime());
    while (d <= b) {
      total++;
      if (!wk[d.getDay()]) work++;
      d.setDate(d.getDate() + 1);
    }
    return { total: total, working: work, weekendDays: total - work };
  };
  TV.addDays = function (iso, n) {
    var d = TV.dateOnly(iso);
    if (!d) return null;
    d.setDate(d.getDate() + (parseInt(n, 10) || 0));
    return TV.isoOf(d);
  };
  TV.shiftMinutes = function (start, end, breakMins) {
    function mins(t) {
      var p = String(t || '').split(':');
      if (p.length < 2) return null;
      var v = (+p[0]) * 60 + (+p[1]);
      return isNaN(v) ? null : v;
    }
    var s = mins(start), e = mins(end);
    if (s === null || e === null) return null;
    var gross = e - s;
    if (gross <= 0) gross += 1440;
    var net = gross - (parseFloat(breakMins) || 0);
    if (net < 0) net = 0;
    return { gross: gross, net: net, hours: Math.round(net / 60 * 100) / 100 };
  };
  TV.overtime = function (rows) {
    var th = 0, tp = 0, ok = false;
    (rows || []).forEach(function (r) {
      var hrs = parseFloat(r.hours) || 0, rate = parseFloat(r.rate) || 0, mult = parseFloat(r.mult) || 0;
      if (hrs > 0 && rate > 0 && mult > 0) ok = true;
      th += hrs; tp += hrs * rate * mult;
    });
    return ok ? { hours: Math.round(th * 100) / 100, pay: Math.round(tp * 100) / 100 } : null;
  };
  TV.salaryBreakdown = function (monthly, basicPct) {
    if (!(monthly > 0) || !(basicPct > 0 && basicPct <= 100)) return null;
    var basic = monthly * basicPct / 100, allow = monthly - basic;
    function r2(x) { return Math.round(x * 100) / 100; }
    return {
      basic: r2(basic), allowances: r2(allow),
      annualTotal: r2(monthly * 12), annualBasic: r2(basic * 12),
      dailyBasic: r2(basic / 30), hourlyBasic: r2(basic / 30 / 8),
      dailyTotal: r2(monthly / 30), hourlyTotal: r2(monthly / 30 / 8)
    };
  };
  TV.attSummary = function (marks) {
    var c = { P: 0, A: 0, L: 0, H: 0, W: 0, total: 0 };
    (marks || []).forEach(function (m) { if (Object.prototype.hasOwnProperty.call(c, m)) { c[m]++; c.total++; } });
    c.marked = c.P + c.A + c.L + c.H;
    c.pct = c.marked > 0 ? Math.round(c.P / c.marked * 1000) / 10 : 0;
    return c;
  };
  TV.lateInterest = function (principal, ratePctPerYear, days) {
    if (!(principal > 0) || !(days > 0)) return null;
    var interest = principal * (ratePctPerYear || 0) / 100 * days / 365;
    return { interest: Math.round(interest * 100) / 100, total: Math.round((principal + interest) * 100) / 100, days: days };
  };
  TV.priceCalc = function (price, discountPct, taxPct, includesTax) {
    if (!(price > 0)) return null;
    var d = (discountPct || 0) / 100, t = (taxPct || 0) / 100, net;
    net = includesTax ? price / (1 + t) : price;
    var afterDisc = net * (1 - d);
    var taxAmt = afterDisc * t;
    return {
      startNet: Math.round(net * 100) / 100,
      discountAmt: Math.round((net - afterDisc) * 100) / 100,
      afterDiscount: Math.round(afterDisc * 100) / 100,
      taxAmt: Math.round(taxAmt * 100) / 100,
      final: Math.round((afterDisc + taxAmt) * 100) / 100
    };
  };
  TV.roi = function (invested, returned, years) {
    if (!(invested > 0) || !(returned >= 0)) return null;
    var gain = returned - invested, pct = gain / invested * 100, ann = null;
    if (years > 0 && returned > 0) ann = (Math.pow(returned / invested, 1 / years) - 1) * 100;
    return { gain: Math.round(gain * 100) / 100, pct: Math.round(pct * 100) / 100, annualised: ann === null ? null : Math.round(ann * 100) / 100 };
  };
  TV.dayRate = function (targetMonthly, billableDays, bufferPct) {
    if (!(targetMonthly > 0) || !(billableDays > 0)) return null;
    var need = targetMonthly * (1 + (bufferPct || 0) / 100);
    var day = need / billableDays;
    return { need: Math.round(need * 100) / 100, day: Math.round(day * 100) / 100, hour: Math.round(day / 8 * 100) / 100, week: Math.round(day * 5 * 100) / 100 };
  };
  TV.numWords = function (n) {
    var ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    var tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    function two(x) { return x < 20 ? ones[x] : tens[Math.floor(x / 10)] + (x % 10 ? '-' + ones[x % 10] : ''); }
    function three(x) { var hh = Math.floor(x / 100), r = x % 100; return (hh ? ones[hh] + ' Hundred' + (r ? ' ' : '') : '') + (r ? two(r) : ''); }
    n = Math.floor(Math.abs(n));
    if (n === 0) return 'Zero';
    var parts = [], scales = [[1000000000, 'Billion'], [1000000, 'Million'], [1000, 'Thousand']];
    for (var i = 0; i < scales.length; i++) {
      var q = Math.floor(n / scales[i][0]);
      if (q) { parts.push(three(q) + ' ' + scales[i][1]); n = n % scales[i][0]; }
    }
    if (n) parts.push(three(n));
    return parts.join(' ');
  };
  TV.expTotals = function (entries) {
    var total = 0, byCat = {};
    (entries || []).forEach(function (e) { var a = parseFloat(e.a) || 0; total += a; byCat[e.c] = (byCat[e.c] || 0) + a; });
    return { total: Math.round(total * 100) / 100, byCat: byCat };
  };
  TV.expCsv = function (entries) {
    function esc(v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
    var rows = ['Date,Description,Category,Amount'];
    (entries || []).forEach(function (e) { rows.push([esc(e.d), esc(e.t), esc(e.c), (parseFloat(e.a) || 0).toFixed(2)].join(',')); });
    return rows.join('\n');
  };
  TV.rgbToCmyk = function (r, g, b) {
    var R = r / 255, G = g / 255, B = b / 255;
    var k = 1 - Math.max(R, G, B);
    if (k >= 0.9999) return [0, 0, 0, 100];
    var c = (1 - R - k) / (1 - k), m = (1 - G - k) / (1 - k), y = (1 - B - k) / (1 - k);
    return [Math.round(c * 100), Math.round(m * 100), Math.round(y * 100), Math.round(k * 100)];
  };
  TV.cmykToRgb = function (c, m, y, k) {
    var C = c / 100, M = m / 100, Y = y / 100, K = k / 100;
    return [Math.round(255 * (1 - C) * (1 - K)), Math.round(255 * (1 - M) * (1 - K)), Math.round(255 * (1 - Y) * (1 - K))];
  };
  TV.hexToHsl = function (hex) {
    var rgb = hexToRgb(hex), r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, hh = 0, s = 0, d = mx - mn;
    if (d) {
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      if (mx === r) hh = (g - b) / d + (g < b ? 6 : 0);
      else if (mx === g) hh = (b - r) / d + 2;
      else hh = (r - g) / d + 4;
      hh *= 60;
    }
    return [Math.round(hh), Math.round(s * 100), Math.round(l * 100)];
  };
  TV.harmonies = function (hex) {
    var hsl = TV.hexToHsl(hex), H = hsl[0], S = hsl[1], L = hsl[2];
    function c(hue, s, l) { return hslToHex(((hue % 360) + 360) % 360, s == null ? S : s, l == null ? L : l); }
    return {
      'Complementary': [hex.toLowerCase(), c(H + 180)],
      'Analogous': [c(H - 30), hex.toLowerCase(), c(H + 30)],
      'Triadic': [hex.toLowerCase(), c(H + 120), c(H + 240)],
      'Split-complementary': [hex.toLowerCase(), c(H + 150), c(H + 210)],
      'Monochrome': [c(H, S, Math.max(8, L - 30)), c(H, S, Math.max(8, L - 15)), hex.toLowerCase(), c(H, S, Math.min(92, L + 15)), c(H, S, Math.min(92, L + 30))]
    };
  };
  TV.PAPER = { 'A0': [841, 1189], 'A1': [594, 841], 'A2': [420, 594], 'A3': [297, 420], 'A4': [210, 297], 'A5': [148, 210], 'A6': [105, 148], 'Letter': [215.9, 279.4], 'Legal': [215.9, 355.6], 'Tabloid': [279.4, 431.8] };
  /* ---------- civil engineering math (pure, unit-tested) ---------- */
  TV.civil = {
    FT3: 35.3147, M2: 0.092903, LITRE_FT3: 28.3168,
    plaster: function (areaFt2, thickMm, c, s) {
      var areaM2 = areaFt2 * TV.civil.M2, wet = areaM2 * thickMm / 1000, dry = wet * 1.30, sum = c + s;
      var cemM3 = dry * c / sum;
      return { areaM2: areaM2, wetM3: wet, dryM3: dry, cementKg: cemM3 * 1440, bags: cemM3 * 1440 / 50, sandM3: dry * s / sum, sandFt3: dry * s / sum * TV.civil.FT3 };
    },
    paint: function (areaFt2, doors, windows, coats, paintCov, primerCov, usePrimer) {
      var net = Math.max(0, areaFt2 - doors * 21 - windows * 12);
      return { net: net, paintL: net * coats / paintCov, primerL: usePrimer ? net / primerCov : 0 };
    },
    mortar: function (wetM3, c, s) {
      var dry = wetM3 * 1.30, sum = c + s, cemM3 = dry * c / sum;
      return { dryM3: dry, cementKg: cemM3 * 1440, bags: cemM3 * 1440 / 50, sandM3: dry * s / sum, sandFt3: dry * s / sum * TV.civil.FT3 };
    },
    slab: function (lFt, wFt, tIn, c, s, a, steelPct) {
      var wetM3 = lFt * wFt * (tIn / 12) / TV.civil.FT3, dry = wetM3 * 1.54, sum = c + s + a;
      return { wetM3: wetM3, dryM3: dry, cementKg: dry * c / sum * 1440, bags: dry * c / sum * 1440 / 50, sandM3: dry * s / sum, aggM3: dry * a / sum, steelKg: wetM3 * steelPct / 100 * 7850 };
    },
    footingRectFt3: function (l, w, d) { return l * w * d; },
    footingTrapFt3: function (lb, wb, tb, lt, wt, hs) {
      var a1 = lb * wb, a2 = lt * wt;
      return lb * wb * tb + hs / 3 * (a1 + a2 + Math.sqrt(a1 * a2));
    },
    columnFt3: function (bIn, dIn, hFt) { return bIn / 12 * (dIn / 12) * hFt; },
    excavation: function (l, w, d, swell) {
      var bankFt3 = l * w * d, bankM3 = bankFt3 / TV.civil.FT3;
      return { bankFt3: bankFt3, bankM3: bankM3, looseM3: bankM3 * swell };
    },
    formwork: function (kind, x, y, z) {
      if (kind === 'slab') return x * y + 2 * (x + y) * (z / 12);
      if (kind === 'beam') return x * (2 * z + y) / 12;
      if (kind === 'column') return 2 * (x + y) / 12 * z;
      return 2 * (x + y) * z;
    },
    tankLitres: function (kind, a, b, c, unit) {
      var v = kind === 'cyl' ? Math.PI * Math.pow(a / 2, 2) * b : a * b * c;
      return v * (unit === 'm' ? 1000 : TV.civil.LITRE_FT3);
    },
    staircase: function (totalIn, targetRiser, tread) {
      var risers = Math.max(2, Math.round(totalIn / targetRiser)), ar = totalIn / risers, treads = risers - 1, run = treads * tread;
      return { risers: risers, actualRiser: ar, treads: treads, runIn: run, angleDeg: Math.atan(ar / tread) * 180 / Math.PI, twoRT: 2 * ar + tread, stringerIn: Math.sqrt(run * run + Math.pow(totalIn - ar, 2)) };
    },
    blocks: function (wallFt2, bl, bh, bt, joint, c, s, wastePct) {
      var wallM2 = wallFt2 * TV.civil.M2, face = (bl + joint) * (bh + joint), raw = wallM2 / face;
      var wallVol = wallM2 * bt, wet = Math.max(0, wallVol - raw * bl * bh * bt), dry = wet * 1.30, sum = c + s, cemM3 = dry * c / sum;
      return { raw: raw, blocks: Math.ceil(raw * (1 + wastePct / 100)), wetMortarM3: wet, dryMortarM3: dry, cementKg: cemM3 * 1440, bags: cemM3 * 1440 / 50, sandM3: dry * s / sum, sandFt3: dry * s / sum * TV.civil.FT3, adhesiveKg: wet * 1600 };
    },
    rebar: function (lFt, wFt, spMain, spDist, dMain, dDist, cover) {
      function run(spanFt, alongFt, sp, d) {
        var n = Math.floor((spanFt * 12 - 2 * cover) / sp) + 1, lenM = n * (alongFt - 2 * cover / 12) * 0.3048;
        return { n: n, lenM: lenM, kg: lenM * d * d / 162 };
      }
      var m = run(wFt, lFt, spMain, dMain), ds = run(lFt, wFt, spDist, dDist);
      return { nMain: m.n, lenMainM: m.lenM, kgMain: m.kg, nDist: ds.n, lenDistM: ds.lenM, kgDist: ds.kg, totalKg: m.kg + ds.kg };
    },
    roofing: function (lenFt, slopeFt, coverFt, sheetLenFt, overlapFt) {
      var across = Math.ceil(lenFt / coverFt), rows = Math.ceil(slopeFt / (sheetLenFt - overlapFt));
      return { across: across, rows: rows, total: across * rows, areaFt2: lenFt * slopeFt };
    }
  };

  if (typeof window !== 'undefined') window.TV = TV;
  if (typeof module !== 'undefined' && module.exports) module.exports = TV;

  if (typeof document === 'undefined') return;

  /* ---------- DOM helpers ---------- */
  /* ---------- everyday life + homemakers math (unit-tested) ---------- */
  TV.r2 = function (n) { return Math.round(n * 100) / 100; };
  TV.billSplit = function (total, tipPct, people) {
    if (!(total >= 0) || !(people >= 1)) return null;
    var tip = total * (tipPct || 0) / 100, grand = total + tip;
    return { tip: TV.r2(tip), grand: TV.r2(grand), per: TV.r2(grand / people) };
  };
  TV.fuelTrip = function (distance, efficiency, price) {
    if (!(distance > 0) || !(efficiency > 0) || !(price >= 0)) return null;
    var fuel = distance / efficiency, cost = fuel * price;
    return { fuel: TV.r2(fuel), cost: TV.r2(cost), perDist: TV.r2(cost / distance) };
  };
  TV.LAND = { sqft: 1, sqm: 10.7639, sqyd: 9, cent: 435.6, gunta: 1089, acre: 43560, hectare: 107639.104 };
  TV.landConvert = function (value, from) {
    if (!(value >= 0) || !TV.LAND[from]) return null;
    var sqft = value * TV.LAND[from], out = {};
    Object.keys(TV.LAND).forEach(function (k) { out[k] = Math.round(sqft / TV.LAND[k] * 10000) / 10000; });
    return out;
  };
  TV.rentGuide = function (income) {
    if (!(income > 0)) return null;
    return { p25: TV.r2(income * 0.25), p30: TV.r2(income * 0.30), p40: TV.r2(income * 0.40) };
  };
  TV.applianceCost = function (watts, hoursPerDay, days, rate) {
    if (!(watts > 0) || !(hoursPerDay > 0) || !(days > 0) || !(rate >= 0)) return null;
    var units = watts * hoursPerDay * days / 1000;
    return { units: TV.r2(units), cost: TV.r2(units * rate), perDay: TV.r2(units * rate / days) };
  };
  TV.marks = function (obtained, total) {
    if (!(total > 0) || !(obtained >= 0)) return null;
    var pct = obtained / total * 100, grade;
    if (pct >= 90) grade = 'A+'; else if (pct >= 80) grade = 'A'; else if (pct >= 70) grade = 'B+';
    else if (pct >= 60) grade = 'B'; else if (pct >= 50) grade = 'C'; else if (pct >= 40) grade = 'D';
    else grade = 'Below 40';
    return { pct: TV.r2(pct), grade: grade };
  };
  TV.attendance = function (attended, total, targetPct) {
    if (!(total > 0) || !(attended >= 0) || attended > total || !(targetPct > 0) || targetPct >= 100) return null;
    var p = targetPct / 100, pct = attended / total * 100, need = 0, canMiss = 0;
    if (attended / total < p) need = Math.ceil((p * total - attended) / (1 - p) - 1e-9);
    else canMiss = Math.floor((attended - p * total) / p + 1e-9);
    return { pct: TV.r2(pct), need: Math.max(0, need), canMiss: Math.max(0, canMiss) };
  };
  TV.COOK_G = {
    'All-purpose flour (maida)': 125, 'Whole wheat flour (atta)': 120, 'Rice flour': 160,
    'Gram flour (besan)': 120, 'Semolina (rava / sooji)': 167, 'Granulated sugar': 200,
    'Powdered sugar': 120, 'Brown sugar (packed)': 220, 'Raw rice (uncooked)': 185,
    'Lentils / dal (uncooked)': 200, 'Rolled oats': 90, 'Cocoa powder': 100,
    'Cornflour (cornstarch)': 128, 'Table salt': 273, 'Butter': 227, 'Oil': 218,
    'Milk': 245, 'Curd / yogurt': 245, 'Honey': 340, 'Water': 236
  };
  TV.COOK_ML = { cup: 236.588, tbsp: 14.7868, tsp: 4.92892, ml: 1, l: 1000 };
  TV.cookConvert = function (ing, amount, from, to) {
    var perCup = TV.COOK_G[ing];
    if (!perCup || !(amount >= 0)) return null;
    var grams;
    if (from === 'g') grams = amount;
    else if (from === 'kg') grams = amount * 1000;
    else if (TV.COOK_ML[from]) grams = amount * TV.COOK_ML[from] * perCup / 236.588;
    else return null;
    if (to === 'g') return TV.r2(grams);
    if (to === 'kg') return TV.r2(grams / 1000);
    if (TV.COOK_ML[to]) return TV.r2(grams / perCup * 236.588 / TV.COOK_ML[to]);
    return null;
  };
  TV.budgetPlan = function (income, amounts) {
    if (!(income >= 0) || !amounts) return null;
    var spent = 0;
    amounts.forEach(function (a) { spent += parseFloat(a) || 0; });
    var balance = income - spent;
    return { spent: TV.r2(spent), balance: TV.r2(balance), savedPct: income > 0 ? TV.r2(balance / income * 100) : 0 };
  };
  TV.elecBill = function (units, slabs, fixed) {
    if (!(units >= 0) || !slabs || !slabs.length) return null;
    var left = units, prev = 0, cost = 0, parts = [];
    for (var i = 0; i < slabs.length && left > 0; i++) {
      var cap = slabs[i].upTo > 0 ? Math.min(left, slabs[i].upTo - prev) : left;
      if (cap < 0) cap = 0;
      var c = cap * (parseFloat(slabs[i].rate) || 0);
      parts.push({ units: TV.r2(cap), rate: parseFloat(slabs[i].rate) || 0, cost: TV.r2(c) });
      cost += c; left -= cap; if (slabs[i].upTo > 0) prev = slabs[i].upTo;
    }
    return { parts: parts, energy: TV.r2(cost), fixed: TV.r2(fixed || 0), total: TV.r2(cost + (fixed || 0)) };
  };
  TV.chit = function (value, months, commissionPct, avgDividend, discountPct) {
    if (!(value > 0) || !(months >= 1)) return null;
    var monthly = value / months;
    return {
      monthly: TV.r2(monthly), totalPaid: TV.r2(monthly * months),
      commission: TV.r2(value * (commissionPct || 0) / 100),
      estDividends: TV.r2((avgDividend || 0) * months),
      prizeEst: TV.r2(value * (1 - (discountPct || 0) / 100))
    };
  };
  TV.lpg = function (price, lastDays, daysRunning) {
    if (!(price > 0) || !(lastDays > 0)) return null;
    var perDay = price / lastDays;
    return { perDay: TV.r2(perDay), spent: TV.r2(perDay * (daysRunning || 0)) };
  };
  TV.daysLeft = function (dateStr, todayStr) {
    var a = new Date(dateStr + 'T00:00:00'), b = new Date(todayStr + 'T00:00:00');
    if (isNaN(a) || isNaN(b)) return null;
    return Math.round((a - b) / 86400000);
  };
  TV.hmMonthTotal = function (entries, ym) {
    var total = 0, byCat = {}, n = 0;
    (entries || []).forEach(function (e) {
      if (!e.d || e.d.slice(0, 7) !== ym) return;
      var a = parseFloat(e.a) || 0; total += a; n++;
      byCat[e.c || 'Other'] = (byCat[e.c || 'Other'] || 0) + a;
    });
    Object.keys(byCat).forEach(function (k) { byCat[k] = TV.r2(byCat[k]); });
    return { total: TV.r2(total), byCat: byCat, n: n };
  };
  TV.moiTotals = function (entries) {
    var given = 0, received = 0;
    (entries || []).forEach(function (e) {
      var a = parseFloat(e.a) || 0;
      if (e.t === 'g') given += a; else received += a;
    });
    return { given: TV.r2(given), received: TV.r2(received), net: TV.r2(received - given) };
  };
  TV.grocTotal = function (items) {
    var total = 0, open = 0;
    (items || []).forEach(function (e) {
      var v = parseFloat(e.p) || 0;
      total += v; if (!e.done) open += v;
    });
    return { total: TV.r2(total), open: TV.r2(open) };
  };

  function h(tag, attrs, text) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) { if (k === 'class') e.className = attrs[k]; else e.setAttribute(k, attrs[k]); }
    if (text != null) e.textContent = text;
    return e;
  }
  function field(labelText, input) {
    var l = h('label', null, labelText); l.appendChild(input); return l;
  }
  function num(attrs) { var i = h('input', attrs || {}); i.type = 'number'; return i; }
  function txt(attrs) { var i = h('input', attrs || {}); i.type = 'text'; return i; }
  function area(rows) { var t = h('textarea', { rows: rows || 6 }); return t; }
  function btn(label, fn) { var b = h('button', { 'class': 'btn', type: 'button' }, label); b.addEventListener('click', fn); return b; }
  function res(box) { var r = h('div', { 'class': 'res' }); box.appendChild(r); return r; }
  /* Date entry as three plain fields (DD / MM / YYYY) — mobile fix, 2026-12-24.
     The native date control renders its segments in the phone's own locale order
     (often MM/DD/YYYY) and silently scrambles day-first typing into a wrong date,
     so every tool whose answer depends on a typed date uses this instead.
     The returned element quacks like a date input: .value reads/writes a
     'YYYY-MM-DD' string ('' until a complete, real calendar date is entered)
     and it accepts 'input' / 'change' listeners. */
  function dateEntry() {
    var wrap = h('div', { 'class': 'dentry' });
    var dd = h('input', { 'class': 'de-d', inputmode: 'numeric', placeholder: 'DD', 'aria-label': 'Day' }); dd.type = 'text';
    var mm = h('input', { 'class': 'de-m', inputmode: 'numeric', placeholder: 'MM', 'aria-label': 'Month' }); mm.type = 'text';
    var yy = h('input', { 'class': 'de-y', inputmode: 'numeric', placeholder: 'YYYY', 'aria-label': 'Year' }); yy.type = 'text';
    wrap.appendChild(dd); wrap.appendChild(h('span', { 'class': 'de-sep' }, '/'));
    wrap.appendChild(mm); wrap.appendChild(h('span', { 'class': 'de-sep' }, '/'));
    wrap.appendChild(yy);
    var listeners = { input: [], change: [] };
    function fire(t) { (listeners[t] || []).forEach(function (fn) { try { fn({ type: t, target: wrap }); } catch (e) {} }); }
    function wire(el, max, next) {
      el.addEventListener('input', function () {
        el.value = el.value.replace(/\D/g, '').slice(0, max);
        if (next && el.value.length === max) { try { next.focus(); next.select(); } catch (e) {} }
        fire('input'); fire('change');
      });
      el.addEventListener('focus', function () { try { el.select(); } catch (e) {} });
      el.addEventListener('keydown', function (e) {
        if ((e.key === '/' || e.key === '-') && next) { e.preventDefault(); try { next.focus(); next.select(); } catch (err) {} }
      });
    }
    wire(dd, 2, mm); wire(mm, 2, yy); wire(yy, 4, null);
    wrap.addEventListener = function (t, fn) { if (listeners[t]) listeners[t].push(fn); };
    Object.defineProperty(wrap, 'value', {
      get: function () {
        var d = parseInt(dd.value, 10), m = parseInt(mm.value, 10), y = parseInt(yy.value, 10);
        if (!(d >= 1 && d <= 31 && m >= 1 && m <= 12 && y >= 1000 && y <= 9999)) return '';
        var dt = new Date(y, m - 1, d);
        if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return '';
        function p(n, l) { return ('0000' + n).slice(-l); }
        return p(y, 4) + '-' + p(m, 2) + '-' + p(d, 2);
      },
      set: function (v) {
        var mt = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || '');
        if (mt) { yy.value = mt[1]; mm.value = mt[2]; dd.value = mt[3]; }
        else { dd.value = ''; mm.value = ''; yy.value = ''; }
      }
    });
    return wrap;
  }
  /* Time entry as plain fields (hour / minute / AM-PM) with the same contract:
     .value reads/writes a 24-hour 'HH:MM' string ('' until complete). */
  function timeEntry() {
    var wrap = h('div', { 'class': 'dentry' });
    var hh = h('input', { 'class': 'de-d', inputmode: 'numeric', placeholder: 'HH', 'aria-label': 'Hour' }); hh.type = 'text';
    var mi = h('input', { 'class': 'de-m', inputmode: 'numeric', placeholder: 'MM', 'aria-label': 'Minutes' }); mi.type = 'text';
    var ap = h('select', { 'class': 'de-ap', 'aria-label': 'AM or PM' });
    ap.appendChild(h('option', { value: 'AM' }, 'AM')); ap.appendChild(h('option', { value: 'PM' }, 'PM'));
    wrap.appendChild(hh); wrap.appendChild(h('span', { 'class': 'de-sep' }, ':'));
    wrap.appendChild(mi); wrap.appendChild(ap);
    var listeners = { input: [], change: [] };
    function fire(t) { (listeners[t] || []).forEach(function (fn) { try { fn({ type: t, target: wrap }); } catch (e) {} }); }
    function wire(el, max, next) {
      el.addEventListener('input', function () {
        el.value = el.value.replace(/\D/g, '').slice(0, max);
        if (next && el.value.length === max) { try { next.focus(); next.select(); } catch (e) {} }
        fire('input'); fire('change');
      });
      el.addEventListener('focus', function () { try { el.select(); } catch (e) {} });
    }
    wire(hh, 2, mi); wire(mi, 2, null);
    ap.addEventListener('change', function () { fire('input'); fire('change'); });
    wrap.addEventListener = function (t, fn) { if (listeners[t]) listeners[t].push(fn); };
    Object.defineProperty(wrap, 'value', {
      get: function () {
        var H = parseInt(hh.value, 10), M = parseInt(mi.value, 10);
        if (!(H >= 1 && H <= 12 && M >= 0 && M <= 59)) return '';
        var h24 = (H % 12) + (ap.value === 'PM' ? 12 : 0);
        return ('0' + h24).slice(-2) + ':' + ('0' + M).slice(-2);
      },
      set: function (v) {
        var mt = /^(\d{1,2}):(\d{2})/.exec(v || '');
        if (mt) {
          var H = parseInt(mt[1], 10);
          ap.value = H >= 12 ? 'PM' : 'AM';
          hh.value = String(H % 12 === 0 ? 12 : H % 12); mi.value = mt[2];
        } else { hh.value = ''; mi.value = ''; ap.value = 'AM'; }
      }
    });
    return wrap;
  }
  function fmt(n) { return (Math.round(n * 100) / 100).toLocaleString('en-US'); }
  function download(url, name) { var a = h('a', { href: url, download: name }); document.body.appendChild(a); a.click(); a.remove(); }
  function fileToImg(file, cb) {
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function () { cb(img, url); };
    img.src = url;
  }
  function canvasOut(img, w, hh, type, quality) {
    var c = document.createElement('canvas'); c.width = w; c.height = hh;
    c.getContext('2d').drawImage(img, 0, 0, w, hh);
    return c;
  }

  /* ---------- text tools ---------- */
  function tWordCounter(box) {
    var ta = area(8); ta.placeholder = 'Type or paste your text here…';
    var r = res(box);
    function upd() {
      var v = ta.value;
      var words = (v.match(/\S+/g) || []).length;
      var chars = v.length, noSp = v.replace(/\s/g, '').length;
      var sents = (v.match(/[.!?]+(\s|$)/g) || []).length;
      var paras = v.split(/\n\s*\n/).filter(function (p) { return p.trim(); }).length;
      r.innerHTML = '';
      r.appendChild(h('p', null, 'Words: ' + words + ' · Characters: ' + chars + ' · Characters (no spaces): ' + noSp));
      r.appendChild(h('p', null, 'Sentences: ' + sents + ' · Paragraphs: ' + paras + ' · Reading time: ~' + Math.max(1, Math.round(words / 200)) + ' min'));
    }
    ta.addEventListener('input', upd);
    box.appendChild(field('Your text', ta)); upd();
  }
  function tCharCounter(box) {
    var ta = area(6); ta.placeholder = 'Type or paste your text here…';
    var r = res(box);
    function upd() {
      var v = ta.value;
      var lines = v === '' ? 0 : v.split('\n').length;
      r.textContent = 'Characters: ' + v.length + ' · Without spaces: ' + v.replace(/\s/g, '').length + ' · Lines: ' + lines;
    }
    ta.addEventListener('input', upd);
    box.appendChild(field('Your text', ta)); upd();
  }
  function tCase(box) {
    var ta = area(6); ta.placeholder = 'Type or paste your text here…';
    var row = h('div');
    function conv(fn) { return function () { ta.value = fn(ta.value); }; }
    row.appendChild(btn('UPPERCASE', conv(function (v) { return v.toUpperCase(); })));
    row.appendChild(btn('lowercase', conv(function (v) { return v.toLowerCase(); })));
    row.appendChild(btn('Title Case', conv(function (v) { return v.toLowerCase().replace(/\b\w/g, function (c) { return c.toUpperCase(); }); })));
    row.appendChild(btn('Sentence case', conv(function (v) { return v.toLowerCase().replace(/(^\s*\w|[.!?]\s*\w)/g, function (c) { return c.toUpperCase(); }); })));
    row.appendChild(btn('Copy', function () { ta.select(); document.execCommand('copy'); }));
    box.appendChild(field('Your text', ta)); box.appendChild(row);
  }
  function tReverse(box) {
    var ta = area(5); var r = res(box);
    ta.addEventListener('input', function () { r.textContent = ta.value.split('').reverse().join(''); });
    box.appendChild(field('Your text', ta));
  }
  function tDedupe(box) {
    var ta = area(8); var r = res(box);
    function upd() {
      var seen = {}, out = [];
      ta.value.split('\n').forEach(function (l) { if (!seen[l]) { seen[l] = 1; out.push(l); } });
      r.textContent = out.join('\n');
    }
    ta.addEventListener('input', upd);
    box.appendChild(field('Lines (duplicates are removed in the result below)', ta));
  }
  function tLorem(box) {
    var n = num({ min: 1, max: 50, value: 3 });
    var r = res(box);
    var words = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum eu fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum'.split(' ');
    function gen() {
      var paras = [];
      for (var p = 0; p < (parseInt(n.value, 10) || 1); p++) {
        var s = [];
        for (var i = 0; i < 45; i++) s.push(words[Math.floor(Math.random() * words.length)]);
        var t = s.join(' '); paras.push(t.charAt(0).toUpperCase() + t.slice(1) + '.');
      }
      r.textContent = paras.join('\n\n');
    }
    n.addEventListener('input', gen);
    box.appendChild(field('Paragraphs', n)); gen();
  }
  function tBase64(box) {
    var ta = area(5); var r = res(box);
    function enc() { try { r.textContent = btoa(String.fromCharCode.apply(null, new TextEncoder().encode(ta.value))); } catch (e) { r.textContent = 'Error: ' + e.message; } }
    function dec() { try { var bin = atob(ta.value.trim()); var bytes = Uint8Array.from(bin, function (c) { return c.charCodeAt(0); }); r.textContent = new TextDecoder().decode(bytes); } catch (e) { r.textContent = 'Invalid Base64 input.'; } }
    var row = h('div'); row.appendChild(btn('Encode', enc)); row.appendChild(btn('Decode', dec));
    box.appendChild(field('Text / Base64', ta)); box.appendChild(row);
  }
  function tUrl(box) {
    var ta = area(4); var r = res(box);
    var row = h('div');
    row.appendChild(btn('Encode', function () { r.textContent = encodeURIComponent(ta.value); }));
    row.appendChild(btn('Decode', function () { try { r.textContent = decodeURIComponent(ta.value); } catch (e) { r.textContent = 'Invalid encoded input.'; } }));
    box.appendChild(field('Text / URL', ta)); box.appendChild(row);
  }
  function tJson(box) {
    var ta = area(8); ta.placeholder = 'Paste JSON here…'; var r = res(box);
    var row = h('div');
    row.appendChild(btn('Format', function () { try { r.textContent = JSON.stringify(JSON.parse(ta.value), null, 2); } catch (e) { r.textContent = 'Invalid JSON: ' + e.message; } }));
    row.appendChild(btn('Minify', function () { try { r.textContent = JSON.stringify(JSON.parse(ta.value)); } catch (e) { r.textContent = 'Invalid JSON: ' + e.message; } }));
    box.appendChild(field('JSON', ta)); box.appendChild(row);
  }
  function tHtmlMin(box) {
    var ta = area(8); ta.placeholder = 'Paste HTML here…'; var r = res(box);
    box.appendChild(field('HTML', ta));
    box.appendChild(btn('Minify', function () {
      r.textContent = ta.value.replace(/<!--[\s\S]*?-->/g, '').replace(/>\s+</g, '><').replace(/\s{2,}/g, ' ').trim();
    }));
  }

  /* ---------- calculators ---------- */
  function tAge(box) {
    var d = dateEntry();
    var r = res(box);
    function upd() {
      if (!d.value) {
        var any = Array.prototype.some.call(d.querySelectorAll('input'), function (i) { return i.value !== ''; });
        r.textContent = any ? 'Keep going — day, month, then the 4-digit year. The date must be a real calendar date.' : 'Type your date of birth — day, month, year.';
        return;
      }
      var a = TV.age(new Date(d.value + 'T00:00:00'), new Date());
      r.textContent = a ? ('You are ' + a.years + ' years, ' + a.months + ' months and ' + a.days + ' days old (' + a.totalDays.toLocaleString('en-US') + ' days in total).') : 'That date is in the future.';
    }
    d.addEventListener('input', upd);
    box.appendChild(field('Date of birth (day / month / year)', d)); upd();
  }
  function tBmi(box) {
    var w = num({ placeholder: 'e.g. 70', min: 1 }), ht = num({ placeholder: 'e.g. 170', min: 1 });
    var row = h('div', { 'class': 'row' }); row.appendChild(field('Weight (kg)', w)); row.appendChild(field('Height (cm)', ht));
    var r = res(box);
    function upd() {
      var kg = parseFloat(w.value), cm = parseFloat(ht.value);
      var b = TV.bmi(kg, cm);
      r.innerHTML = '';
      if (!b) { r.style.borderColor = ''; r.textContent = 'Enter your weight and height.'; return; }
      var m = cm / 100, lo = 18.5 * m * m, hi = 24.9 * m * m;
      var good = b.value >= 18.5 && b.value < 25;
      var col = good ? '#22c55e' : '#ef4444';
      r.style.borderColor = col;
      var big = h('div', { 'class': 'big' }, 'BMI ' + b.value); big.style.color = col;
      r.appendChild(big);
      r.appendChild(h('p', null, 'Category: ' + b.category + ' · Healthy weight for ' + cm + ' cm: ' + fmt(lo) + ' – ' + fmt(hi) + ' kg'));
      var advice;
      if (b.value >= 25) {
        advice = 'You need to lose about ' + fmt(kg - hi) + ' kg to reach the healthy range. Tip: a daily 30-minute walk and slightly smaller portions bring slow, steady results — about 0.5 kg a week is a healthy pace.';
      } else if (b.value < 18.5) {
        advice = 'You need to gain about ' + fmt(lo - kg) + ' kg to reach the healthy range. Tip: eat a little more at each meal — protein-rich foods like eggs, milk, nuts and lentils help you gain weight the healthy way.';
      } else {
        advice = 'Your weight is in the healthy range for your height. Tip: regular movement and balanced meals will help you stay right here.';
      }
      r.appendChild(h('p', null, advice));
    }
    w.addEventListener('input', upd); ht.addEventListener('input', upd);
    box.appendChild(row); upd();
  }
  function tLoan(box) {
    var a = num({ placeholder: 'e.g. 100000' }), rate = num({ placeholder: 'e.g. 5' }), yrs = num({ placeholder: 'e.g. 5' });
    var row = h('div', { 'class': 'row' });
    row.appendChild(field('Loan amount', a)); row.appendChild(field('Interest rate (% / year)', rate)); row.appendChild(field('Term (years)', yrs));
    var r = res(box);
    function upd() {
      var L = TV.loan(parseFloat(a.value), parseFloat(rate.value), parseFloat(yrs.value));
      r.textContent = L ? ('Monthly payment: ' + fmt(L.monthly) + ' · Total repayment: ' + fmt(L.total) + ' · Total interest: ' + fmt(L.interest)) : 'Enter the amount and term.';
    }
    [a, rate, yrs].forEach(function (i) { i.addEventListener('input', upd); });
    box.appendChild(row); upd();
  }
  function tPct(box) {
    var x1 = num({ placeholder: '%' }), y1 = num({ placeholder: 'of number' });
    var x2 = num({ placeholder: 'number' }), y2 = num({ placeholder: 'of number' });
    var a3 = num({ placeholder: 'from' }), b3 = num({ placeholder: 'to' });
    var r = res(box);
    function upd() {
      var out = [];
      if (x1.value && y1.value) out.push(x1.value + '% of ' + y1.value + ' = ' + fmt(TV.pctOf(parseFloat(x1.value), parseFloat(y1.value))));
      var wp = TV.whatPct(parseFloat(x2.value), parseFloat(y2.value));
      if (x2.value && y2.value && wp !== null) out.push(x2.value + ' is ' + fmt(wp) + '% of ' + y2.value);
      var pc = TV.pctChange(parseFloat(a3.value), parseFloat(b3.value));
      if (a3.value && b3.value && pc !== null) out.push('Change ' + a3.value + ' → ' + b3.value + ': ' + (pc >= 0 ? '+' : '') + fmt(pc) + '%');
      r.textContent = out.length ? out.join('  ·  ') : 'Fill any row to calculate.';
    }
    [x1, y1, x2, y2, a3, b3].forEach(function (i) { i.addEventListener('input', upd); });
    var r1 = h('div', { 'class': 'row' }); r1.appendChild(field('What is', x1)); r1.appendChild(field('% of', y1));
    var r2 = h('div', { 'class': 'row' }); r2.appendChild(field('What % is', x2)); r2.appendChild(field('of', y2));
    var r3 = h('div', { 'class': 'row' }); r3.appendChild(field('Percentage change from', a3)); r3.appendChild(field('to', b3));
    box.appendChild(r1); box.appendChild(r2); box.appendChild(r3); upd();
  }
  function tDiscount(box) {
    var p = num({ placeholder: 'e.g. 250' }), pc = num({ placeholder: 'e.g. 20' });
    var row = h('div', { 'class': 'row' }); row.appendChild(field('Original price', p)); row.appendChild(field('Discount (%)', pc));
    var r = res(box);
    function upd() {
      if (!p.value || !pc.value) { r.textContent = 'Enter the price and discount.'; return; }
      var d = TV.discount(parseFloat(p.value), parseFloat(pc.value));
      r.textContent = 'You save ' + fmt(d.off) + ' · Final price: ' + fmt(d.final);
    }
    p.addEventListener('input', upd); pc.addEventListener('input', upd);
    box.appendChild(row); upd();
  }
  function tUnit(box) {
    var cats = {
      Length: { m: 1, km: 1000, cm: 0.01, mm: 0.001, mi: 1609.344, yd: 0.9144, ft: 0.3048, in: 0.0254 },
      Weight: { kg: 1, g: 0.001, lb: 0.453592, oz: 0.0283495, t: 1000 },
      Temperature: null
    };
    var cat = h('select'); Object.keys(cats).forEach(function (c) { cat.appendChild(h('option', { value: c }, c)); });
    var from = h('select'), to = h('select'), val = num({ placeholder: 'Value' });
    var r = res(box);
    function fillUnits() {
      from.innerHTML = ''; to.innerHTML = '';
      var units = cats[cat.value] ? Object.keys(cats[cat.value]) : ['°C', '°F', 'K'];
      units.forEach(function (u) { from.appendChild(h('option', { value: u }, u)); to.appendChild(h('option', { value: u }, u)); });
      to.selectedIndex = 1;
    }
    function upd() {
      var v = parseFloat(val.value);
      if (isNaN(v)) { r.textContent = 'Enter a value.'; return; }
      var out;
      if (cat.value === 'Temperature') {
        var c = from.value === '°C' ? v : from.value === '°F' ? (v - 32) * 5 / 9 : v - 273.15;
        out = to.value === '°C' ? c : to.value === '°F' ? c * 9 / 5 + 32 : c + 273.15;
      } else {
        out = v * cats[cat.value][from.value] / cats[cat.value][to.value];
      }
      r.textContent = fmt(v) + ' ' + from.value + ' = ' + fmt(out) + ' ' + to.value;
    }
    cat.addEventListener('change', function () { fillUnits(); upd(); });
    [from, to].forEach(function (s) { s.addEventListener('change', upd); });
    val.addEventListener('input', upd);
    var row = h('div', { 'class': 'row' });
    row.appendChild(field('Category', cat)); row.appendChild(field('From', from)); row.appendChild(field('To', to)); row.appendChild(field('Value', val));
    box.appendChild(row); fillUnits(); upd();
  }
  function tColor(box) {
    var pick = h('input', {}); pick.type = 'color'; pick.value = '#cfa14f';
    var hex = txt({ value: '#cfa14f' });
    var r = res(box);
    function upd(src) {
      var v = (src === 'pick' ? pick.value : hex.value).trim();
      if (!/^#?[0-9a-fA-F]{6}$/.test(v)) { r.textContent = 'Enter a 6-digit hex colour like #cfa14f.'; return; }
      if (v.charAt(0) !== '#') v = '#' + v;
      pick.value = v; hex.value = v;
      var R = parseInt(v.slice(1, 3), 16), G = parseInt(v.slice(3, 5), 16), B = parseInt(v.slice(5, 7), 16);
      var mx = Math.max(R, G, B) / 255, mn = Math.min(R, G, B) / 255, l = (mx + mn) / 2, d = mx - mn;
      var s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
      var hue = 0;
      if (d !== 0) {
        if (mx === R / 255) hue = 60 * (((G - B) / 255 / d) % 6);
        else if (mx === G / 255) hue = 60 * ((B - R) / 255 / d + 2);
        else hue = 60 * ((R - G) / 255 / d + 4);
      }
      if (hue < 0) hue += 360;
      r.textContent = 'HEX ' + v.toUpperCase() + ' · RGB rgb(' + R + ', ' + G + ', ' + B + ') · HSL hsl(' + Math.round(hue) + ', ' + Math.round(s * 100) + '%, ' + Math.round(l * 100) + '%)';
    }
    pick.addEventListener('input', function () { upd('pick'); });
    hex.addEventListener('input', function () { upd('hex'); });
    var row = h('div', { 'class': 'row' }); row.appendChild(field('Pick a colour', pick)); row.appendChild(field('Hex code', hex));
    box.appendChild(row); upd('pick');
  }
  function tRandomNum(box) {
    var mn = num({ value: 1 }), mx = num({ value: 100 }), ct = num({ value: 1, min: 1, max: 100 });
    var row = h('div', { 'class': 'row' });
    row.appendChild(field('Min', mn)); row.appendChild(field('Max', mx)); row.appendChild(field('How many', ct));
    var r = res(box);
    box.appendChild(row);
    box.appendChild(btn('Generate', function () {
      var a = parseInt(mn.value, 10), b = parseInt(mx.value, 10), c = Math.min(100, parseInt(ct.value, 10) || 1), out = [];
      if (isNaN(a) || isNaN(b) || b < a) { r.textContent = 'Check the range.'; return; }
      for (var i = 0; i < c; i++) out.push(Math.floor(Math.random() * (b - a + 1)) + a);
      r.textContent = out.join(', ');
    }));
  }
  function tPassword(box) {
    var len = num({ value: 16, min: 4, max: 64 });
    var r = res(box);
    box.appendChild(field('Length', len));
    box.appendChild(btn('Generate password', function () {
      var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%^&*';
      var out = '';
      var buf = new Uint32Array(parseInt(len.value, 10) || 16);
      crypto.getRandomValues(buf);
      for (var i = 0; i < buf.length; i++) out += chars[buf[i] % chars.length];
      r.textContent = out;
    }));
  }

  /* ---------- image tools ---------- */
  function imgFile(box, onImg, extra) {
    var f = h('input', {}); f.type = 'file'; f.accept = 'image/*';
    f.addEventListener('change', function () { if (f.files[0]) fileToImg(f.files[0], function (img, url) { onImg(img, url, f.files[0]); }); });
    box.appendChild(field('Choose an image', f));
    if (extra) extra();
  }
  function tImgPreview(box) {
    var r = res(box);
    imgFile(box, function (img, url, file) {
      r.innerHTML = '';
      var p = h('img', { src: url, alt: 'Preview' }); p.style.maxWidth = '100%'; p.style.borderRadius = '10px';
      r.appendChild(p);
      r.appendChild(h('p', null, file.name + ' · ' + img.naturalWidth + ' × ' + img.naturalHeight + ' px · ' + Math.round(file.size / 1024) + ' KB · ' + (file.type || 'image')));
    });
  }
  function tImgConvert(box, type, label, bgWhite) {
    var r = res(box); var cur = null;
    imgFile(box, function (img, url) {
      cur = img; r.innerHTML = '';
      var p = h('img', { src: url, alt: 'Preview' }); p.style.maxWidth = '100%'; p.style.borderRadius = '10px'; r.appendChild(p);
    });
    box.appendChild(btn('Convert & download ' + label, function () {
      if (!cur) { r.textContent = 'Choose an image first.'; return; }
      var c = document.createElement('canvas'); c.width = cur.naturalWidth; c.height = cur.naturalHeight;
      var cx = c.getContext('2d');
      if (bgWhite) { cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, c.width, c.height); }
      cx.drawImage(cur, 0, 0);
      download(c.toDataURL(type, 0.92), 'converted.' + label.toLowerCase());
    }));
  }
  function tImgResize(box) {
    var w = num({ placeholder: 'Width px' }), keep = h('input', {}); keep.type = 'checkbox'; keep.checked = true;
    var r = res(box); var cur = null;
    imgFile(box, function (img, url) {
      cur = img; if (!w.value) w.value = img.naturalWidth;
      r.textContent = 'Original: ' + img.naturalWidth + ' × ' + img.naturalHeight + ' px';
    });
    var row = h('div', { 'class': 'row' }); row.appendChild(field('New width (px)', w));
    var kl = h('label', null, 'Keep aspect ratio '); kl.appendChild(keep); row.appendChild(kl);
    box.appendChild(row);
    box.appendChild(btn('Resize & download', function () {
      if (!cur) { r.textContent = 'Choose an image first.'; return; }
      var nw = parseInt(w.value, 10) || cur.naturalWidth;
      var nh = keep.checked ? Math.round(cur.naturalHeight * nw / cur.naturalWidth) : cur.naturalHeight;
      download(canvasOut(cur, nw, nh, 'image/png').toDataURL('image/png'), 'resized.png');
    }));
  }
  function tImgCompress(box) {
    var q = h('input', {}); q.type = 'range'; q.min = 10; q.max = 95; q.value = 70;
    var r = res(box); var cur = null, orig = 0;
    imgFile(box, function (img, url, file) {
      cur = img; orig = file.size;
      r.textContent = 'Original: ' + Math.round(orig / 1024) + ' KB · ' + img.naturalWidth + ' × ' + img.naturalHeight + ' px';
    });
    box.appendChild(field('Quality', q));
    box.appendChild(btn('Compress & download JPG', function () {
      if (!cur) { r.textContent = 'Choose an image first.'; return; }
      var url = canvasOut(cur, cur.naturalWidth, cur.naturalHeight, 'image/jpeg').toDataURL('image/jpeg', parseInt(q.value, 10) / 100);
      var approx = Math.round((url.length - 23) * 3 / 4 / 1024);
      r.textContent = 'Compressed size ≈ ' + approx + ' KB (was ' + Math.round(orig / 1024) + ' KB)';
      download(url, 'compressed.jpg');
    }));
  }
  function tImgBg(box) {
    var pick = h('input', {}); pick.type = 'color'; pick.value = '#ffffff';
    var r = res(box); var cur = null;
    imgFile(box, function (img, url) {
      cur = img; r.innerHTML = '';
      var p = h('img', { src: url, alt: 'Preview' }); p.style.maxWidth = '100%'; r.appendChild(p);
    });
    box.appendChild(field('New background colour', pick));
    box.appendChild(btn('Apply & download PNG', function () {
      if (!cur) { r.textContent = 'Choose an image first (works best with transparent PNGs).'; return; }
      var c = document.createElement('canvas'); c.width = cur.naturalWidth; c.height = cur.naturalHeight;
      var cx = c.getContext('2d'); cx.fillStyle = pick.value; cx.fillRect(0, 0, c.width, c.height); cx.drawImage(cur, 0, 0);
      download(c.toDataURL('image/png'), 'new-background.png');
    }));
  }
  function tImgCrop(box) {
    var sel = h('select');
    [['Original', 0], ['Square 1:1', 1], ['Portrait 4:5', 0.8], ['Landscape 16:9', 16 / 9], ['Story 9:16', 9 / 16]].forEach(function (o) {
      sel.appendChild(h('option', { value: o[1] }, o[0]));
    });
    var r = res(box); var cur = null;
    imgFile(box, function (img, url) {
      cur = img; r.innerHTML = '';
      var p = h('img', { src: url, alt: 'Preview' }); p.style.maxWidth = '100%'; r.appendChild(p);
    });
    box.appendChild(field('Crop shape (centre crop)', sel));
    box.appendChild(btn('Crop & download', function () {
      if (!cur) { r.textContent = 'Choose an image first.'; return; }
      var ratio = parseFloat(sel.value);
      var W = cur.naturalWidth, H = cur.naturalHeight, cw = W, ch = H;
      if (ratio > 0) { if (W / H > ratio) cw = Math.round(H * ratio); else ch = Math.round(W / ratio); }
      var c = document.createElement('canvas'); c.width = cw; c.height = ch;
      c.getContext('2d').drawImage(cur, (W - cw) / 2, (H - ch) / 2, cw, ch, 0, 0, cw, ch);
      download(c.toDataURL('image/png'), 'cropped.png');
    }));
  }
  function tQr(box) {
    var t = txt({ placeholder: 'Type text or a link…' });
    var wrap = h('div', { 'class': 'qr' }); box.appendChild(field('Text or URL', t)); box.appendChild(wrap);
    function gen() {
      wrap.innerHTML = '';
      if (!t.value) { wrap.textContent = 'Type something to make a QR code.'; return; }
      if (typeof qrcode === 'undefined') { wrap.textContent = 'QR library could not load — check your connection and refresh.'; return; }
      try {
        var qr = qrcode(0, 'M'); qr.addData(t.value); qr.make();
        wrap.innerHTML = qr.createSvgTag({ cellSize: 6, margin: 8 });
      } catch (e) { wrap.textContent = 'That text is too long for one QR code.'; }
    }
    t.addEventListener('input', gen); gen();
  }
  function tSciCalc(box) {
    var disp = txt({ readonly: '' }); disp.style.fontSize = '1.3rem'; disp.style.textAlign = 'right';
    box.appendChild(disp);
    var keys = ['7', '8', '9', '÷', '(', ')', '4', '5', '6', '×', 'sin', 'cos', '1', '2', '3', '−', 'tan', '√', '0', '.', '%', '+', 'π', 'C', '⌫', '='];
    var grid = h('div', { 'class': 'keys' }); grid.style.gridTemplateColumns = 'repeat(6,1fr)';
    keys.forEach(function (k) {
      var b = h('button', { type: 'button' }, k);
      b.addEventListener('click', function () {
        if (k === 'C') disp.value = '';
        else if (k === '⌫') disp.value = disp.value.slice(0, -1);
        else if (k === '=') {
          try {
            var e = disp.value.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/π/g, 'Math.PI')
              .replace(/√/g, 'Math.sqrt').replace(/sin/g, 'Math.sin').replace(/cos/g, 'Math.cos').replace(/tan/g, 'Math.tan');
            if (!/^[0-9+\-*/().,%\sA-Za-z]*$/.test(e)) throw new Error('bad');
            var v = Function('"use strict";return(' + e + ')')();
            disp.value = (typeof v === 'number') ? String(Math.round(v * 1e12) / 1e12) : 'Error';
          } catch (err) { disp.value = 'Error'; }
        } else disp.value += k;
      });
      grid.appendChild(b);
    });
    box.appendChild(grid);
  }
  function tStopwatch(box) {
    var disp = h('div', { 'class': 'big' }, '00:00.0');
    var laps = res(box);
    var t0 = 0, elapsed = 0, timer = null;
    function show(ms) {
      var m = Math.floor(ms / 60000), s = Math.floor(ms / 1000) % 60, ds = Math.floor(ms / 100) % 10;
      disp.textContent = (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s + '.' + ds;
    }
    var row = h('div');
    row.appendChild(btn('Start', function () {
      if (timer) return; t0 = Date.now() - elapsed;
      timer = setInterval(function () { elapsed = Date.now() - t0; show(elapsed); }, 50);
    }));
    row.appendChild(btn('Pause', function () { clearInterval(timer); timer = null; }));
    row.appendChild(btn('Lap', function () { var p = h('p', null, 'Lap: ' + disp.textContent); laps.appendChild(p); }));
    row.appendChild(btn('Reset', function () { clearInterval(timer); timer = null; elapsed = 0; show(0); laps.innerHTML = ''; }));
    box.appendChild(h('h3', null, 'Stopwatch')); box.appendChild(disp); box.appendChild(row);
    var mins = num({ placeholder: 'Minutes', min: 0 });
    var tdisp = h('div', { 'class': 'big' }, '00:00');
    var trem = 0, ttimer = null;
    function tshow() { var m = Math.floor(trem / 60), s = trem % 60; tdisp.textContent = (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s; }
    var trow = h('div');
    trow.appendChild(btn('Start timer', function () {
      if (ttimer) return;
      if (trem <= 0) trem = (parseInt(mins.value, 10) || 0) * 60;
      tshow();
      ttimer = setInterval(function () {
        trem--; tshow();
        if (trem <= 0) {
          clearInterval(ttimer); ttimer = null;
          try { var ac = new (window.AudioContext || window.webkitAudioContext)(); var o = ac.createOscillator(); o.connect(ac.destination); o.start(); setTimeout(function () { o.stop(); }, 600); } catch (e) {}
          tdisp.textContent = 'Done!';
        }
      }, 1000);
    }));
    trow.appendChild(btn('Pause timer', function () { clearInterval(ttimer); ttimer = null; }));
    trow.appendChild(btn('Reset timer', function () { clearInterval(ttimer); ttimer = null; trem = 0; tshow(); }));
    box.appendChild(h('h3', null, 'Countdown timer'));
    box.appendChild(field('Minutes', mins)); box.appendChild(tdisp); box.appendChild(trow);
  }

  function tImgToPdf(box) {
    var out = res(box);
    var file = h('input', { type: 'file', accept: 'image/*', multiple: 'multiple' });
    var note = h('p', null, 'No images chosen yet.');
    file.addEventListener('change', function () { note.textContent = file.files.length ? file.files.length + ' image(s) selected.' : 'No images chosen yet.'; });
    box.appendChild(field('Choose images (JPG / PNG)', file));
    box.appendChild(note);
    box.appendChild(btn('Convert to PDF', function () {
      if (!file.files.length) { out.textContent = 'Please choose at least one image first.'; return; }
      if (!window.jspdf || !window.jspdf.jsPDF) { out.textContent = 'The PDF library is still loading — please try again in a few seconds.'; return; }
      out.textContent = 'Building your PDF…';
      var doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
      var files = Array.prototype.slice.call(file.files);
      function next(i) {
        if (i >= files.length) { doc.save('gearqo-images.pdf'); out.textContent = 'Done — your PDF (' + files.length + ' page' + (files.length > 1 ? 's' : '') + ') has downloaded.'; return; }
        var rd = new FileReader();
        rd.onload = function () {
          var img = new Image();
          img.onload = function () {
            if (i > 0) doc.addPage('a4', 'portrait');
            var W = 210, H = 297, m = 10;
            var sc = Math.min((W - 2 * m) / img.width, (H - 2 * m) / img.height);
            var w = img.width * sc, hh = img.height * sc;
            doc.addImage(rd.result, files[i].type.indexOf('png') > -1 ? 'PNG' : 'JPEG', (W - w) / 2, (H - hh) / 2, w, hh);
            next(i + 1);
          };
          img.src = rd.result;
        };
        rd.readAsDataURL(files[i]);
      }
      next(0);
    }));
  }
  function tPdfToImg(box) {
    var out = res(box);
    var file = h('input', { type: 'file', accept: 'application/pdf,.pdf' });
    var fmt = h('select');
    fmt.appendChild(h('option', { value: 'image/png' }, 'PNG'));
    fmt.appendChild(h('option', { value: 'image/jpeg' }, 'JPG'));
    box.appendChild(field('Choose a PDF file', file));
    box.appendChild(field('Image format', fmt));
    box.appendChild(btn('Convert pages to images', function () {
      if (!file.files.length) { out.textContent = 'Please choose a PDF file first.'; return; }
      if (!window.pdfjsLib) { out.textContent = 'The PDF library is still loading — please try again in a few seconds.'; return; }
      out.textContent = 'Reading your PDF…';
      file.files[0].arrayBuffer().then(function (buf) { return window.pdfjsLib.getDocument({ data: buf }).promise; }).then(function (pdf) {
        out.innerHTML = '';
        var chain = Promise.resolve();
        function mkPage(p) {
          chain = chain.then(function () {
            return pdf.getPage(p).then(function (page) {
              var vp = page.getViewport({ scale: 2 });
              var cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
              return page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise.then(function () {
                var type = fmt.value, ext = type === 'image/png' ? 'png' : 'jpg';
                var url = cv.toDataURL(type, 0.92);
                var wrap = h('div');
                wrap.appendChild(h('img', { src: url, style: 'max-width:100%;border:1px solid #333;border-radius:8px' }));
                var a = h('a', { href: url, download: 'page-' + p + '.' + ext, 'class': 'btn' }, 'Download page ' + p);
                var pp = h('p'); pp.appendChild(a); wrap.appendChild(pp);
                out.appendChild(wrap);
              });
            });
          });
        }
        for (var p = 1; p <= pdf.numPages; p++) mkPage(p);
        chain.then(function () { out.insertBefore(h('p', null, 'Done — ' + pdf.numPages + ' page(s) converted.'), out.firstChild); });
      }).catch(function () { out.textContent = 'Sorry — that PDF could not be read.'; });
    }));
  }

  var COUNTRIES = [["Afghanistan","Kabul","Afghani"],["Argentina","Buenos Aires","Peso"],["Australia","Canberra","Australian Dollar"],["Austria","Vienna","Euro"],["Bahrain","Manama","Bahraini Dinar"],["Bangladesh","Dhaka","Taka"],["Belgium","Brussels","Euro"],["Brazil","Brasilia","Real"],["Bulgaria","Sofia","Lev"],["Canada","Ottawa","Canadian Dollar"],["Chile","Santiago","Peso"],["China","Beijing","Yuan"],["Colombia","Bogota","Peso"],["Croatia","Zagreb","Euro"],["Czechia","Prague","Koruna"],["Denmark","Copenhagen","Danish Krone"],["Egypt","Cairo","Egyptian Pound"],["Ethiopia","Addis Ababa","Birr"],["Finland","Helsinki","Euro"],["France","Paris","Euro"],["Georgia","Tbilisi","Lari"],["Germany","Berlin","Euro"],["Ghana","Accra","Cedi"],["Greece","Athens","Euro"],["Hungary","Budapest","Forint"],["Iceland","Reykjavik","Icelandic Krona"],["India","New Delhi","Indian Rupee"],["Indonesia","Jakarta","Rupiah"],["Iran","Tehran","Rial"],["Iraq","Baghdad","Iraqi Dinar"],["Ireland","Dublin","Euro"],["Israel","Jerusalem","Shekel"],["Italy","Rome","Euro"],["Japan","Tokyo","Yen"],["Jordan","Amman","Jordanian Dinar"],["Kazakhstan","Astana","Tenge"],["Kenya","Nairobi","Kenyan Shilling"],["Kuwait","Kuwait City","Kuwaiti Dinar"],["Lebanon","Beirut","Lebanese Pound"],["Malaysia","Kuala Lumpur","Ringgit"],["Maldives","Male","Rufiyaa"],["Mexico","Mexico City","Mexican Peso"],["Morocco","Rabat","Dirham"],["Myanmar","Naypyidaw","Kyat"],["Nepal","Kathmandu","Nepalese Rupee"],["Netherlands","Amsterdam","Euro"],["New Zealand","Wellington","New Zealand Dollar"],["Nigeria","Abuja","Naira"],["Norway","Oslo","Norwegian Krone"],["Oman","Muscat","Omani Rial"],["Pakistan","Islamabad","Pakistani Rupee"],["Palestine","Ramallah","Shekel"],["Peru","Lima","Sol"],["Philippines","Manila","Philippine Peso"],["Poland","Warsaw","Zloty"],["Portugal","Lisbon","Euro"],["Qatar","Doha","Qatari Riyal"],["Romania","Bucharest","Leu"],["Russia","Moscow","Ruble"],["Saudi Arabia","Riyadh","Saudi Riyal"],["Singapore","Singapore","Singapore Dollar"],["South Africa","Pretoria","Rand"],["South Korea","Seoul","Won"],["Spain","Madrid","Euro"],["Sri Lanka","Sri Jayawardenepura Kotte","Sri Lankan Rupee"],["Sudan","Khartoum","Sudanese Pound"],["Sweden","Stockholm","Swedish Krona"],["Switzerland","Bern","Swiss Franc"],["Syria","Damascus","Syrian Pound"],["Taiwan","Taipei","Taiwan Dollar"],["Tanzania","Dodoma","Tanzanian Shilling"],["Thailand","Bangkok","Baht"],["Turkey","Ankara","Turkish Lira"],["Uganda","Kampala","Ugandan Shilling"],["Ukraine","Kyiv","Hryvnia"],["United Arab Emirates","Abu Dhabi","UAE Dirham"],["United Kingdom","London","Pound Sterling"],["United States","Washington, D.C.","US Dollar"],["Uzbekistan","Tashkent","Som"],["Vietnam","Hanoi","Dong"],["Yemen","Sanaa","Yemeni Rial"],["Zimbabwe","Harare","Zimbabwe Dollar"],["Algeria","Algiers","Algerian Dinar"],["Angola","Luanda","Kwanza"],["Azerbaijan","Baku","Manat"],["Belarus","Minsk","Belarusian Ruble"],["Bhutan","Thimphu","Ngultrum"],["Bolivia","Sucre","Boliviano"],["Cambodia","Phnom Penh","Riel"],["Cameroon","Yaounde","Central African Franc"],["Cuba","Havana","Cuban Peso"],["Cyprus","Nicosia","Euro"],["Ecuador","Quito","US Dollar"],["Estonia","Tallinn","Euro"],["Fiji","Suva","Fijian Dollar"],["Guatemala","Guatemala City","Quetzal"],["Honduras","Tegucigalpa","Lempira"],["Jamaica","Kingston","Jamaican Dollar"],["Kyrgyzstan","Bishkek","Som"],["Laos","Vientiane","Kip"],["Latvia","Riga","Euro"],["Libya","Tripoli","Libyan Dinar"],["Lithuania","Vilnius","Euro"],["Madagascar","Antananarivo","Ariary"],["Mali","Bamako","West African Franc"],["Mauritius","Port Louis","Mauritian Rupee"],["Mongolia","Ulaanbaatar","Tugrik"],["Mozambique","Maputo","Metical"],["Namibia","Windhoek","Namibian Dollar"],["Nicaragua","Managua","Cordoba"],["Panama","Panama City","Balboa"],["Paraguay","Asuncion","Guarani"],["Rwanda","Kigali","Rwandan Franc"],["Senegal","Dakar","West African Franc"],["Serbia","Belgrade","Serbian Dinar"],["Slovakia","Bratislava","Euro"],["Slovenia","Ljubljana","Euro"],["Somalia","Mogadishu","Somali Shilling"],["Tajikistan","Dushanbe","Somoni"],["Tunisia","Tunis","Tunisian Dinar"],["Turkmenistan","Ashgabat","Turkmen Manat"],["Uruguay","Montevideo","Uruguayan Peso"],["Venezuela","Caracas","Bolivar"],["Zambia","Lusaka","Kwacha"]];
  function tCalendar(box) {
    var out = res(box);
    var now = new Date(); var cur = new Date(now.getFullYear(), now.getMonth(), 1);
    var title = h('div', { 'class': 'big' }, '');
    var grid = h('div', { style: 'display:grid;grid-template-columns:repeat(7,1fr);gap:4px;text-align:center' });
    function render() {
      var y = cur.getFullYear(), m = cur.getMonth();
      var names = ['January','February','March','April','May','June','July','August','September','October','November','December'];
      title.textContent = names[m] + ' ' + y;
      grid.innerHTML = '';
      ['Su','Mo','Tu','We','Th','Fr','Sa'].forEach(function (d) { grid.appendChild(h('div', { style: 'font-weight:700;color:var(--gold,#cfa14f);padding:4px 0' }, d)); });
      var first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate();
      for (var i = 0; i < first; i++) grid.appendChild(h('div', null, ''));
      for (var d = 1; d <= days; d++) {
        var isToday = (d === now.getDate() && m === now.getMonth() && y === now.getFullYear());
        grid.appendChild(h('div', { style: 'padding:7px 0;border-radius:8px;' + (isToday ? 'background:linear-gradient(180deg,#f7e7bb,#cfa14f);color:#171106;font-weight:800' : 'background:rgba(255,255,255,.05)') }, String(d)));
      }
    }
    var row = h('div');
    row.appendChild(btn('‹ Prev', function () { cur.setMonth(cur.getMonth() - 1); render(); }));
    row.appendChild(btn('Today', function () { cur = new Date(now.getFullYear(), now.getMonth(), 1); render(); }));
    row.appendChild(btn('Next ›', function () { cur.setMonth(cur.getMonth() + 1); render(); }));
    box.appendChild(title); box.appendChild(grid); box.appendChild(row);
    out.textContent = 'Today is highlighted in gold.';
    render();
  }
  function tTranslator(box) {
    var out = res(box);
    var src = h('textarea', { rows: '4', maxlength: '500', placeholder: 'Type or paste text (up to 500 characters)…' });
    var langs = [['en','English'],['ta','Tamil'],['hi','Hindi'],['ml','Malayalam'],['te','Telugu'],['kn','Kannada'],['ar','Arabic'],['ur','Urdu'],['bn','Bengali'],['fr','French'],['es','Spanish'],['de','German'],['it','Italian'],['tr','Turkish'],['ru','Russian'],['zh-CN','Chinese'],['ja','Japanese'],['ko','Korean'],['id','Indonesian'],['si','Sinhala']];
    function sel(def) { var s = h('select'); langs.forEach(function (L) { s.appendChild(h('option', { value: L[0] }, L[1])); }); s.value = def; return s; }
    var from = sel('en'), to = sel('ta');
    box.appendChild(field('Your text', src));
    var row = h('div'); row.appendChild(field('From', from)); row.appendChild(field('To', to)); box.appendChild(row);
    box.appendChild(btn('Swap languages', function () { var v = from.value; from.value = to.value; to.value = v; }));
    box.appendChild(btn('Translate', function () {
      var q = src.value.trim();
      if (!q) { out.textContent = 'Please type some text first.'; return; }
      out.textContent = 'Translating…';
      fetch('https://api.mymemory.translated.net/get?q=' + encodeURIComponent(q) + '&langpair=' + encodeURIComponent(from.value) + '|' + encodeURIComponent(to.value))
        .then(function (r) { return r.json(); })
        .then(function (j) { var t = j && j.responseData && j.responseData.translatedText; out.textContent = t || 'No translation returned — please try again.'; })
        .catch(function () { out.textContent = 'Translation service did not respond — please check your connection and try again.'; });
    }));
    var note = h('p', null, 'Free translation by MyMemory. For important documents, always double-check the result.');
    box.appendChild(note);
  }
  function tCurrency(box) {
    var out = res(box);
    var amt = num({ placeholder: 'Amount', step: 'any', value: '100' });
    var curs = ['USD','AED','INR','EUR','GBP','SAR','QAR','KWD','OMR','BHD','PKR','BDT','LKR','NPR','PHP','IDR','MYR','SGD','AUD','CAD','JPY','CNY','TRY','EGP','ZAR','NGN','KES','THB','VND','KRW'];
    function sel(def) { var s = h('select'); curs.forEach(function (c) { s.appendChild(h('option', { value: c }, c)); }); s.value = def; return s; }
    var from = sel('USD'), to = sel('INR');
    box.appendChild(field('Amount', amt));
    var row = h('div'); row.appendChild(field('From', from)); row.appendChild(field('To', to)); box.appendChild(row);
    box.appendChild(btn('Convert', function () {
      var a = parseFloat(amt.value);
      if (!(a > 0)) { out.textContent = 'Please enter an amount.'; return; }
      out.textContent = 'Fetching the latest rate…';
      function use(rates, date) {
        var r = rates[to.value];
        if (!r) { out.textContent = 'Rate not available for ' + to.value + '.'; return; }
        out.textContent = a.toLocaleString() + ' ' + from.value + ' = ' + (a * r).toLocaleString(undefined, { maximumFractionDigits: 2 }) + ' ' + to.value + '  ·  1 ' + from.value + ' = ' + r + ' ' + to.value + (date ? '  ·  rates: ' + date : '');
      }
      fetch('https://open.er-api.com/v6/latest/' + from.value).then(function (r) { return r.json(); }).then(function (j) {
        if (j && j.conversion_rates) use(j.conversion_rates, j.time_last_update_utc ? j.time_last_update_utc.slice(0, 16) : '');
        else throw new Error('bad');
      }).catch(function () {
        fetch('https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/' + from.value.toLowerCase() + '.json').then(function (r) { return r.json(); }).then(function (j) {
          var base = j[from.value.toLowerCase()] || {}; var rates = {}; curs.forEach(function (c) { if (base[c.toLowerCase()]) rates[c] = base[c.toLowerCase()]; });
          use(rates, j.date || '');
        }).catch(function () { out.textContent = 'Rates could not be loaded — please check your connection and try again.'; });
      });
    }));
  }
  function tCapital(box) {
    var out = res(box);
    var q = h('input', { type: 'text', placeholder: 'Type a country name… e.g. Japan' });
    q.addEventListener('input', function () {
      var v = q.value.trim().toLowerCase();
      if (!v) { out.textContent = 'Type a country name to see its capital.'; return; }
      var hits = COUNTRIES.filter(function (c) { return c[0].toLowerCase().indexOf(v) > -1; }).slice(0, 6);
      if (!hits.length) { out.textContent = 'No country found with that name.'; return; }
      out.innerHTML = '';
      hits.forEach(function (c) {
        var p = h('p'); p.appendChild(h('b', null, c[0] + ' — capital: ')); p.appendChild(document.createTextNode(c[1] + ' · currency: ' + c[2]));
        out.appendChild(p);
      });
    });
    box.appendChild(field('Country', q));
    out.textContent = 'Type a country name to see its capital.';
  }

  function lines(out, arr) { out.innerHTML=''; arr.forEach(function(t){ out.appendChild(h('p',null,t)); }); }
  function tConcreteMix(box) {
    var out = res(box);
    var vol = num({ placeholder: 'Wet volume', step: 'any', value: '1' });
    var grade = h('select');
    [['M5 (1 : 5 : 10)',1,5,10],['M7.5 (1 : 4 : 8)',1,4,8],['M10 (1 : 3 : 6)',1,3,6],['M15 (1 : 2 : 4)',1,2,4],['M20 (1 : 1.5 : 3)',1,1.5,3],['M25 (1 : 1 : 2)',1,1,2]].forEach(function(g){ grade.appendChild(h('option',{value:g[1]+':'+g[2]+':'+g[3]},g[0])); });
    grade.value='1:1.5:3';
    box.appendChild(field('Wet volume of concrete (m\u00B3)', vol));
    box.appendChild(field('Concrete grade', grade));
    box.appendChild(btn('Calculate materials', function(){
      var v=parseFloat(vol.value); if(!(v>0)){ out.textContent='Please enter the volume.'; return; }
      var p=grade.value.split(':').map(Number), sum=p[0]+p[1]+p[2], dry=v*1.54;
      var cemM3=dry*p[0]/sum, cemKg=cemM3*1440, bags=cemKg/50;
      var sand=dry*p[1]/sum, agg=dry*p[2]/sum, water=cemKg*0.5;
      lines(out,['Dry volume: '+dry.toFixed(2)+' m\u00B3','Cement: '+bags.toFixed(1)+' bags ('+Math.ceil(bags)+' bags rounded up) \u00B7 '+cemKg.toFixed(0)+' kg','Sand: '+sand.toFixed(2)+' m\u00B3 ('+(sand*35.3147).toFixed(1)+' ft\u00B3)','Aggregate: '+agg.toFixed(2)+' m\u00B3 ('+(agg*35.3147).toFixed(1)+' ft\u00B3)','Water: about '+water.toFixed(0)+' litres (at water-cement ratio 0.5)','Note: quantities are estimates for nominal mixes — always confirm with your engineer.']);
    }));
  }
  function tBrick(box) {
    var out = res(box);
    var L=num({placeholder:'Wall length',step:'any',value:'10'}), H=num({placeholder:'Wall height',step:'any',value:'10'});
    var th=h('select'); [['4.5 inch (single brick)',4.5],['9 inch (double brick)',9]].forEach(function(o){ th.appendChild(h('option',{value:o[1]},o[0])); });
    var bs=h('select'); [['Standard 9 \u00D7 4.5 \u00D7 3 in',9,4.5,3],['Modular 7.6 \u00D7 3.6 \u00D7 2.4 in',7.6,3.6,2.4]].forEach(function(o){ bs.appendChild(h('option',{value:o[1]+','+o[2]+','+o[3]},o[0])); });
    box.appendChild(field('Wall length (ft)',L)); box.appendChild(field('Wall height (ft)',H)); box.appendChild(field('Wall thickness',th)); box.appendChild(field('Brick size',bs));
    box.appendChild(btn('Calculate bricks', function(){
      var l=parseFloat(L.value),ht=parseFloat(H.value); if(!(l>0&&ht>0)){ out.textContent='Please enter wall length and height.'; return; }
      var wallVol=l*ht*(parseFloat(th.value)/12), d=bs.value.split(',').map(Number), m=0.4;
      var perB=( (d[0]+m)*(d[1]+m)*(d[2]+m) )/1728, bricks=Math.ceil(wallVol/perB);
      var mortar=wallVol-(bricks*(d[0]*d[1]*d[2]/1728));
      lines(out,['Bricks needed: about '+bricks.toLocaleString(),'Mortar (wet): about '+mortar.toFixed(2)+' ft\u00B3','Tip: order 5–10% extra bricks for breakage and cuts.']);
    }));
  }
  function tConcreteVol(box) {
    var out = res(box);
    var L=num({placeholder:'Length',step:'any',value:'10'}), W=num({placeholder:'Width',step:'any',value:'10'}), T=num({placeholder:'Thickness / height',step:'any',value:'0.5'});
    var grade=h('select'); [['M15',6.34],['M20',8.06],['M25',11.09],['M10',4.44]].forEach(function(g){ grade.appendChild(h('option',{value:g[1]},g[0])); });
    box.appendChild(field('Length (ft)',L)); box.appendChild(field('Width (ft)',W)); box.appendChild(field('Thickness / height (ft)',T)); box.appendChild(field('Grade (for cement bags)',grade));
    box.appendChild(btn('Calculate volume', function(){
      var l=parseFloat(L.value),w=parseFloat(W.value),t=parseFloat(T.value); if(!(l>0&&w>0&&t>0)){ out.textContent='Please fill all three sizes.'; return; }
      var ft3=l*w*t, m3=ft3/35.3147, bags=m3*parseFloat(grade.value);
      lines(out,['Concrete volume: '+ft3.toFixed(2)+' ft\u00B3 = '+m3.toFixed(3)+' m\u00B3','Cement needed: about '+bags.toFixed(1)+' bags ('+Math.ceil(bags)+' rounded up)','Works for slabs, beams, columns and footings (rectangular shapes).']);
    }));
  }
  function tSteelWeight(box) {
    var out = res(box);
    var dia=h('select'); [6,8,10,12,16,20,25,32].forEach(function(d){ dia.appendChild(h('option',{value:d},d+' mm')); }); dia.value='12';
    var len=num({placeholder:'Length of one bar',step:'any',value:'12'}), qty=num({placeholder:'Number of bars',step:'1',value:'1'});
    box.appendChild(field('Bar diameter',dia)); box.appendChild(field('Length of one bar (m)',len)); box.appendChild(field('Number of bars',qty));
    box.appendChild(btn('Calculate weight', function(){
      var d=parseFloat(dia.value), l=parseFloat(len.value), q=parseFloat(qty.value)||1; if(!(l>0)){ out.textContent='Please enter the bar length.'; return; }
      var per=(d*d)/162, total=per*l*q;
      lines(out,['Weight per metre: '+per.toFixed(3)+' kg/m','One bar ('+l+' m): '+(per*l).toFixed(2)+' kg','Total for '+q+' bar(s): '+total.toFixed(2)+' kg']);
    }));
  }
  function tTiles(box) {
    var out = res(box);
    var L=num({placeholder:'Room length',step:'any',value:'12'}), W=num({placeholder:'Room width',step:'any',value:'10'});
    var ts=h('select'); [['12 \u00D7 12 inch',1,1,12],['18 \u00D7 18 inch',2.25,1.5,18],['24 \u00D7 24 inch',4,2,24],['24 \u00D7 12 inch',2,2,12]].forEach(function(o){ ts.appendChild(h('option',{value:o[1]+','+o[2]+','+o[3]},o[0])); }); var sk=num({placeholder:'Skirting height (inches) — optional',step:'any'});
    box.appendChild(field('Room length (ft)',L)); box.appendChild(field('Room width (ft)',W)); box.appendChild(field('Tile size',ts)); box.appendChild(field('Skirting height (inches, optional)',sk));
    box.appendChild(btn('Calculate tiles', function(){
      var l=parseFloat(L.value),w=parseFloat(W.value); if(!(l>0&&w>0)){ out.textContent='Please enter room length and width.'; return; }
      var area=l*w, td=ts.value.split(',').map(Number), per=td[0], n=Math.ceil(area/per), nw=Math.ceil(area*1.05/per);
      var tarr=['Floor area: '+area.toFixed(1)+' ft\u00B2','Tiles needed: '+n,'With 5% wastage: '+nw+' tiles — buy this many.']; var skh=parseFloat(sk.value); if(skh>0){ var per2=2*(l+w), pieces=Math.ceil(per2/td[1]), skt=Math.ceil(pieces*skh/td[2]); tarr.push('Skirting ('+skh+' in high): about '+skt+' extra tiles along the '+per2.toFixed(0)+' ft perimeter — usually cut from the same tiles.'); } lines(out,tarr);
    }));
  }
  function tOhmsLaw(box) {
    var out = res(box);
    var V=num({placeholder:'Voltage (V)',step:'any'}), I=num({placeholder:'Current (A)',step:'any'}), R=num({placeholder:'Resistance (\u03A9)',step:'any'}), P=num({placeholder:'Power (W)',step:'any'});
    box.appendChild(field('Voltage V (volts)',V)); box.appendChild(field('Current I (amps)',I)); box.appendChild(field('Resistance R (ohms)',R)); box.appendChild(field('Power P (watts)',P));
    box.appendChild(btn('Calculate', function(){
      var v=parseFloat(V.value),i=parseFloat(I.value),r=parseFloat(R.value),p=parseFloat(P.value);
      if(!isNaN(v)&&!isNaN(i)){ r=v/i; p=v*i; }
      else if(!isNaN(v)&&!isNaN(r)){ i=v/r; p=v*i; }
      else if(!isNaN(v)&&!isNaN(p)){ i=p/v; r=v/i; }
      else if(!isNaN(i)&&!isNaN(r)){ v=i*r; p=v*i; }
      else if(!isNaN(i)&&!isNaN(p)){ v=p/i; r=v/i; }
      else if(!isNaN(r)&&!isNaN(p)){ v=Math.sqrt(p*r); i=p/v; }
      else { out.textContent='Fill in any TWO values, then tap Calculate.'; return; }
      lines(out,['Voltage: '+v.toFixed(2)+' V','Current: '+i.toFixed(2)+' A','Resistance: '+r.toFixed(2)+' \u03A9','Power: '+p.toFixed(2)+' W']);
    }));
    out.textContent='Fill in any two values — the other two are calculated.';
  }
  function tVoltageDrop(box) {
    var out = res(box);
    var I=num({placeholder:'Current',step:'any',value:'20'}), L=num({placeholder:'Cable length (one way)',step:'any',value:'30'});
    var sz=h('select'); [1.5,2.5,4,6,10,16,25,35].forEach(function(s){ sz.appendChild(h('option',{value:s},s+' mm\u00B2 copper')); });
    var ph=h('select'); [['Single phase (230 V)',1,230],['Three phase (415 V)',1.732,415]].forEach(function(o){ ph.appendChild(h('option',{value:o[1]+','+o[2]},o[0])); });
    box.appendChild(field('Load current (A)',I)); box.appendChild(field('Cable length, one way (m)',L)); box.appendChild(field('Cable size',sz)); box.appendChild(field('Supply',ph));
    box.appendChild(btn('Calculate drop', function(){
      var i=parseFloat(I.value),l=parseFloat(L.value); if(!(i>0&&l>0)){ out.textContent='Please enter current and length.'; return; }
      var a=parseFloat(sz.value), pv=ph.value.split(',').map(Number), rho=0.0175;
      var drop=(pv[0]===1?2:Math.sqrt(3))*i*l*rho/a, pct=drop/pv[1]*100;
      lines(out,['Voltage drop: '+drop.toFixed(2)+' V ('+pct.toFixed(2)+'%)','Guide: keep the drop under 3% for lighting and 5% for other loads — if it is higher, use a thicker cable.']);
    }));
  }
  function tPowerConvert(box) {
    var out = res(box);
    var kw=num({placeholder:'Power in kW',step:'any',value:'10'}), pf=num({placeholder:'Power factor',step:'any',value:'0.8'});
    box.appendChild(field('Power (kW)',kw)); box.appendChild(field('Power factor (0.1 – 1)',pf));
    box.appendChild(btn('Convert', function(){
      var k=parseFloat(kw.value), f=parseFloat(pf.value); if(!(k>0&&f>0&&f<=1)){ out.textContent='Enter kW and a power factor between 0.1 and 1.'; return; }
      var kva=k/f, hp=k*1.341, a1=k*1000/(230*f), a3=k*1000/(Math.sqrt(3)*415*f);
      lines(out,['kVA: '+kva.toFixed(2),'Horsepower: '+hp.toFixed(2)+' HP','Current at 230 V single phase: '+a1.toFixed(1)+' A','Current at 415 V three phase: '+a3.toFixed(1)+' A']);
    }));
  }
  function tTorque(box) {
    var out = res(box);
    var val=num({placeholder:'Value',step:'any',value:'100'});
    var un=h('select'); [['Newton metre (Nm)',1],['Pound-foot (lb-ft)',1.3558],['Kilogram metre (kg-m)',9.8067],['Inch-pound (in-lb)',0.113]].forEach(function(o){ un.appendChild(h('option',{value:o[1]},o[0])); });
    box.appendChild(field('Value',val)); box.appendChild(field('From unit',un));
    box.appendChild(btn('Convert', function(){
      var v=parseFloat(val.value); if(isNaN(v)){ out.textContent='Please enter a value.'; return; }
      var nm=v*parseFloat(un.value);
      lines(out,['Newton metres: '+nm.toFixed(2)+' Nm','Pound-feet: '+(nm/1.3558).toFixed(2)+' lb-ft','Kilogram metres: '+(nm/9.8067).toFixed(3)+' kg-m','Inch-pounds: '+(nm/0.113).toFixed(1)+' in-lb']);
    }));
  }

  function copyText(t, out, msg) {
    function done(){ if(out) out.textContent = msg || ('Copied: ' + t); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, done); else done();
  }
  function hexToRgb(hx) { hx = hx.replace('#',''); return [parseInt(hx.substr(0,2),16), parseInt(hx.substr(2,2),16), parseInt(hx.substr(4,2),16)]; }
  function rgbToHex(r,g,b) { function p(x){ x=Math.max(0,Math.min(255,Math.round(x))); return ('0'+x.toString(16)).slice(-2); } return '#'+p(r)+p(g)+p(b); }
  function hslToHex(h,s,l) { s/=100; l/=100; var k=function(n){ return (n+h/30)%12; }; var a=s*Math.min(l,1-l); var f=function(n){ return l-a*Math.max(-1,Math.min(k(n)-3,Math.min(9-k(n),1))); }; return rgbToHex(f(0)*255,f(8)*255,f(4)*255); }
  function tPalette(box) {
    var out = res(box);
    var scheme = h('select'); ['Analogous','Complementary','Monochrome','Pastel','Vibrant'].forEach(function(s){ scheme.appendChild(h('option',null,s)); });
    var strip = h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' });
    function gen() {
      var base = Math.floor(Math.random()*360), mode = scheme.value, cols = [];
      if (mode==='Analogous') { for (var i=0;i<5;i++) cols.push(hslToHex((base+i*24)%360, 65, 55)); }
      else if (mode==='Complementary') { cols=[hslToHex(base,65,55), hslToHex(base,65,70), hslToHex(base,65,40), hslToHex((base+180)%360,65,55), hslToHex((base+180)%360,65,70)]; }
      else if (mode==='Monochrome') { for (var j=0;j<5;j++) cols.push(hslToHex(base, 55, 25+j*14)); }
      else if (mode==='Pastel') { for (var k2=0;k2<5;k2++) cols.push(hslToHex((base+k2*42)%360, 60, 80)); }
      else { for (var m=0;m<5;m++) cols.push(hslToHex((base+m*72)%360, 80, 55)); }
      strip.innerHTML='';
      cols.forEach(function(c){ var d=h('div',{style:'flex:1;min-width:90px;height:96px;border-radius:12px;background:'+c+';color:#fff;display:flex;align-items:flex-end;justify-content:center;padding:6px;font-weight:700;font-size:12.5px;cursor:pointer;text-shadow:0 1px 3px rgba(0,0,0,.6)'}, c.toUpperCase()); d.title='Tap to copy'; d.addEventListener('click', function(){ copyText(c.toUpperCase(), out); }); strip.appendChild(d); });
      out.textContent='Tap any colour to copy its HEX code.';
    }
    box.appendChild(field('Palette style', scheme)); box.appendChild(strip);
    box.appendChild(btn('Generate palette', gen)); gen();
  }
  function tGradient(box) {
    var out = res(box);
    var c1 = h('input', { type: 'color', value: '#123a8f' }), c2 = h('input', { type: 'color', value: '#f3c969' });
    var ang = h('input', { type: 'range', min: '0', max: '360', value: '120' });
    var prev = h('div', { style: 'height:130px;border-radius:14px;border:1px solid rgba(255,255,255,.2)' });
    var code = h('p');
    function upd() { var css = 'linear-gradient(' + ang.value + 'deg, ' + c1.value + ', ' + c2.value + ')'; prev.style.background = css; code.textContent = 'background: ' + css + ';'; }
    [c1,c2,ang].forEach(function(el){ el.addEventListener('input', upd); });
    var row = h('div'); row.appendChild(field('Colour 1', c1)); row.appendChild(field('Colour 2', c2)); box.appendChild(row);
    box.appendChild(field('Angle (degrees)', ang)); box.appendChild(prev); box.appendChild(code);
    box.appendChild(btn('Copy CSS', function(){ copyText(code.textContent, out); })); upd();
  }
  function tContrast(box) {
    var out = res(box);
    var fg = h('input', { type: 'color', value: '#ffffff' }), bg = h('input', { type: 'color', value: '#123a8f' });
    function lum(rgb) { function f(c){ c/=255; return c<=0.03928 ? c/12.92 : Math.pow((c+0.055)/1.055, 2.4); } return 0.2126*f(rgb[0]) + 0.7152*f(rgb[1]) + 0.0722*f(rgb[2]); }
    function upd() {
      var L1 = lum(hexToRgb(fg.value)), L2 = lum(hexToRgb(bg.value));
      var ratio = (Math.max(L1,L2)+0.05)/(Math.min(L1,L2)+0.05);
      function badge(name, ok) { return name + ': ' + (ok ? 'PASS \u2713' : 'FAIL \u2717'); }
      lines(out, ['Contrast ratio: ' + ratio.toFixed(2) + ' : 1', badge('WCAG AA — normal text (needs 4.5)', ratio>=4.5), badge('WCAG AA — large text (needs 3)', ratio>=3), badge('WCAG AAA — normal text (needs 7)', ratio>=7)]);
    }
    [fg,bg].forEach(function(el){ el.addEventListener('input', upd); });
    var row = h('div'); row.appendChild(field('Text colour', fg)); row.appendChild(field('Background colour', bg)); box.appendChild(row); upd();
  }
  function tAspect(box) {
    var out = res(box);
    var W = num({ placeholder: 'Width', step: 'any', value: '1920' }), H = num({ placeholder: 'Height', step: 'any', value: '1080' });
    var TW = num({ placeholder: 'New width', step: 'any', value: '1280' });
    box.appendChild(field('Original width', W)); box.appendChild(field('Original height', H)); box.appendChild(field('New width (to resize proportionally)', TW));
    box.appendChild(btn('Calculate ratio', function(){
      var w=parseFloat(W.value), hh=parseFloat(H.value), tw=parseFloat(TW.value);
      if(!(w>0&&hh>0)){ out.textContent='Please enter width and height.'; return; }
      function gcd(a,b){ return b ? gcd(b, a%b) : a; } var g = gcd(Math.round(w), Math.round(hh)) || 1;
      var msg = ['Aspect ratio: ' + (Math.round(w)/g) + ' : ' + (Math.round(hh)/g), 'Decimal: ' + (w/hh).toFixed(4)];
      if (tw>0) msg.push('At width ' + tw + ', the height should be ' + Math.round(tw*hh/w) + '.');
      lines(out, msg);
    }));
  }
  function tImgColorPicker(box) {
    var out = res(box);
    var file = h('input', { type: 'file', accept: 'image/*' });
    var cv = h('canvas', { style: 'max-width:100%;border-radius:12px;cursor:crosshair;display:none' });
    var sw = h('div', { style: 'height:56px;border-radius:12px;border:1px solid rgba(255,255,255,.25);display:none' });
    file.addEventListener('change', function(){
      var f = file.files[0]; if (!f) return;
      var img = new Image();
      img.onload = function(){
        var scale = Math.min(1, 640/img.width); cv.width = Math.round(img.width*scale); cv.height = Math.round(img.height*scale);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); cv.style.display='block'; sw.style.display='block';
        out.textContent = 'Now tap anywhere on the image to pick its colour.'; URL.revokeObjectURL(img.src);
      };
      img.src = URL.createObjectURL(f);
    });
    cv.addEventListener('click', function(e){
      var r = cv.getBoundingClientRect(), x = Math.floor((e.clientX-r.left)*cv.width/r.width), y = Math.floor((e.clientY-r.top)*cv.height/r.height);
      var d = cv.getContext('2d').getImageData(x, y, 1, 1).data, hx = rgbToHex(d[0], d[1], d[2]);
      sw.style.background = hx; out.textContent = 'Colour: ' + hx.toUpperCase() + '  ·  RGB(' + d[0] + ', ' + d[1] + ', ' + d[2] + ') — tap the code result to copy.';
      copyText(hx.toUpperCase(), null);
    });
    box.appendChild(field('Choose an image', file)); box.appendChild(cv); box.appendChild(sw);
    out.textContent = 'Your image never leaves your device.';
  }
  function tLorem(box) {
    var out = res(box);
    var words = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum'.split(' ');
    var kind = h('select'); ['Paragraphs','Sentences','Words'].forEach(function(s){ kind.appendChild(h('option',null,s)); });
    var cnt = num({ placeholder: 'How many', step: '1', value: '3' });
    box.appendChild(field('Type', kind)); box.appendChild(field('How many', cnt));
    function sentence(n) { var s=''; for (var i=0;i<n;i++) s += words[Math.floor(Math.random()*words.length)] + ' '; return s.trim().charAt(0).toUpperCase() + s.trim().slice(1) + '.'; }
    box.appendChild(btn('Generate', function(){
      var n = Math.max(1, Math.min(50, parseInt(cnt.value)||3)), res2 = '';
      if (kind.value==='Words') { var a=[]; for (var i=0;i<n;i++) a.push(words[Math.floor(Math.random()*words.length)]); res2 = a.join(' '); }
      else if (kind.value==='Sentences') { var b=[]; for (var j=0;j<n;j++) b.push(sentence(8+Math.floor(Math.random()*8))); res2 = b.join(' '); }
      else { var c=[]; for (var k=0;k<n;k++) { var s2=[]; for (var q=0;q<4;q++) s2.push(sentence(8+Math.floor(Math.random()*8))); c.push(s2.join(' ')); } res2 = c.join('\n\n'); }
      out.textContent = res2;
    }));
    box.appendChild(btn('Copy text', function(){ copyText(out.textContent, out, 'Text copied.'); }));
  }
  function tPxRem(box) {
    var out = res(box);
    var val = num({ placeholder: 'Value', step: 'any', value: '16' });
    var un = h('select'); [['Pixels (px)',1],['Rem (rem)',16],['Em (em)',16],['Points (pt)',1.3333],['Percent of 16px (%)',0.16]].forEach(function(o){ un.appendChild(h('option',{value:o[1]},o[0])); });
    box.appendChild(field('Value', val)); box.appendChild(field('From unit', un));
    box.appendChild(btn('Convert', function(){
      var v = parseFloat(val.value); if (isNaN(v)) { out.textContent='Please enter a value.'; return; }
      var px = v*parseFloat(un.value);
      lines(out, ['Pixels: ' + px.toFixed(2) + ' px', 'Rem / Em: ' + (px/16).toFixed(4) + ' rem', 'Points: ' + (px/1.3333).toFixed(2) + ' pt', 'Percent: ' + (px/16*100).toFixed(2) + ' %']);
    }));
    out.textContent = 'Base size is 16px, the web standard.';
  }
  function tShadow(box) {
    var out = res(box);
    var X = h('input', { type: 'range', min: '-60', max: '60', value: '8' }), Y = h('input', { type: 'range', min: '-60', max: '60', value: '12' }), BL = h('input', { type: 'range', min: '0', max: '100', value: '24' }), SP = h('input', { type: 'range', min: '-30', max: '60', value: '0' });
    var col = h('input', { type: 'color', value: '#000000' }), OP = h('input', { type: 'range', min: '0', max: '100', value: '35' });
    var prev = h('div', { style: 'height:120px;margin:14px;border-radius:16px;background:#fdfdfd' });
    var code = h('p');
    function upd() {
      var rgb = hexToRgb(col.value), css = X.value + 'px ' + Y.value + 'px ' + BL.value + 'px ' + SP.value + 'px rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (OP.value/100) + ')';
      prev.style.boxShadow = css; code.textContent = 'box-shadow: ' + css + ';';
    }
    [X,Y,BL,SP,col,OP].forEach(function(el){ el.addEventListener('input', upd); });
    box.appendChild(field('Horizontal offset', X)); box.appendChild(field('Vertical offset', Y)); box.appendChild(field('Blur', BL)); box.appendChild(field('Spread', SP));
    var row = h('div'); row.appendChild(field('Shadow colour', col)); row.appendChild(field('Opacity', OP)); box.appendChild(row);
    box.appendChild(prev); box.appendChild(code);
    box.appendChild(btn('Copy CSS', function(){ copyText(code.textContent, out); })); upd();
  }

  function tUuid(box) {
    var out = res(box);
    function gen() {
      var arr = [];
      for (var i = 0; i < 5; i++) arr.push((crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c){ var r = Math.random()*16|0, v = c==='x' ? r : (r&0x3|0x8); return v.toString(16); })));
      lines(out, arr);
    }
    box.appendChild(btn('Generate 5 UUIDs', gen));
    box.appendChild(btn('Copy all', function(){ copyText(out.textContent.replace(/\n/g, '\n'), out, 'UUIDs copied.'); }));
    gen();
  }
  function tTimestamp(box) {
    var out = res(box);
    var ts = num({ placeholder: 'Unix timestamp (seconds)', step: '1' });
    var dE = dateEntry(), tE = timeEntry();
    box.appendChild(field('Unix timestamp (seconds)', ts));
    box.appendChild(btn('Convert timestamp to date', function(){
      var v = parseInt(ts.value); if (isNaN(v)) { out.textContent = 'Please enter a timestamp.'; return; }
      var d = new Date(v*1000);
      lines(out, ['Date: ' + d.toLocaleString(), 'UTC: ' + d.toUTCString()]);
    }));
    box.appendChild(field('Pick a date (day / month / year)', dE));
    box.appendChild(field('Pick a time', tE));
    box.appendChild(btn('Convert date to timestamp', function(){
      if (!dE.value) { out.textContent = 'Please enter a full date.'; return; }
      var iso = dE.value + 'T' + (tE.value || '00:00');
      lines(out, ['Unix timestamp: ' + Math.floor(new Date(iso).getTime()/1000) + ' seconds']);
    }));
    box.appendChild(btn('Current timestamp now', function(){
      lines(out, ['Now: ' + Math.floor(Date.now()/1000) + '  ·  ' + new Date().toLocaleString()]);
    }));
  }
  function tResume(box) {
    var out = res(box);
    var name = h('input', { type: 'text', placeholder: 'Your full name' });
    var title = h('input', { type: 'text', placeholder: 'Job title — e.g. Sales Executive' });
    var contact = h('input', { type: 'text', placeholder: 'Email · Phone · City' });
    var summary = h('textarea', { rows: '3', placeholder: 'Two or three lines about you and your experience…' });
    var skills = h('input', { type: 'text', placeholder: 'Skills, separated by commas' });
    var exp = h('textarea', { rows: '5', placeholder: 'One job per line — e.g. Sales Executive, ABC Trading, 2021–2024: Grew sales 20%' });
    var edu = h('textarea', { rows: '3', placeholder: 'One per line — e.g. B.Com, University of Madras, 2019' });
    var prev = h('div', { style: 'background:#ffffff;color:#152030;border-radius:12px;padding:22px;margin-top:12px;font-family:Georgia,serif' });
    function esc(t) { return (t||'').replace(/&/g,'&amp;').replace(/</g,'&lt;'); }
    function upd() {
      var html = '<h1 style="margin:0;font-size:26px;color:#0b2a5b">' + esc(name.value || 'Your Name') + '</h1>';
      if (title.value) html += '<p style="margin:2px 0;color:#9a6a0c;font-weight:700">' + esc(title.value) + '</p>';
      if (contact.value) html += '<p style="margin:2px 0;font-size:13px;color:#444">' + esc(contact.value) + '</p>';
      if (summary.value) html += '<h3 style="margin:14px 0 4px;color:#0b2a5b">Summary</h3><p style="margin:0;font-size:14px;line-height:1.55">' + esc(summary.value) + '</p>';
      if (skills.value) html += '<h3 style="margin:14px 0 4px;color:#0b2a5b">Skills</h3><p style="margin:0;font-size:14px">' + esc(skills.value) + '</p>';
      if (exp.value) html += '<h3 style="margin:14px 0 4px;color:#0b2a5b">Experience</h3>' + exp.value.split('\n').filter(Boolean).map(function(l){ return '<p style="margin:0 0 6px;font-size:14px;line-height:1.5">' + esc(l) + '</p>'; }).join('');
      if (edu.value) html += '<h3 style="margin:14px 0 4px;color:#0b2a5b">Education</h3>' + edu.value.split('\n').filter(Boolean).map(function(l){ return '<p style="margin:0 0 6px;font-size:14px">' + esc(l) + '</p>'; }).join('');
      prev.innerHTML = html;
    }
    [name,title,contact,summary,skills,exp,edu].forEach(function(el){ el.addEventListener('input', upd); });
    box.appendChild(field('Full name', name)); box.appendChild(field('Job title', title)); box.appendChild(field('Contact line', contact));
    box.appendChild(field('Summary', summary)); box.appendChild(field('Skills', skills)); box.appendChild(field('Experience', exp)); box.appendChild(field('Education', edu));
    box.appendChild(prev);
    box.appendChild(btn('Print / Save as PDF', function(){
      var w = window.open('', '_blank');
      if (!w) { out.textContent = 'Your browser blocked the print window — please allow pop-ups for this site and try again.'; return; }
      w.document.write('<html><head><title>Resume — ' + esc(name.value || 'CV') + '</title></head><body style="font-family:Georgia,serif;max-width:720px;margin:24px auto;color:#152030">' + prev.innerHTML + '</body></html>');
      w.document.close(); w.focus(); setTimeout(function(){ w.print(); }, 350);
    }));
    out.textContent = 'Fill the form — your resume builds itself below. Nothing is uploaded anywhere.';
    upd();
  }
  function tCoverLetter(box) {
    var out = res(box);
    var nm = h('input', { type: 'text', placeholder: 'Your name' });
    var role = h('input', { type: 'text', placeholder: 'Job title you are applying for' });
    var comp = h('input', { type: 'text', placeholder: 'Company name' });
    var yrs = h('input', { type: 'text', placeholder: 'e.g. 3 years of sales experience in the UAE' });
    var contact = h('input', { type: 'text', placeholder: 'Your phone and email' });
    box.appendChild(field('Your name', nm)); box.appendChild(field('Job title', role)); box.appendChild(field('Company', comp)); box.appendChild(field('Your strongest point', yrs)); box.appendChild(field('Contact line', contact));
    box.appendChild(btn('Write my cover letter', function(){
      if (!nm.value || !role.value || !comp.value) { out.textContent = 'Please fill at least your name, the job title and the company.'; return; }
      var d = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
      var letter = d + '\n\nDear Hiring Manager,\n\nI am writing to apply for the ' + role.value + ' position at ' + comp.value + '. With ' + (yrs.value || 'relevant experience') + ', I am confident I can contribute to your team from the first week.\n\nI take pride in honest, hard work and in learning quickly. My experience has taught me to handle customers and colleagues with patience and respect, and to finish what I start.\n\nI would welcome the chance to discuss how I can help ' + comp.value + '. Thank you for your time and consideration.\n\nSincerely,\n' + nm.value + (contact.value ? '\n' + contact.value : '');
      out.textContent = letter;
    }));
    box.appendChild(btn('Copy letter', function(){ copyText(out.textContent, out, 'Cover letter copied.'); }));
  }
  function tSalary(box) {
    var out = res(box);
    var amt = num({ placeholder: 'Amount', step: 'any', value: '5000' });
    var per = h('select'); [['Year',2080],['Month',173.33],['Week',40],['Day',8],['Hour',1]].forEach(function(o){ per.appendChild(h('option',{value:o[1]},'per '+o[0])); }); per.value='173.33';
    box.appendChild(field('Salary amount', amt)); box.appendChild(field('Period', per));
    box.appendChild(btn('Convert', function(){
      var a = parseFloat(amt.value); if (!(a>0)) { out.textContent = 'Please enter an amount.'; return; }
      var hr = a/parseFloat(per.value);
      function f(x){ return x.toLocaleString(undefined, { maximumFractionDigits: 0 }); }
      lines(out, ['Per year: ' + f(hr*2080), 'Per month: ' + f(hr*2080/12), 'Per week: ' + f(hr*40), 'Per day (8 hrs): ' + f(hr*8), 'Per hour: ' + f(hr)]);
      out.textContent += ' Based on a 40-hour week, before tax and deductions.';
    }));
  }
  function tDateCalc(box) {
    var out = res(box);
    var d1 = dateEntry(), d2 = dateEntry();
    box.appendChild(field('From date', d1)); box.appendChild(field('To date', d2));
    box.appendChild(btn('Days between dates', function(){
      if (!d1.value || !d2.value) { out.textContent = 'Please pick both dates.'; return; }
      var days = Math.round(Math.abs(new Date(d2.value) - new Date(d1.value))/86400000);
      lines(out, ['Days between: ' + days, 'That is ' + (days/7).toFixed(1) + ' weeks, or about ' + (days/30.44).toFixed(1) + ' months.']);
    }));
    var base = dateEntry(), n = num({ placeholder: 'Days to add (use minus to go back)', step: '1', value: '30' });
    box.appendChild(field('Start date', base)); box.appendChild(field('Add days', n));
    box.appendChild(btn('Add days to date', function(){
      if (!base.value) { out.textContent = 'Please pick a start date.'; return; }
      var d = new Date(base.value); d.setDate(d.getDate() + (parseInt(n.value)||0));
      lines(out, ['Result date: ' + d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })]);
    }));
    out.textContent = 'Handy for notice periods, probation dates, visa validity and contracts.';
  }

  function tGpa(box) {
    var out = res(box);
    var ta = h('textarea', { rows: '6', placeholder: 'One subject per line: grade point, credits\nExample:\n9,4\n8,3\n10,2' });
    box.appendChild(field('Subjects (grade point 0–10, credits)', ta));
    box.appendChild(btn('Calculate GPA', function(){
      var lines = ta.value.split('\n').filter(function(l){ return l.trim(); }), tp = 0, tc = 0;
      lines.forEach(function(l){ var p = l.split(',').map(function(x){ return parseFloat(x); }); if (p.length>=2 && !isNaN(p[0]) && !isNaN(p[1])) { tp += p[0]*p[1]; tc += p[1]; } });
      if (!tc) { out.textContent = 'Please enter lines like "9,4" — grade point, then credits.'; return; }
      var g = tp/tc;
      lines2(out, ['GPA / CGPA: ' + g.toFixed(2) + ' out of 10', 'Approximate percentage: ' + (g*9.5).toFixed(1) + '% (CGPA \u00D7 9.5, the CBSE method)', 'Total credits counted: ' + tc]);
    }));
    function lines2(o, a){ lines(o, a); }
  }
  function tStudyTimer(box) {
    var out = res(box);
    var mins = num({ placeholder: 'Minutes', step: '1', value: '25' });
    var disp = h('div', { 'class': 'big' }, '25:00');
    var left = 25*60, iv = null;
    function show(){ var m = Math.floor(left/60), s = left%60; disp.textContent = m + ':' + ('0'+s).slice(-2); }
    function stop(){ if (iv) { clearInterval(iv); iv = null; } }
    box.appendChild(field('Study minutes (25 is the classic Pomodoro)', mins)); box.appendChild(disp);
    box.appendChild(btn('Start', function(){ stop(); left = Math.max(1, parseInt(mins.value)||25)*60; show(); iv = setInterval(function(){ left--; show(); if (left<=0) { stop(); out.textContent = 'Time! Take a 5-minute break, then go again.'; } }, 1000); }));
    box.appendChild(btn('Pause', stop));
    box.appendChild(btn('Reset', function(){ stop(); left = (parseInt(mins.value)||25)*60; show(); }));
    out.textContent = 'Focus on one topic until the timer ends — no phone.';
  }
  function tQuadratic(box) {
    var out = res(box);
    var A = num({ placeholder: 'a', step: 'any', value: '1' }), Bq = num({ placeholder: 'b', step: 'any', value: '-3' }), C = num({ placeholder: 'c', step: 'any', value: '2' });
    box.appendChild(field('a (x\u00B2 term)', A)); box.appendChild(field('b (x term)', Bq)); box.appendChild(field('c (constant)', C));
    box.appendChild(btn('Solve ax\u00B2 + bx + c = 0', function(){
      var a = parseFloat(A.value), b = parseFloat(Bq.value), c = parseFloat(C.value);
      if (!a) { out.textContent = 'a must not be 0 for a quadratic equation.'; return; }
      var d = b*b - 4*a*c;
      if (d < 0) lines(out, ['Discriminant: ' + d.toFixed(3), 'No real roots — the roots are complex: ' + (-b/(2*a)).toFixed(3) + ' \u00B1 ' + (Math.sqrt(-d)/(2*a)).toFixed(3) + 'i']);
      else { var r1 = (-b + Math.sqrt(d))/(2*a), r2 = (-b - Math.sqrt(d))/(2*a); lines(out, ['Discriminant: ' + d.toFixed(3), 'x\u2081 = ' + r1.toFixed(4), 'x\u2082 = ' + r2.toFixed(4)]); }
    }));
  }
  function tRoman(box) {
    var out = res(box);
    var n = num({ placeholder: 'Number (1–3999)', step: '1', value: '2026' });
    var r = h('input', { type: 'text', placeholder: 'Roman numeral — e.g. MMXXVI' });
    box.appendChild(field('Number', n));
    box.appendChild(btn('To Roman', function(){
      var v = parseInt(n.value); if (!(v>=1 && v<=3999)) { out.textContent = 'Enter a number between 1 and 3999.'; return; }
      var table = [[1000,'M'],[900,'CM'],[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']], s = '';
      table.forEach(function(t){ while (v>=t[0]) { s += t[1]; v -= t[0]; } });
      lines(out, [n.value + ' in Roman numerals: ' + s]);
    }));
    box.appendChild(field('Roman numeral', r));
    box.appendChild(btn('To Number', function(){
      var s = (r.value||'').toUpperCase().trim(), vals = { I:1, V:5, X:10, L:50, C:100, D:500, M:1000 }, total = 0, ok = s.length>0;
      for (var i = 0; i < s.length; i++) { var cur = vals[s[i]], nxt = vals[s[i+1]]||0; if (!cur) { ok = false; break; } total += (cur < nxt) ? -cur : cur; }
      lines(out, ok ? [s + ' = ' + total] : ['That does not look like a valid Roman numeral.']);
    }));
  }
  function tGst(box) {
    var out = res(box);
    var amt = num({ placeholder: 'Amount', step: 'any', value: '1000' });
    var country = h('select');
    [['ae', 'United Arab Emirates — VAT'], ['in', 'India — GST'], ['sa', 'Saudi Arabia — VAT'], ['uk', 'United Kingdom — VAT'], ['custom', 'Custom — any country, any rate']].forEach(function (o) { country.appendChild(h('option', { value: o[0] }, o[1])); });
    var CONF = {
      ae: { tax: 'VAT', rates: [5], note: 'VAT in the UAE is 5%.' },
      'in': { tax: 'GST', rates: [5, 12, 18, 28], note: 'India GST slabs: 5%, 12%, 18%, 28%. Within your state the tax splits into CGST + SGST; to another state it is IGST.' },
      sa: { tax: 'VAT', rates: [15], note: 'VAT in Saudi Arabia is 15%.' },
      uk: { tax: 'VAT', rates: [20], note: 'The standard VAT rate in the UK is 20%.' },
      custom: { tax: 'Tax', rates: [], note: 'Type any tax rate for any country.' }
    };
    var note = h('p', null, '');
    var rate = h('select');
    var rateField = field('VAT rate', rate);
    var cust = num({ placeholder: 'Your tax rate %', step: 'any', min: '0' });
    var custField = field('Custom tax rate (%)', cust); custField.style.display = 'none';
    var supply = h('select');
    supply.appendChild(h('option', { value: 'intra' }, 'Intra-state — CGST + SGST'));
    supply.appendChild(h('option', { value: 'inter' }, 'Inter-state — IGST'));
    var supplyField = field('Type of supply (India)', supply); supplyField.style.display = 'none';
    var mode = h('select'); ['Add tax to amount', 'Remove tax from amount'].forEach(function (o) { mode.appendChild(h('option', null, o)); });
    function setLabel(f, text) { if (f.childNodes[0]) f.childNodes[0].textContent = text; }
    function syncCountry() {
      var c = CONF[country.value];
      note.textContent = c.note;
      setLabel(rateField, c.tax + ' rate');
      rate.innerHTML = '';
      c.rates.forEach(function (r) { rate.appendChild(h('option', { value: r }, c.tax + ' ' + r + '%')); });
      var isCustom = country.value === 'custom';
      rateField.style.display = isCustom ? 'none' : '';
      custField.style.display = isCustom ? '' : 'none';
      supplyField.style.display = country.value === 'in' ? '' : 'none';
    }
    country.addEventListener('change', syncCountry);
    box.appendChild(field('Country', country));
    box.appendChild(note);
    box.appendChild(field('Amount', amt));
    box.appendChild(rateField); box.appendChild(custField); box.appendChild(supplyField);
    box.appendChild(field('Mode', mode));
    syncCountry();
    box.appendChild(btn('Calculate', function () {
      var a = parseFloat(amt.value);
      if (!(a > 0)) { out.textContent = 'Please enter an amount.'; return; }
      var c = CONF[country.value];
      var rt = country.value === 'custom' ? parseFloat(cust.value) : parseFloat(rate.value);
      if (!(rt >= 0)) { out.textContent = 'Please enter your custom tax rate.'; return; }
      var split = country.value === 'in' ? supply.value : null;
      var r = TV.taxCalc(a, rt, mode.selectedIndex === 0 ? 'add' : 'remove', split);
      var L = [];
      if (mode.selectedIndex === 0) {
        L.push('Amount: ' + fmt(r.base));
        if (r.parts) r.parts.forEach(function (p) { L.push(p[0] + ' (' + fmt(p[1]) + '%): ' + fmt(p[2])); });
        else L.push(c.tax + ' (' + fmt(rt) + '%): ' + fmt(r.tax));
        L.push('Total with ' + c.tax + ': ' + fmt(r.total));
      } else {
        L.push('Amount before ' + c.tax + ': ' + fmt(r.base));
        if (r.parts) r.parts.forEach(function (p) { L.push(p[0] + ' included (' + fmt(p[1]) + '%): ' + fmt(p[2])); });
        else L.push(c.tax + ' included (' + fmt(rt) + '%): ' + fmt(r.tax));
        L.push('Total you entered: ' + fmt(r.total));
      }
      lines(out, L);
    }));
  }

  function tMargin(box) {
    var out = res(box);
    var cost = num({ placeholder: 'Cost price', step: 'any', value: '800' }), price = num({ placeholder: 'Selling price', step: 'any', value: '1000' });
    box.appendChild(field('Cost price', cost)); box.appendChild(field('Selling price', price));
    box.appendChild(btn('Calculate margin', function(){
      var c = parseFloat(cost.value), p = parseFloat(price.value); if (!(c>0 && p>0)) { out.textContent = 'Enter both prices.'; return; }
      var profit = p-c;
      lines(out, ['Profit per unit: ' + profit.toFixed(2), 'Profit margin: ' + (profit/p*100).toFixed(2) + '% (of selling price)', 'Markup: ' + (profit/c*100).toFixed(2) + '% (on cost)']);
    }));
  }
  function tBreakeven(box) {
    var out = res(box);
    var fixed = num({ placeholder: 'Fixed costs per month', step: 'any', value: '10000' }), price = num({ placeholder: 'Selling price per unit', step: 'any', value: '250' }), vc = num({ placeholder: 'Variable cost per unit', step: 'any', value: '150' });
    box.appendChild(field('Fixed costs (rent, salaries…)', fixed)); box.appendChild(field('Selling price per unit', price)); box.appendChild(field('Variable cost per unit (materials…)', vc));
    box.appendChild(btn('Find break-even point', function(){
      var f = parseFloat(fixed.value), p = parseFloat(price.value), v = parseFloat(vc.value);
      if (!(f>=0 && p>v)) { out.textContent = 'Selling price must be higher than the variable cost.'; return; }
      var units = Math.ceil(f/(p-v));
      lines(out, ['Break-even: ' + units.toLocaleString() + ' units per month', 'Revenue at break-even: ' + (units*p).toLocaleString(), 'Every unit after that adds ' + (p-v).toFixed(2) + ' of profit.']);
    }));
  }
  function tInvoice(box) {
    var out = res(box);
    var seller = h('input', { type: 'text', placeholder: 'Your business name' });
    var buyer = h('input', { type: 'text', placeholder: 'Customer name' });
    var items = h('textarea', { rows: '5', placeholder: 'One item per line: Description, Qty, Rate\nExample:\nLogo design, 1, 500\nBusiness cards, 100, 2' });
    var tax = num({ placeholder: 'Tax % (0 if none)', step: 'any', value: '5' });
    box.appendChild(field('From (your business)', seller)); box.appendChild(field('Bill to (customer)', buyer)); box.appendChild(field('Items', items)); box.appendChild(field('Tax %', tax));
    box.appendChild(btn('Create invoice', function(){
      var rows = items.value.split('\n').filter(Boolean), sub = 0, body = '';
      rows.forEach(function(l){ var p = l.split(','); var q = parseFloat(p[p.length-2])||0, rt = parseFloat(p[p.length-1])||0, d = p.slice(0, p.length-2).join(','); var tot = q*rt; sub += tot; body += '<tr><td style="padding:6px;border-bottom:1px solid #ddd">' + d.replace(/</g,'&lt;') + '</td><td style="padding:6px;border-bottom:1px solid #ddd;text-align:right">' + q + '</td><td style="padding:6px;border-bottom:1px solid #ddd;text-align:right">' + rt.toFixed(2) + '</td><td style="padding:6px;border-bottom:1px solid #ddd;text-align:right">' + tot.toFixed(2) + '</td></tr>'; });
      if (!sub) { out.textContent = 'Add at least one item line like "Logo design, 1, 500".'; return; }
      var tx = sub*(parseFloat(tax.value)||0)/100;
      var html = '<div style="background:#fff;color:#152030;border-radius:12px;padding:22px;font-family:Arial,sans-serif"><h1 style="margin:0;color:#0b2a5b">INVOICE</h1><p style="margin:4px 0;font-size:13px">From: <b>' + (seller.value||'').replace(/</g,'&lt;') + '</b> · Bill to: <b>' + (buyer.value||'').replace(/</g,'&lt;') + '</b> · Date: ' + new Date().toLocaleDateString('en-GB') + '</p><table style="width:100%;border-collapse:collapse;font-size:14px;margin-top:10px"><tr><th style="text-align:left;padding:6px;border-bottom:2px solid #0b2a5b">Item</th><th style="text-align:right;padding:6px;border-bottom:2px solid #0b2a5b">Qty</th><th style="text-align:right;padding:6px;border-bottom:2px solid #0b2a5b">Rate</th><th style="text-align:right;padding:6px;border-bottom:2px solid #0b2a5b">Amount</th></tr>' + body + '</table><p style="text-align:right;font-size:14px;margin:10px 0 0">Subtotal: ' + sub.toFixed(2) + '<br>Tax: ' + tx.toFixed(2) + '<br><b style="font-size:17px">Total: ' + (sub+tx).toFixed(2) + '</b></p></div>';
      out.innerHTML = html;
      out.textContent += '';
    }));
    box.appendChild(btn('Print / Save as PDF', function(){ window.print(); }));
    out.textContent = 'Fill the boxes and tap Create invoice. Use Print to save it — choose only the invoice area by printing from a screenshot if needed.';
  }
  function tGoldenHour(box) {
    var out = res(box);
    var date = dateEntry(); date.value = new Date().toISOString().slice(0,10);
    var lat = num({ placeholder: 'Latitude', step: 'any', value: '25.2048' }), lng = num({ placeholder: 'Longitude', step: 'any', value: '55.2708' });
    box.appendChild(field('Date', date)); box.appendChild(field('Latitude (Dubai 25.20, Chennai 13.08)', lat)); box.appendChild(field('Longitude (Dubai 55.27, Chennai 80.27)', lng));
    box.appendChild(btn('Calculate sun times', function(){
      var la = parseFloat(lat.value), ln = parseFloat(lng.value), d = new Date(date.value || new Date());
      if (isNaN(la) || isNaN(ln)) { out.textContent = 'Please enter latitude and longitude.'; return; }
      var start = Date.UTC(d.getUTCFullYear(), 0, 0), N = Math.floor((d - start)/86400000);
      var lngHour = ln/15, rad = Math.PI/180;
      function calc(isRise) {
        var t = N + ((isRise ? 6 : 18) - lngHour)/24;
        var M = (0.9856*t) - 3.289; M = ((M % 360) + 360) % 360;
        var L = (M + 1.916*Math.sin(M*rad) + 0.020*Math.sin(2*M*rad) + 282.634) % 360; if (L < 0) L += 360;
        var RA = Math.atan(0.91764*Math.tan(L*rad))/rad; RA = ((RA % 360) + 360) % 360; RA += (Math.floor(L/90)*90 - Math.floor(RA/90)*90); RA /= 15;
        var sinDec = 0.39782*Math.sin(L*rad), cosDec = Math.cos(Math.asin(sinDec));
        var cosH = (Math.cos(90.833*rad) - sinDec*Math.sin(la*rad))/(cosDec*Math.cos(la*rad));
        if (cosH > 1 || cosH < -1) return null;
        var H = isRise ? 360 - Math.acos(cosH)/rad : Math.acos(cosH)/rad; H /= 15;
        var T = H + RA - 0.06571*t - 6.622, UT = ((T - lngHour) % 24 + 24) % 24;
        return UT;
      }
      function fmt(ut) { if (ut === null) return '—'; var hh = Math.floor(ut), mm = Math.round((ut-hh)*60); if (mm === 60) { hh++; mm = 0; } var ap = hh >= 12 ? 'PM' : 'AM'; var h12 = hh % 12; if (h12 === 0) h12 = 12; return h12 + ':' + ('0'+mm).slice(-2) + ' ' + ap + ' (UTC)'; }
      var sr = calc(true), ss = calc(false);
      lines(out, ['Sunrise: ' + fmt(sr), 'Morning golden hour: about 1 hour after sunrise', 'Sunset: ' + fmt(ss), 'Evening golden hour: about 1 hour before sunset', 'Times are in UTC — add your timezone offset (UAE +4, India +5:30).']);
    }));
  }
  function tDof(box) {
    var out = res(box);
    var focal = num({ placeholder: 'Focal length (mm)', step: 'any', value: '50' }), ap = num({ placeholder: 'Aperture (f-number)', step: 'any', value: '2.8' }), dist = num({ placeholder: 'Subject distance (m)', step: 'any', value: '3' });
    var sensor = h('select'); [['Full frame',0.029],['APS-C (Canon)',0.019],['APS-C (Sony/Nikon)',0.023],['Micro Four Thirds',0.015]].forEach(function(o){ sensor.appendChild(h('option',{value:o[1]},o[0])); });
    box.appendChild(field('Focal length (mm)', focal)); box.appendChild(field('Aperture (f/)', ap)); box.appendChild(field('Subject distance (m)', dist)); box.appendChild(field('Sensor', sensor));
    box.appendChild(btn('Calculate depth of field', function(){
      var f = parseFloat(focal.value), N2 = parseFloat(ap.value), s = parseFloat(dist.value)*1000, c = parseFloat(sensor.value);
      if (!(f>0 && N2>0 && s>f)) { out.textContent = 'Please check the values.'; return; }
      var H = (f*f)/(N2*c) + f, near = s*(H-f)/(H+s-2*f), far = s*(H-f)/(H-s) ;
      lines(out, ['Hyperfocal distance: ' + (H/1000).toFixed(2) + ' m', 'Sharp from: ' + (near/1000).toFixed(2) + ' m', 'Sharp to: ' + (s >= H ? 'infinity' : (far/1000).toFixed(2) + ' m'), 'Total depth of field: ' + (s >= H ? 'to infinity' : ((far-near)/1000).toFixed(2) + ' m')]);
    }));
  }
  function tPrintSize(box) {
    var out = res(box);
    var W = num({ placeholder: 'Image width (px)', step: '1', value: '6000' }), H = num({ placeholder: 'Image height (px)', step: '1', value: '4000' }), dpi = num({ placeholder: 'Print quality (DPI)', step: '1', value: '300' });
    box.appendChild(field('Image width (pixels)', W)); box.appendChild(field('Image height (pixels)', H)); box.appendChild(field('DPI (300 = top quality, 150 = large posters)', dpi));
    box.appendChild(btn('Calculate print size', function(){
      var w = parseFloat(W.value), hh = parseFloat(H.value), d = parseFloat(dpi.value); if (!(w>0 && hh>0 && d>0)) { out.textContent = 'Fill all three values.'; return; }
      lines(out, ['Largest print at ' + d + ' DPI: ' + (w/d).toFixed(1) + ' \u00D7 ' + (hh/d).toFixed(1) + ' inches', 'In centimetres: ' + (w/d*2.54).toFixed(1) + ' \u00D7 ' + (hh/d*2.54).toFixed(1) + ' cm', 'Megapixels: ' + (w*hh/1000000).toFixed(1) + ' MP']);
    }));
  }
  function t500Rule(box) {
    var out = res(box);
    var focal = num({ placeholder: 'Focal length (mm)', step: 'any', value: '24' });
    var crop = h('select'); [['Full frame',1],['APS-C Sony/Nikon (1.5\u00D7)',1.5],['APS-C Canon (1.6\u00D7)',1.6],['Micro Four Thirds (2\u00D7)',2]].forEach(function(o){ crop.appendChild(h('option',{value:o[1]},o[0])); });
    box.appendChild(field('Focal length (mm)', focal)); box.appendChild(field('Sensor', crop));
    box.appendChild(btn('Calculate max shutter speed', function(){
      var f = parseFloat(focal.value); if (!(f>0)) { out.textContent = 'Enter the focal length.'; return; }
      var s = 500/(f*parseFloat(crop.value));
      lines(out, ['500 Rule: use ' + s.toFixed(1) + ' seconds or faster for sharp stars', 'NPF rule (stricter, sharper): about ' + (s/2.5).toFixed(1) + ' seconds', 'Tip: a dark site away from city lights matters more than the exact number.']);
    }));
  }

  function tYtMoney(box) {
    var out = res(box);
    var views = num({ placeholder: 'Views per day', step: '1', value: '10000' });
    var niche = h('select');
    [['Entertainment / Vlogs',1,3],['Tech',3,8],['Finance / Business',8,20],['Kids content',0.5,2],['Education',2,6],['YouTube Shorts (any niche)',0.03,0.1]].forEach(function(o){ niche.appendChild(h('option',{value:o[1]+','+o[2]},o[0])); });
    box.appendChild(field('Views per day', views)); box.appendChild(field('Channel niche (sets the RPM range)', niche));
    box.appendChild(btn('Estimate earnings', function(){
      var v = parseFloat(views.value); if (!(v>0)) { out.textContent = 'Enter your daily views.'; return; }
      var r = niche.value.split(',').map(Number), lo = v/1000*r[0], hi = v/1000*r[1];
      function f(x){ return x.toLocaleString(undefined, { maximumFractionDigits: 0 }); }
      lines(out, ['Estimated per day: $' + f(lo) + ' – $' + f(hi), 'Estimated per month: $' + f(lo*30) + ' – $' + f(hi*30), 'Estimated per year: $' + f(lo*365) + ' – $' + f(hi*365), 'Honest note: this is a rough estimate from typical RPM ranges. Real earnings depend on audience country, watch time and season — many channels earn outside this range.']);
    }));
  }
  function tHashtags(box) {
    var out = res(box);
    var kw = h('input', { type: 'text', placeholder: 'Your topic — e.g. street food' });
    var topic = h('select');
    var BANK = {
      'Photography': ['#photography','#photooftheday','#instaphoto','#photographer','#naturephotography','#portraitphotography','#streetphotography','#travelphotography','#photographylovers','#capturethemoment'],
      'Food': ['#foodie','#foodphotography','#instafood','#foodstagram','#yummy','#foodblogger','#homecooking','#foodlover','#tasty','#streetfood'],
      'Travel': ['#travel','#wanderlust','#travelgram','#instatravel','#travelphotography','#explore','#adventure','#vacation','#travelblogger','#beautifuldestinations'],
      'Fitness': ['#fitness','#gym','#workout','#fitnessmotivation','#training','#health','#fit','#gymlife','#exercise','#bodybuilding'],
      'Business': ['#business','#entrepreneur','#smallbusiness','#startup','#marketing','#success','#businessowner','#hustle','#entrepreneurlife','#branding'],
      'Music': ['#music','#musician','#instamusic','#livemusic','#newmusic','#singer','#musicvideo','#musiclover','#producer','#indiemusic'],
      'Fashion': ['#fashion','#style','#ootd','#fashionblogger','#instafashion','#outfitoftheday','#fashionstyle','#streetstyle','#moda','#lookbook'],
      'Film & Video': ['#filmmaking','#cinematography','#videography','#filmmaker','#cinematic','#videoediting','#shortfilm','#behindthescenes','#director','#filmproduction'],
      'Tech': ['#technology','#tech','#gadgets','#innovation','#smartphone','#techreview','#instatech','#android','#iphone','#technews']
    };
    Object.keys(BANK).forEach(function(k){ topic.appendChild(h('option', null, k)); });
    box.appendChild(field('Your topic (optional)', kw)); box.appendChild(field('Category', topic));
    box.appendChild(btn('Generate hashtags', function(){
      var tags = BANK[topic.value].slice();
      if (kw.value.trim()) { var mine = '#' + kw.value.trim().toLowerCase().replace(/[^a-z0-9 ]/g,'').replace(/ +/g,''); if (mine.length > 1) tags.unshift(mine); }
      out.textContent = tags.join(' ');
    }));
    box.appendChild(btn('Copy hashtags', function(){ copyText(out.textContent, out, 'Hashtags copied.'); }));
    out.textContent = 'Pick a category — about 10 well-matched hashtags beat 30 random ones.';
  }
  function tVideoSize(box) {
    var out = res(box);
    var dur = num({ placeholder: 'Duration (minutes)', step: 'any', value: '10' });
    var br = h('select'); [['4K video (45 Mbps)',45],['1080p high quality (16 Mbps)',16],['1080p standard (8 Mbps)',8],['720p (5 Mbps)',5],['Audio only (0.32 Mbps)',0.32]].forEach(function(o){ br.appendChild(h('option',{value:o[1]},o[0])); });
    box.appendChild(field('Duration (minutes)', dur)); box.appendChild(field('Quality / bitrate', br));
    box.appendChild(btn('Calculate file size', function(){
      var d = parseFloat(dur.value); if (!(d>0)) { out.textContent = 'Enter the duration.'; return; }
      var mb = parseFloat(br.value)*d*60/8;
      lines(out, ['Estimated size: ' + (mb >= 1024 ? (mb/1024).toFixed(2) + ' GB' : mb.toFixed(0) + ' MB'), 'Real files vary a little with content — busy scenes compress less than still ones.']);
    }));
  }
  function tUploadTime(box) {
    var out = res(box);
    var size = num({ placeholder: 'File size', step: 'any', value: '2' });
    var unit = h('select'); ['GB','MB'].forEach(function(u){ unit.appendChild(h('option', null, u)); });
    var speed = num({ placeholder: 'Upload speed (Mbps)', step: 'any', value: '20' });
    box.appendChild(field('File size', size)); box.appendChild(field('Unit', unit)); box.appendChild(field('Upload speed (Mbps) — check your plan or a speed test', speed));
    box.appendChild(btn('Calculate upload time', function(){
      var s = parseFloat(size.value), sp = parseFloat(speed.value); if (!(s>0 && sp>0)) { out.textContent = 'Enter size and speed.'; return; }
      var mbits = s*(unit.value === 'GB' ? 8192 : 8), secs = mbits/sp;
      var hh = Math.floor(secs/3600), mm = Math.floor((secs%3600)/60), ss2 = Math.round(secs%60);
      lines(out, ['Upload time: about ' + (hh ? hh + ' hr ' : '') + mm + ' min ' + ss2 + ' sec', 'Tip: upload overnight or schedule the post — most platforms let you upload early and publish later.']);
    }));
  }
  function tSlowMo(box) {
    var out = res(box);
    var rec = num({ placeholder: 'Recorded at (fps)', step: 'any', value: '120' }), play = num({ placeholder: 'Played back at (fps)', step: 'any', value: '24' }), len = num({ placeholder: 'Clip length (seconds)', step: 'any', value: '10' });
    box.appendChild(field('Recorded frame rate (fps)', rec)); box.appendChild(field('Playback frame rate (fps)', play)); box.appendChild(field('Real clip length (seconds)', len));
    box.appendChild(btn('Calculate slow motion', function(){
      var r = parseFloat(rec.value), p = parseFloat(play.value), l = parseFloat(len.value); if (!(r>0 && p>0 && l>0)) { out.textContent = 'Fill all three values.'; return; }
      var factor = r/p, dur = l*factor;
      lines(out, ['Slow-down factor: ' + factor.toFixed(2) + '\u00D7 slower', 'On screen it will run: ' + dur.toFixed(1) + ' seconds', factor <= 1 ? 'Note: recording at or below playback speed gives no slow motion.' : 'Smooth slow motion needs the recorded rate to be a clean multiple of playback.']);
    }));
  }
  function tFilmStorage(box) {
    var out = res(box);
    var br = num({ placeholder: 'Bitrate (Mbps)', step: 'any', value: '100' });
    var hrs = num({ placeholder: 'Hours shot per day', step: 'any', value: '2' }), days = num({ placeholder: 'Shooting days', step: '1', value: '3' });
    box.appendChild(field('Camera bitrate (Mbps) — check your camera menu', br)); box.appendChild(field('Hours per day', hrs)); box.appendChild(field('Shooting days', days));
    box.appendChild(btn('Calculate storage', function(){
      var b = parseFloat(br.value), hh = parseFloat(hrs.value), d = parseFloat(days.value); if (!(b>0 && hh>0 && d>0)) { out.textContent = 'Fill all three values.'; return; }
      var gb = b*3600/8/1000*hh*d;
      lines(out, ['Total footage: about ' + (gb >= 1000 ? (gb/1000).toFixed(2) + ' TB' : gb.toFixed(0) + ' GB'), 'Per day: ' + (b*3600/8/1000*hh).toFixed(0) + ' GB — carry at least double in cards and backup drives.', 'Rule of every set: two copies before any card is formatted.']);
    }));
  }
  function tCallSheet(box) {
    var out = res(box);
    var prod = h('input', { type: 'text', placeholder: 'Film / project name' });
    var date = dateEntry(), call = h('input', { type: 'text', placeholder: 'Call time — e.g. 6:30 AM' });
    var loc = h('input', { type: 'text', placeholder: 'Location' });
    var scenes = h('textarea', { rows: '4', placeholder: 'Scenes today — one per line' });
    var cast = h('textarea', { rows: '3', placeholder: 'Cast & crew — one per line' });
    box.appendChild(field('Production', prod)); box.appendChild(field('Shoot date', date)); box.appendChild(field('Call time', call)); box.appendChild(field('Location', loc)); box.appendChild(field('Scenes', scenes)); box.appendChild(field('Cast & crew', cast));
    box.appendChild(btn('Create call sheet', function(){
      function esc(t){ return (t||'').replace(/</g,'&lt;'); }
      function list(t){ return (t||'').split('\n').filter(Boolean).map(function(l){ return '<p style="margin:0 0 4px;font-size:14px">' + esc(l) + '</p>'; }).join(''); }
      out.innerHTML = '<div style="background:#fff;color:#152030;border-radius:12px;padding:22px;font-family:Arial,sans-serif"><h1 style="margin:0;color:#0b2a5b">CALL SHEET</h1><p style="font-size:15px;margin:6px 0"><b>' + esc(prod.value || 'Production') + '</b></p><p style="font-size:14px;margin:2px 0">Date: ' + esc(date.value) + ' · Call time: <b>' + esc(call.value) + '</b></p><p style="font-size:14px;margin:2px 0">Location: ' + esc(loc.value) + '</p><h3 style="color:#0b2a5b;margin:14px 0 4px">Scenes</h3>' + list(scenes.value) + '<h3 style="color:#0b2a5b;margin:14px 0 4px">Cast & Crew</h3>' + list(cast.value) + '</div>';
    }));
    box.appendChild(btn('Print / Save as PDF', function(){ window.print(); }));
    out.textContent = 'Fill the boxes, create the sheet, then print or save it as a PDF to share with the team.';
  }
  function tShotList(box) {
    var out = res(box);
    var ta = h('textarea', { rows: '7', placeholder: 'One shot per line: Scene, Shot type, Description\nExample:\n1, Wide, Village street at dawn\n1, Close-up, Hero sees the letter' });
    box.appendChild(field('Shots', ta));
    box.appendChild(btn('Build shot list', function(){
      var rows = ta.value.split('\n').filter(Boolean);
      if (!rows.length) { out.textContent = 'Add at least one shot line.'; return; }
      function esc(t){ return (t||'').replace(/</g,'&lt;'); }
      var body = rows.map(function(l, i){ var p = l.split(','); return '<tr><td style="padding:6px;border-bottom:1px solid #ddd">' + (i+1) + '</td><td style="padding:6px;border-bottom:1px solid #ddd">' + esc(p[0]||'') + '</td><td style="padding:6px;border-bottom:1px solid #ddd">' + esc(p[1]||'') + '</td><td style="padding:6px;border-bottom:1px solid #ddd">' + esc(p.slice(2).join(',')) + '</td></tr>'; }).join('');
      out.innerHTML = '<div style="background:#fff;color:#152030;border-radius:12px;padding:18px;font-family:Arial,sans-serif"><table style="width:100%;border-collapse:collapse;font-size:14px"><tr><th style="text-align:left;padding:6px;border-bottom:2px solid #0b2a5b">#</th><th style="text-align:left;padding:6px;border-bottom:2px solid #0b2a5b">Scene</th><th style="text-align:left;padding:6px;border-bottom:2px solid #0b2a5b">Shot</th><th style="text-align:left;padding:6px;border-bottom:2px solid #0b2a5b">Description</th></tr>' + body + '</table></div>';
    }));
    box.appendChild(btn('Print / Save as PDF', function(){ window.print(); }));
  }

  function tScanner(box) {
    var out = res(box);
    var file = h('input', { type: 'file', accept: 'image/*' });
    var mode = h('select'); ['Colour scan','Greyscale','Black & white document'].forEach(function(o){ mode.appendChild(h('option', null, o)); });
    var th = h('input', { type: 'range', min: '80', max: '220', value: '150' });
    var cv = h('canvas', { style: 'max-width:100%;border-radius:12px;display:none' });
    var img = null;
    function draw() {
      if (!img) return;
      var scale = Math.min(1, 1500/Math.max(img.width, img.height));
      cv.width = Math.round(img.width*scale); cv.height = Math.round(img.height*scale);
      var ctx = cv.getContext('2d'); ctx.drawImage(img, 0, 0, cv.width, cv.height);
      var id = ctx.getImageData(0, 0, cv.width, cv.height), d = id.data, m = mode.selectedIndex, t = parseInt(th.value);
      for (var i = 0; i < d.length; i += 4) {
        var g = 0.299*d[i] + 0.587*d[i+1] + 0.114*d[i+2];
        if (m === 0) { var f = 1.25; d[i] = (d[i]-128)*f + 140; d[i+1] = (d[i+1]-128)*f + 140; d[i+2] = (d[i+2]-128)*f + 140; }
        else if (m === 1) { var g2 = (g-128)*1.3 + 138; d[i] = d[i+1] = d[i+2] = g2; }
        else { var v = g > t ? 255 : 30; d[i] = d[i+1] = d[i+2] = v; }
      }
      ctx.putImageData(id, 0, 0); cv.style.display = 'block';
      out.textContent = 'Scan ready — download it as an image or a PDF.';
    }
    file.addEventListener('change', function(){
      var f = file.files[0]; if (!f) return;
      img = new Image(); img.onload = function(){ draw(); URL.revokeObjectURL(img.src); }; img.src = URL.createObjectURL(f);
    });
    [mode, th].forEach(function(el){ el.addEventListener('input', draw); });
    box.appendChild(field('Photo of the document', file));
    var row = h('div'); row.appendChild(field('Scan style', mode)); row.appendChild(field('B&W sharpness', th)); box.appendChild(row);
    box.appendChild(cv);
    box.appendChild(btn('Download scanned image', function(){ if (!img) { out.textContent = 'Choose a photo first.'; return; } var a = h('a', { href: cv.toDataURL('image/png'), download: 'scan.png' }); a.click(); }));
    box.appendChild(btn('Download as PDF', function(){
      if (!img) { out.textContent = 'Choose a photo first.'; return; }
      if (!window.jspdf) { out.textContent = 'PDF library is still loading — try again in a few seconds.'; return; }
      var pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
      var pw = 210, ph = 297, iw = pw - 16, ih = iw*cv.height/cv.width; if (ih > ph - 16) { ih = ph - 16; iw = ih*cv.width/cv.height; }
      pdf.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', (pw-iw)/2, 8, iw, ih); pdf.save('scan.pdf');
    }));
    out.textContent = 'Take a photo of any paper — bill, certificate, notes — and turn it into a clean scan. Everything happens on your device.';
  }
  function tNotes(box) {
    var out = res(box);
    var KEY = 'gearqo-notes';
    var title = h('input', { type: 'text', placeholder: 'Note title' });
    var body = h('textarea', { rows: '6', placeholder: 'Write your note…' });
    var list = h('div');
    function load() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } }
    function saveAll(a) { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) {} }
    function render() {
      var a = load(); list.innerHTML = '';
      if (!a.length) { list.appendChild(h('p', null, 'No saved notes yet.')); return; }
      a.forEach(function(n, i) {
        var row = h('div', { style: 'display:flex;gap:8px;align-items:center;margin:6px 0' });
        row.appendChild(h('b', { style: 'flex:1' }, n.t || 'Untitled'));
        row.appendChild(btn('Open', function(){ title.value = n.t; body.value = n.b; }));
        row.appendChild(btn('Delete', function(){ var x = load(); x.splice(i, 1); saveAll(x); render(); }));
        list.appendChild(row);
      });
    }
    box.appendChild(field('Title', title)); box.appendChild(field('Note', body));
    box.appendChild(btn('Save note', function(){ var a = load(); a.unshift({ t: title.value, b: body.value }); saveAll(a); render(); out.textContent = 'Note saved in this browser.'; }));
    box.appendChild(btn('Download as .txt', function(){ var a2 = h('a', { href: URL.createObjectURL(new Blob([(title.value ? title.value + '\n\n' : '') + body.value], { type: 'text/plain' })), download: (title.value || 'note') + '.txt' }); a2.click(); }));
    box.appendChild(list); render();
    out.textContent = 'Notes are saved only in this browser, on this device.';
  }
  function tSnippets(box) {
    var out = res(box);
    var KEY = 'gearqo-snippets';
    var title = h('input', { type: 'text', placeholder: 'Snippet name — e.g. Centre a div' });
    var lang = h('select'); ['JavaScript','HTML','CSS','Python','SQL','Other'].forEach(function(o){ lang.appendChild(h('option', null, o)); });
    var code = h('textarea', { rows: '6', placeholder: 'Paste your code…' });
    var list = h('div');
    function load() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } }
    function saveAll(a) { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) {} }
    function render() {
      var a = load(); list.innerHTML = '';
      if (!a.length) { list.appendChild(h('p', null, 'No snippets saved yet.')); return; }
      a.forEach(function(n, i) {
        var row = h('div', { style: 'display:flex;gap:8px;align-items:center;margin:6px 0' });
        row.appendChild(h('b', { style: 'flex:1' }, (n.t || 'Snippet') + ' · ' + n.l));
        row.appendChild(btn('Copy', function(){ copyText(n.c, out, 'Snippet copied.'); }));
        row.appendChild(btn('Delete', function(){ var x = load(); x.splice(i, 1); saveAll(x); render(); }));
        list.appendChild(row);
      });
    }
    box.appendChild(field('Name', title)); box.appendChild(field('Language', lang)); box.appendChild(field('Code', code));
    box.appendChild(btn('Save snippet', function(){ if (!code.value.trim()) { out.textContent = 'Paste some code first.'; return; } var a = load(); a.unshift({ t: title.value, l: lang.value, c: code.value }); saveAll(a); render(); out.textContent = 'Snippet saved in this browser.'; }));
    box.appendChild(list); render();
    out.textContent = 'Your personal code library — saved only in this browser.';
  }

  function tRedact(box) {
    var out = res(box);
    var file = h('input', { type: 'file', accept: 'image/*' });
    var cv = h('canvas', { style: 'max-width:100%;border-radius:12px;display:none;touch-action:none;cursor:crosshair' });
    var img = null, boxes = [], drag = null;
    function redraw() {
      if (!img) return;
      var ctx = cv.getContext('2d');
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
      ctx.fillStyle = '#000';
      boxes.forEach(function(b){ ctx.fillRect(b.x, b.y, b.w, b.h); });
      if (drag) ctx.fillRect(drag.x, drag.y, drag.w, drag.h);
    }
    function pos(e) {
      var r = cv.getBoundingClientRect();
      return { x: (e.clientX - r.left)*cv.width/r.width, y: (e.clientY - r.top)*cv.height/r.height };
    }
    file.addEventListener('change', function(){
      var f = file.files[0]; if (!f) return;
      img = new Image();
      img.onload = function(){
        var scale = Math.min(1, 1600/Math.max(img.width, img.height));
        cv.width = Math.round(img.width*scale); cv.height = Math.round(img.height*scale);
        boxes = []; cv.style.display = 'block'; redraw(); URL.revokeObjectURL(img.src);
        out.textContent = 'Now drag over every name, number or detail you want to hide.';
      };
      img.src = URL.createObjectURL(f);
    });
    cv.addEventListener('pointerdown', function(e){ if (!img) return; var p = pos(e); drag = { x: p.x, y: p.y, w: 0, h: 0, sx: p.x, sy: p.y }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', function(e){ if (!drag) return; var p = pos(e); drag.x = Math.min(drag.sx, p.x); drag.y = Math.min(drag.sy, p.y); drag.w = Math.abs(p.x - drag.sx); drag.h = Math.abs(p.y - drag.sy); redraw(); });
    cv.addEventListener('pointerup', function(){ if (!drag) return; if (drag.w > 4 && drag.h > 4) boxes.push({ x: drag.x, y: drag.y, w: drag.w, h: drag.h }); drag = null; redraw(); out.textContent = boxes.length + ' area(s) hidden. Download when you are done.'; });
    box.appendChild(field('Photo or screenshot of the document', file));
    box.appendChild(cv);
    box.appendChild(btn('Undo last box', function(){ boxes.pop(); redraw(); }));
    box.appendChild(btn('Clear all boxes', function(){ boxes = []; redraw(); }));
    box.appendChild(btn('Download redacted image', function(){
      if (!img) { out.textContent = 'Choose an image first.'; return; }
      redraw();
      var a = h('a', { href: cv.toDataURL('image/png'), download: 'redacted.png' }); a.click();
      out.textContent = 'Downloaded. The black boxes are burned into this image — the hidden details cannot be recovered from it.';
    }));
    out.textContent = 'Hide names, phone numbers, account numbers and addresses before you share a document. The photo never leaves your device.';
  }

  function wavBlob(buffer) {
    var nCh = Math.min(2, buffer.numberOfChannels), len = buffer.length, rate = buffer.sampleRate;
    var bytes = 44 + len*nCh*2, ab = new ArrayBuffer(bytes), v = new DataView(ab);
    function ws(off, s) { for (var i = 0; i < s.length; i++) v.setUint8(off+i, s.charCodeAt(i)); }
    ws(0, 'RIFF'); v.setUint32(4, bytes-8, true); ws(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
    v.setUint16(22, nCh, true); v.setUint32(24, rate, true); v.setUint32(28, rate*nCh*2, true); v.setUint16(32, nCh*2, true); v.setUint16(34, 16, true);
    ws(36, 'data'); v.setUint32(40, len*nCh*2, true);
    var chans = []; for (var c = 0; c < nCh; c++) chans.push(buffer.getChannelData(c));
    var off = 44;
    for (var i = 0; i < len; i++) for (var c2 = 0; c2 < nCh; c2++) { var s = Math.max(-1, Math.min(1, chans[c2][i])); v.setInt16(off, s < 0 ? s*0x8000 : s*0x7FFF, true); off += 2; }
    return new Blob([ab], { type: 'audio/wav' });
  }
  function saveBlob(blob, name) { var a = h('a', { href: URL.createObjectURL(blob), download: name }); a.click(); }
  function decodeFile(file, out, cb) {
    out.textContent = 'Reading the audio…';
    var ac = new (window.AudioContext || window.webkitAudioContext)();
    file.arrayBuffer().then(function(ab){ return ac.decodeAudioData(ab); }).then(function(buf){ cb(buf); }).catch(function(){ out.textContent = 'That file could not be read as audio. Try an MP3 or WAV file.'; });
  }

  /* ---------- MP3 Noise Cleaner — spectral-gate noise reduction (pure DSP on TV, unit-tested) ----------
     Steady-noise removal: estimate the noise spectrum from the quietest frames of the
     recording itself, then gate every frame against it (spectral subtraction with a
     floor, smoothed across frequency and time so the result stays natural). */
  var NC_N = 2048, NC_HOP = 512;
  var NC_WIN = new Float32Array(NC_N);
  for (var nci = 0; nci < NC_N; nci++) NC_WIN[nci] = 0.5 - 0.5 * Math.cos(2 * Math.PI * nci / NC_N);
  TV.NC_PRESETS = {
    light: { alpha: 1.0, floor: 0.30 },
    medium: { alpha: 1.7, floor: 0.15 },
    strong: { alpha: 2.6, floor: 0.07 }
  };
  function ncFft(re, im) {
    var n = re.length, i, j = 0, bit, len, a, b, tr, ti, ur, ui, vr, vi, wr, wi, wpr, wpi, t;
    for (i = 1; i < n; i++) {
      bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { tr = re[i]; re[i] = re[j]; re[j] = tr; ti = im[i]; im[i] = im[j]; im[j] = ti; }
    }
    for (len = 2; len <= n; len <<= 1) {
      var ang = -2 * Math.PI / len;
      wpr = Math.cos(ang); wpi = Math.sin(ang);
      for (i = 0; i < n; i += len) {
        wr = 1; wi = 0;
        for (j = 0; j < len / 2; j++) {
          a = i + j; b = a + len / 2;
          ur = re[a]; ui = im[a];
          vr = re[b] * wr - im[b] * wi; vi = re[b] * wi + im[b] * wr;
          re[a] = ur + vr; im[a] = ui + vi;
          re[b] = ur - vr; im[b] = ui - vi;
          t = wr * wpr - wi * wpi; wi = wr * wpi + wi * wpr; wr = t;
        }
      }
    }
  }
  function ncIfft(re, im) {
    var n = re.length, i;
    for (i = 0; i < n; i++) im[i] = -im[i];
    ncFft(re, im);
    for (i = 0; i < n; i++) { re[i] /= n; im[i] = -im[i] / n; }
  }
  /* channels: array of Float32Array of equal length. Resolves {channels, beforeDb, afterDb}
     where the dB values are the measured background-noise level in the quietest frames. */
  TV.ncClean = function (channels, presetKey, onProgress) {
    var P = TV.NC_PRESETS[presetKey] || TV.NC_PRESETS.medium;
    var nCh = channels.length, len = channels[0].length, c, i, f, k;
    var pad = NC_N, Lp = len + 2 * pad, half = NC_N / 2 + 1;
    var F = Math.max(1, Math.floor((Lp - NC_N) / NC_HOP) + 1);
    var padded = [];
    for (c = 0; c < nCh; c++) { var pc = new Float32Array(Lp); pc.set(channels[c], pad); padded.push(pc); }
    /* frame loudness on the channel mix (subsampled step 2 — plenty for a loudness ranking) */
    var rms = new Float32Array(F);
    for (f = 0; f < F; f++) {
      var s0 = f * NC_HOP, acc = 0;
      for (c = 0; c < nCh; c++) { var d0 = padded[c]; for (i = 0; i < NC_N; i += 2) { var v0 = d0[s0 + i]; acc += v0 * v0; } }
      rms[f] = Math.sqrt(acc / ((NC_N / 2) * nCh));
    }
    /* quietest frames carry the noise profile; drop pure digital-silence frames when real ones exist */
    var order = []; for (f = 0; f < F; f++) order.push(f);
    order.sort(function (a, b) { return rms[a] - rms[b]; });
    var band = order.slice(0, Math.max(4, Math.floor(F * 0.25)));
    var real = band.filter(function (fi) { return rms[fi] > 1e-5; });
    var quiet = (real.length >= 4 ? real : band).slice(0, 300);
    var beforeAcc = 0; for (i = 0; i < quiet.length; i++) beforeAcc += rms[quiet[i]];
    var beforeRms = quiet.length ? beforeAcc / quiet.length : 0;
    /* average magnitude spectrum of the quiet frames, per channel */
    var re = new Float32Array(NC_N), im = new Float32Array(NC_N);
    var noise = [];
    for (c = 0; c < nCh; c++) {
      var accN = new Float32Array(half), dN = padded[c];
      for (var qi = 0; qi < quiet.length; qi++) {
        var s1 = quiet[qi] * NC_HOP;
        for (i = 0; i < NC_N; i++) { re[i] = dN[s1 + i] * NC_WIN[i]; im[i] = 0; }
        ncFft(re, im);
        for (k = 0; k < half; k++) accN[k] += Math.sqrt(re[k] * re[k] + im[k] * im[k]);
      }
      for (k = 0; k < half; k++) accN[k] /= (quiet.length || 1);
      noise.push(accN);
    }
    var wsum = new Float32Array(Lp), outs = [];
    function processChannel(ci) {
      return new Promise(function (resolve) {
        var d = padded[ci], Nz = noise[ci], out = new Float32Array(Lp);
        var prevG = new Float32Array(half), G = new Float32Array(half), Gs = new Float32Array(half);
        for (k = 0; k < half; k++) prevG[k] = 1;
        var fr = 0;
        function step() {
          var end = Math.min(F, fr + 150);
          for (; fr < end; fr++) {
            var s0 = fr * NC_HOP;
            for (i = 0; i < NC_N; i++) { re[i] = d[s0 + i] * NC_WIN[i]; im[i] = 0; }
            ncFft(re, im);
            for (k = 0; k < half; k++) {
              var M = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
              var g = M > 1e-9 ? (M - P.alpha * Nz[k]) / M : P.floor;
              G[k] = g < P.floor ? P.floor : (g > 1 ? 1 : g);
            }
            for (k = 0; k < half; k++) {
              var gs = 0.25 * G[Math.max(0, k - 1)] + 0.5 * G[k] + 0.25 * G[Math.min(half - 1, k + 1)];
              if (gs < prevG[k]) gs = 0.55 * prevG[k] + 0.45 * gs;
              Gs[k] = gs; prevG[k] = gs;
            }
            for (k = 0; k < half; k++) { re[k] *= Gs[k]; im[k] *= Gs[k]; }
            for (k = half; k < NC_N; k++) { var kk = NC_N - k; re[k] *= Gs[kk]; im[k] *= Gs[kk]; }
            ncIfft(re, im);
            for (i = 0; i < NC_N; i++) { out[s0 + i] += re[i] * NC_WIN[i]; if (ci === 0) wsum[s0 + i] += NC_WIN[i] * NC_WIN[i]; }
          }
          if (onProgress) onProgress((ci + fr / F) / nCh);
          if (fr < F) setTimeout(step, 0); else resolve(out);
        }
        step();
      });
    }
    var chain = Promise.resolve();
    for (c = 0; c < nCh; c++) (function (ci) {
      chain = chain.then(function () { return processChannel(ci); }).then(function (o) { outs[ci] = o; });
    })(c);
    return chain.then(function () {
      /* measured noise level after cleaning, over the same quiet frames */
      var afterAcc = 0;
      for (var qi2 = 0; qi2 < quiet.length; qi2++) {
        var s2 = quiet[qi2] * NC_HOP, a2 = 0;
        for (c = 0; c < nCh; c++) { var dA = outs[c]; for (i = 0; i < NC_N; i += 2) { var w = wsum[s2 + i]; var vA = w > 1e-3 ? dA[s2 + i] / w : 0; a2 += vA * vA; } }
        afterAcc += Math.sqrt(a2 / ((NC_N / 2) * nCh));
      }
      var afterRms = quiet.length ? afterAcc / quiet.length : 0;
      var result = [], peak = 0;
      for (c = 0; c < nCh; c++) {
        var o = new Float32Array(len);
        for (i = 0; i < len; i++) { var w2 = wsum[i + pad]; o[i] = w2 > 1e-3 ? outs[c][i + pad] / w2 : 0; if (Math.abs(o[i]) > peak) peak = Math.abs(o[i]); }
        result.push(o);
      }
      if (peak > 0.98) { var sc = 0.98 / peak; for (c = 0; c < nCh; c++) for (i = 0; i < len; i++) result[c][i] *= sc; }
      function toDb(x) { return x > 0 ? Math.round(20 * Math.log(x) / Math.LN10 * 10) / 10 : -100; }
      return { channels: result, beforeDb: toDb(beforeRms), afterDb: toDb(afterRms) };
    });
  };
  function tVocalRemover(box) {
    var out = res(box);
    var file = h('input', { type: 'file', accept: 'audio/*' });
    var mode = h('select'); ['Remove vocals (karaoke / instrumental)','Extract the centre (usually the voice)'].forEach(function(o){ mode.appendChild(h('option', null, o)); });
    box.appendChild(field('Song file (MP3, WAV…)', file)); box.appendChild(field('Mode', mode));
    box.appendChild(btn('Process and download', function(){
      var f = file.files[0]; if (!f) { out.textContent = 'Choose a song file first.'; return; }
      decodeFile(f, out, function(buf){
        var n = buf.length, off = new OfflineAudioContext(2, n, buf.sampleRate), src = off.createBufferSource(); src.buffer = buf;
        var proc = off.createScriptProcessor ? null : null;
        var gainNode = off.createGain(); src.connect(gainNode); gainNode.connect(off.destination); src.start();
        // channel math is done after render by mixing manually below
        off.startRendering().then(function(){
          var L = buf.numberOfChannels > 0 ? buf.getChannelData(0) : null, R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
          var outBuf = new OfflineAudioContext(2, n, buf.sampleRate).createBuffer(2, n, buf.sampleRate);
          var oL = outBuf.getChannelData(0), oR = outBuf.getChannelData(1), extract = mode.selectedIndex === 1;
          for (var i = 0; i < n; i++) { var val = extract ? (L[i]+R[i])/2 : (L[i]-R[i])/2; oL[i] = val; oR[i] = val; }
          saveBlob(wavBlob(outBuf), extract ? 'vocals.wav' : 'instrumental.wav');
          out.textContent = 'Done — your file is downloading. This classic method works best when the voice sits in the centre of the mix; some songs keep echoes of the vocal.';
        });
      });
    }));
    out.textContent = 'Works on most songs where the singer is in the centre. The file never leaves your device.';
  }
  function tAudioTrimmer(box) {
    var out = res(box);
    var file = h('input', { type: 'file', accept: 'audio/*' });
    var start = num({ placeholder: 'Start (seconds)', step: 'any', value: '0' }), end = num({ placeholder: 'End (seconds)', step: 'any', value: '30' });
    var dur = h('p');
    var buf = null;
    file.addEventListener('change', function(){ var f = file.files[0]; if (!f) return; decodeFile(f, out, function(b){ buf = b; dur.textContent = 'Song length: ' + b.duration.toFixed(1) + ' seconds.'; end.value = Math.min(30, Math.floor(b.duration)); }); });
    box.appendChild(field('Audio file', file)); box.appendChild(dur);
    var row = h('div'); row.appendChild(field('Start (sec)', start)); row.appendChild(field('End (sec)', end)); box.appendChild(row);
    box.appendChild(btn('Trim and download', function(){
      if (!buf) { out.textContent = 'Choose an audio file first.'; return; }
      var s = Math.max(0, parseFloat(start.value)||0), e = Math.min(buf.duration, parseFloat(end.value)||0);
      if (!(e > s)) { out.textContent = 'End must be after start.'; return; }
      var rate = buf.sampleRate, len = Math.floor((e-s)*rate), ob = new OfflineAudioContext(2, len, rate).createBuffer(buf.numberOfChannels, len, rate);
      for (var c = 0; c < buf.numberOfChannels; c++) { var src = buf.getChannelData(c), dst = ob.getChannelData(c), off = Math.floor(s*rate); for (var i = 0; i < len; i++) dst[i] = src[off+i] || 0; }
      saveBlob(wavBlob(ob), 'trimmed.wav'); out.textContent = 'Done — trimmed audio is downloading.';
    }));
  }
  function tSpeedChanger(box) {
    var out = res(box);
    var file = h('input', { type: 'file', accept: 'audio/*' });
    var rate = h('input', { type: 'range', min: '50', max: '200', value: '100' });
    var lab = h('p', null, 'Speed: 1.00\u00D7');
    rate.addEventListener('input', function(){ lab.textContent = 'Speed: ' + (rate.value/100).toFixed(2) + '\u00D7'; });
    var keep = h('input', { type: 'checkbox' }); keep.checked = true;
    box.appendChild(field('Audio file', file)); box.appendChild(field('Speed', rate)); box.appendChild(lab);
    var row = h('label'); row.appendChild(keep); row.appendChild(document.createTextNode(' Keep the pitch natural (untick for chipmunk / deep voice)')); box.appendChild(row);
    box.appendChild(btn('Apply and download', function(){
      var f = file.files[0]; if (!f) { out.textContent = 'Choose an audio file first.'; return; }
      decodeFile(f, out, function(buf){
        var r = rate.value/100, off = new OfflineAudioContext(buf.numberOfChannels, Math.ceil(buf.length/r), buf.sampleRate);
        var src = off.createBufferSource(); src.buffer = buf; src.playbackRate.value = r;
        if ('preservesPitch' in src) src.preservesPitch = keep.checked;
        src.connect(off.destination); src.start();
        off.startRendering().then(function(rb){ saveBlob(wavBlob(rb), 'speed-changed.wav'); out.textContent = 'Done — your file is downloading.'; });
      });
    }));
  }
  function tAudioEnhancer(box) {
    var out = res(box);
    var file = h('input', { type: 'file', accept: 'audio/*' });
    box.appendChild(field('Audio file (voice note, song, recording…)', file));
    box.appendChild(btn('Clean it up and download', function(){
      var f = file.files[0]; if (!f) { out.textContent = 'Choose an audio file first.'; return; }
      decodeFile(f, out, function(buf){
        var off = new OfflineAudioContext(buf.numberOfChannels, buf.length, buf.sampleRate);
        var src = off.createBufferSource(); src.buffer = buf;
        var hp = off.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 70;
        var comp = off.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4;
        var g = off.createGain(); g.gain.value = 1.4;
        src.connect(hp); hp.connect(comp); comp.connect(g); g.connect(off.destination); src.start();
        off.startRendering().then(function(rb){
          // normalise to 0.95 peak
          var peak = 0; for (var c = 0; c < rb.numberOfChannels; c++) { var d = rb.getChannelData(c); for (var i = 0; i < d.length; i += 7) peak = Math.max(peak, Math.abs(d[i])); }
          if (peak > 0) { var k = 0.95/peak; for (var c2 = 0; c2 < rb.numberOfChannels; c2++) { var d2 = rb.getChannelData(c2); for (var j = 0; j < d2.length; j++) d2[j] *= k; } }
          saveBlob(wavBlob(rb), 'cleaned.wav');
          out.textContent = 'Done — low rumble removed, levels evened and volume normalised. Your cleaned file is downloading.';
        });
      });
    }));
    out.textContent = 'Removes low rumble and hum, evens out loud and quiet parts, and sets a healthy volume. For voice notes, songs and recordings.';
  }
  function tMp3NoiseCleaner(box) {
    var out = res(box);
    var file = h('input', { type: 'file', accept: 'audio/*,.mp3,.wav,.m4a,.ogg,.opus,.flac' });
    var strength = h('select');
    [['light', 'Light — gentle, keeps the sound most natural'], ['medium', 'Medium — fan, hiss and hum (recommended)'], ['strong', 'Strong — hardest cleaning, may soften some detail']].forEach(function (o) {
      var op = h('option', { value: o[0] }, o[1]); if (o[0] === 'medium') op.selected = true; strength.appendChild(op);
    });
    var buf = null, origName = 'recording';
    var beforeWrap = h('div');
    file.addEventListener('change', function () {
      var f = file.files[0]; if (!f) return;
      origName = (f.name || 'recording').replace(/\.[^.]+$/, '') || 'recording';
      beforeWrap.innerHTML = ''; buf = null;
      decodeFile(f, out, function (b) {
        buf = b;
        beforeWrap.appendChild(h('p', null, 'Before — your original recording (' + b.duration.toFixed(1) + ' seconds):'));
        beforeWrap.appendChild(h('audio', { controls: 'controls', src: URL.createObjectURL(f), style: 'width:100%' }));
        out.textContent = 'Ready. Pick a strength and tap "Remove the noise". Longer files take longer to clean.';
      });
    });
    box.appendChild(field('Your audio file (MP3, WAV, M4A, OGG…)', file));
    box.appendChild(beforeWrap);
    box.appendChild(field('Cleaning strength', strength));
    var cleanBtn = btn('Remove the noise', function () {
      if (!buf) { out.textContent = 'Choose an audio file first.'; return; }
      cleanBtn.disabled = true;
      out.textContent = 'Cleaning… 0% — keep this tab open.';
      var chans = [];
      for (var c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
      TV.ncClean(chans, strength.value, function (p) { out.textContent = 'Cleaning… ' + Math.round(p * 100) + '% — keep this tab open.'; }).then(function (r) {
        var ob = new OfflineAudioContext(buf.numberOfChannels, buf.length, buf.sampleRate).createBuffer(buf.numberOfChannels, buf.length, buf.sampleRate);
        for (var c2 = 0; c2 < buf.numberOfChannels; c2++) ob.getChannelData(c2).set(r.channels[c2]);
        var blob = wavBlob(ob), url = URL.createObjectURL(blob);
        out.innerHTML = '';
        out.appendChild(h('p', null, 'After — your cleaned recording:'));
        out.appendChild(h('audio', { controls: 'controls', src: url, style: 'width:100%' }));
        out.appendChild(btn('Download cleaned file (WAV)', function () { saveBlob(blob, origName + '-clean.wav'); }));
        var red = Math.round((r.beforeDb - r.afterDb) * 10) / 10;
        out.appendChild(h('p', null, red >= 2
          ? 'Measured on your file: background noise went from ' + r.beforeDb + ' dB to ' + r.afterDb + ' dB — about ' + red + ' dB quieter. Listen to both and keep the one you like.'
          : 'Measured on your file: the background noise level barely changed (' + r.beforeDb + ' dB → ' + r.afterDb + ' dB) — this recording was already fairly clean, or its noise keeps changing, which no cleaner can fully remove.'));
        cleanBtn.disabled = false;
      }).catch(function () {
        out.textContent = 'Something went wrong while cleaning that file. Try a shorter file, or the Light strength.';
        cleanBtn.disabled = false;
      });
    });
    box.appendChild(cleanBtn);
    out.textContent = 'Removes steady background noise — fan hum, hiss, air-conditioner and traffic drone — from your own recording. It works best when the noise stays the same from start to end. It cannot fully remove crowd noise, echoes, or sounds that keep changing. Everything is processed on this device — your file is never uploaded.';
  }
  function tMetronome(box) {
    var out = res(box);
    var bpm = h('input', { type: 'range', min: '40', max: '220', value: '90' });
    var lab = h('div', { 'class': 'big' }, '90 BPM');
    var ac = null, iv = null, beat = 0;
    bpm.addEventListener('input', function(){ lab.textContent = bpm.value + ' BPM'; if (iv) { start(); } });
    function click(accent) {
      var o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = accent ? 1600 : 1000; o.connect(g); g.connect(ac.destination);
      var t = ac.currentTime; g.gain.setValueAtTime(0.6, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
      o.start(t); o.stop(t + 0.08);
    }
    function start() {
      stop(); ac = ac || new (window.AudioContext || window.webkitAudioContext)(); beat = 0;
      click(true);
      iv = setInterval(function(){ beat++; click(beat % 4 === 0); }, 60000/parseInt(bpm.value));
    }
    function stop() { if (iv) { clearInterval(iv); iv = null; } }
    box.appendChild(field('Tempo', bpm)); box.appendChild(lab);
    box.appendChild(btn('Start', start)); box.appendChild(btn('Stop', stop));
    var taps = [];
    box.appendChild(btn('Tap tempo', function(){
      var now = Date.now(); taps.push(now); if (taps.length > 5) taps.shift();
      if (taps.length > 1) { var avg = (taps[taps.length-1] - taps[0])/(taps.length-1); var b = Math.round(60000/avg); if (b >= 40 && b <= 220) { bpm.value = b; lab.textContent = b + ' BPM (from your taps)'; } }
    }));
    out.textContent = 'The strong click starts each group of four beats.';
  }

  function tImageUpscaler(box) {
    var out = res(box);
    var file = h('input', { type: 'file', accept: 'image/*' });
    var scaleSel = h('select'); ['2','3','4'].forEach(function(o){ scaleSel.appendChild(h('option', null, o + '\u00D7 bigger')); });
    var sharp = h('input', { type: 'range', min: '0', max: '100', value: '45' });
    var enh = h('input', { type: 'checkbox' }); enh.checked = true;
    var prev = h('canvas', { style: 'max-width:100%;border-radius:12px;display:none' });
    var img = null;
    file.addEventListener('change', function(){
      var f = file.files[0]; if (!f) return;
      img = new Image();
      img.onload = function(){ out.textContent = 'Image loaded: ' + img.width + '\u00D7' + img.height + ' px. Choose the size and press Enhance.'; URL.revokeObjectURL(img.src); };
      img.src = URL.createObjectURL(f);
    });
    box.appendChild(field('Low-quality image', file));
    var row = h('div'); row.appendChild(field('Upscale', scaleSel)); row.appendChild(field('Sharpening', sharp)); box.appendChild(row);
    var row2 = h('label'); row2.appendChild(enh); row2.appendChild(document.createTextNode(' Auto-enhance colour & contrast')); box.appendChild(row2);
    box.appendChild(prev);
    box.appendChild(btn('Enhance and download', function(){
      if (!img) { out.textContent = 'Choose an image first.'; return; }
      out.textContent = 'Working… big images can take a few seconds.';
      setTimeout(function(){
        var f = parseInt(scaleSel.value);
        var tw = img.width*f, th2 = img.height*f, mx = Math.max(tw, th2);
        if (mx > 4200) { var k = 4200/mx; tw = Math.round(tw*k); th2 = Math.round(th2*k); }
        // step-upscale for smoother results
        var cur = document.createElement('canvas'); cur.width = img.width; cur.height = img.height;
        cur.getContext('2d').drawImage(img, 0, 0);
        while (cur.width < tw) {
          var nw = Math.min(tw, Math.round(cur.width*1.5)), nh = Math.round(nw*cur.height/cur.width);
          var nc = document.createElement('canvas'); nc.width = nw; nc.height = nh;
          var nctx = nc.getContext('2d'); nctx.imageSmoothingEnabled = true; nctx.imageSmoothingQuality = 'high';
          nctx.drawImage(cur, 0, 0, nw, nh); cur = nc;
        }
        if (enh.checked) { var ectx = cur.getContext('2d'); ectx.filter = 'contrast(1.07) saturate(1.15) brightness(1.02)'; ectx.drawImage(cur, 0, 0); ectx.filter = 'none'; }
        // unsharp mask
        var sAmt = parseInt(sharp.value)/100*0.9;
        if (sAmt > 0) {
          var ctx = cur.getContext('2d'), id = ctx.getImageData(0, 0, cur.width, cur.height), d = id.data, w = cur.width, hh = cur.height;
          var src = new Uint8ClampedArray(d), kern = [0,-sAmt,0,-sAmt,1+4*sAmt,-sAmt,0,-sAmt,0];
          for (var y = 1; y < hh-1; y++) for (var x = 1; x < w-1; x++) {
            var idx = (y*w+x)*4;
            for (var ch = 0; ch < 3; ch++) {
              var sum = 0, ki = 0;
              for (var ky = -1; ky <= 1; ky++) for (var kx = -1; kx <= 1; kx++) { sum += src[((y+ky)*w+(x+kx))*4+ch]*kern[ki++]; }
              d[idx+ch] = sum;
            }
          }
          ctx.putImageData(id, 0, 0);
        }
        prev.width = cur.width; prev.height = cur.height; prev.getContext('2d').drawImage(cur, 0, 0); prev.style.display = 'block';
        var a = h('a', { href: cur.toDataURL('image/png'), download: 'enhanced.png' }); a.click();
        out.textContent = 'Done — enhanced image ' + cur.width + '\u00D7' + cur.height + ' px is downloading.';
      }, 30);
    }));
    out.textContent = 'Enlarges 2–4\u00D7 with smooth scaling, sharpening and colour enhancement. Honest note: this cleans and enlarges — it cannot invent detail that was never in the photo.';
  }
  function tVideoEnhancer(box) {
    var out = res(box);
    var file = h('input', { type: 'file', accept: 'video/*' });
    var vid = h('video', { controls: 'true', style: 'width:100%;border-radius:12px;display:none' });
    var bright = h('input', { type: 'range', min: '70', max: '140', value: '105' });
    var contr = h('input', { type: 'range', min: '70', max: '150', value: '112' });
    var sat = h('input', { type: 'range', min: '50', max: '180', value: '118' });
    var resSel = h('select'); ['Keep original','720p HD','1080p Full HD'].forEach(function(o){ resSel.appendChild(h('option', null, o)); });
    function filt() { return 'brightness(' + bright.value/100 + ') contrast(' + contr.value/100 + ') saturate(' + sat.value/100 + ')'; }
    [bright, contr, sat].forEach(function(el){ el.addEventListener('input', function(){ vid.style.filter = filt(); }); });
    file.addEventListener('change', function(){
      var f = file.files[0]; if (!f) return;
      vid.src = URL.createObjectURL(f); vid.style.display = 'block'; vid.style.filter = filt();
      out.textContent = 'Preview the look with the sliders, then press Enhance.';
    });
    box.appendChild(field('Low-quality video', file)); box.appendChild(vid);
    var r1 = h('div'); r1.appendChild(field('Brightness', bright)); r1.appendChild(field('Contrast', contr)); box.appendChild(r1);
    var r2 = h('div'); r2.appendChild(field('Colour', sat)); r2.appendChild(field('Output size', resSel)); box.appendChild(r2);
    box.appendChild(btn('Enhance and download', function(){
      if (!vid.src) { out.textContent = 'Choose a video first.'; return; }
      try {
        var vw = vid.videoWidth, vh = vid.videoHeight, target = [0, 720, 1080][resSel.selectedIndex];
        var oh = target ? Math.min(target, vh*1.5) : vh, ow = Math.round(vw*oh/vh);
        var cv = document.createElement('canvas'); cv.width = ow - (ow % 2); cv.height = oh - (oh % 2);
        var ctx = cv.getContext('2d');
        var stream = cv.captureStream(30);
        var AC = new (window.AudioContext || window.webkitAudioContext)();
        try { var msrc = AC.createMediaElementSource(vid); var dest = AC.createMediaStreamDestination(); msrc.connect(dest); dest.stream.getAudioTracks().forEach(function(t){ stream.addTrack(t); }); } catch (e) {}
        var rec = new MediaRecorder(stream, { mimeType: 'video/webm' }), chunks = [];
        rec.ondataavailable = function(e){ if (e.data.size) chunks.push(e.data); };
        rec.onstop = function(){ saveBlob(new Blob(chunks, { type: 'video/webm' }), 'enhanced-video.webm'); out.textContent = 'Done — your enhanced video is downloading (WebM format, plays in Chrome and most apps).'; };
        function loop(){ if (vid.paused || vid.ended) return; ctx.filter = filt(); ctx.drawImage(vid, 0, 0, cv.width, cv.height); out.textContent = 'Enhancing… ' + Math.round(vid.currentTime/Math.max(1, vid.duration)*100) + '% — keep this tab open.'; requestAnimationFrame(loop); }
        vid.currentTime = 0; vid.play(); rec.start(200); loop();
        vid.onended = function(){ setTimeout(function(){ rec.stop(); }, 300); };
      } catch (err) { out.textContent = 'Your browser could not process this video. Try Chrome and a shorter clip.'; }
    }));
    out.textContent = 'Boosts brightness, contrast and colour and can upscale the size. It processes in real time — a 1-minute video takes about 1 minute. Colour and clarity improve; detail that was never recorded cannot be created.';
  }

  function tStatusMaker(box) {
    var out = res(box);
    var W = 1080, H = 1920;
    var file = h('input', { type: 'file', accept: 'image/*' });
    var nameIn = h('input', { type: 'text', placeholder: 'Name — e.g. Priya' });
    var subIn = h('input', { type: 'text', placeholder: 'Extra line — e.g. 25.12.2026 or Wishing you joy' });
    var tplSel = h('select');
    ['Birthday — Party (dark)', 'Birthday — Pastel (light)', 'Anniversary — Gold', 'Anniversary — Rose'].forEach(function(o){ tplSel.appendChild(h('option', null, o)); });
    var zoom = h('input', { type: 'range', min: '100', max: '300', value: '100' });
    var cv = h('canvas', { width: W, height: H, style: 'max-width:340px;width:100%;border-radius:14px;touch-action:none;cursor:grab' });
    var img = null, offX = 0, offY = 0, drag = null;
    var confetti = []; for (var i = 0; i < 90; i++) confetti.push({ x: (i*197) % W, y: (i*331) % H, r: 4 + (i % 5)*2, rot: (i*47) % 360, c: i % 5 });
    function heart(ctx, x, y, s, col) {
      ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.fillStyle = col; ctx.beginPath();
      ctx.moveTo(0, 10); ctx.bezierCurveTo(-22, -8, -10, -26, 0, -12); ctx.bezierCurveTo(10, -26, 22, -8, 0, 10); ctx.fill(); ctx.restore();
    }
    function balloon(ctx, x, y, s, col) {
      ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 34); ctx.bezierCurveTo(-8, 52, 8, 66, 0, 84); ctx.stroke();
      ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(0, 0, 26, 34, 0, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.ellipse(-9, -12, 7, 12, -0.4, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-5, 36); ctx.lineTo(5, 36); ctx.lineTo(0, 44); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    function draw() {
      var ctx = cv.getContext('2d'), t = tplSel.selectedIndex;
      var conf = [
        { bg: ['#2b1055', '#7597de'], frame: '#ffd76a', title: 'Happy Birthday', tc: '#ffffff', pal: ['#ff5d8f', '#ffd166', '#6aebff', '#95ff8a', '#c39bff'] },
        { bg: ['#ffeef6', '#ffd9e8'], frame: '#e2547a', title: 'Happy Birthday', tc: '#7a1f3d', pal: ['#ff8fab', '#e2547a', '#ffb3c9', '#c9184a', '#ffccd5'] },
        { bg: ['#0c0a08', '#2a2118'], frame: '#d4af37', title: 'Happy Anniversary', tc: '#f5d97e', pal: ['#d4af37', '#f5d97e', '#b8860b', '#fff2c0', '#a67c00'] },
        { bg: ['#3d0c1e', '#7a1f3d'], frame: '#ffb3c9', title: 'Happy Anniversary', tc: '#ffffff', pal: ['#ff8fab', '#ffb3c9', '#e2547a', '#fff0f3', '#c9184a'] }
      ][t];
      var g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, conf.bg[0]); g.addColorStop(1, conf.bg[1]);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      confetti.forEach(function(c){ ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot*Math.PI/180); ctx.fillStyle = conf.pal[c.c]; ctx.globalAlpha = 0.5; ctx.fillRect(-c.r, -c.r/2, c.r*2, c.r); ctx.restore(); });
      ctx.globalAlpha = 1;
      if (t === 0 || t === 1) { balloon(ctx, 120, 130, 1.5, conf.pal[0]); balloon(ctx, 950, 110, 1.3, conf.pal[1]); balloon(ctx, 880, 260, 1.0, conf.pal[3]); balloon(ctx, 190, 300, 0.9, conf.pal[2]); }
      if (t >= 2) { heart(ctx, 130, 130, 2.2, conf.pal[0]); heart(ctx, 950, 120, 1.8, conf.pal[1]); heart(ctx, 880, 300, 1.2, conf.pal[0]); heart(ctx, 200, 290, 1.1, conf.pal[1]); }
      ctx.textAlign = 'center';
      ctx.fillStyle = conf.tc; ctx.font = '900 96px Georgia, serif';
      ctx.fillText(conf.title, W/2, 210);
      // photo frame
      var fx = 90, fy = 330, fw = W - 180, fh = 1090;
      ctx.save();
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(fx, fy, fw, fh, 36); else ctx.rect(fx, fy, fw, fh);
      ctx.clip();
      ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(fx, fy, fw, fh);
      if (img) {
        var z = zoom.value/100, base = Math.max(fw/img.width, fh/img.height), dw = img.width*base*z, dh = img.height*base*z;
        ctx.drawImage(img, fx + (fw-dw)/2 + offX, fy + (fh-dh)/2 + offY, dw, dh);
      } else {
        ctx.fillStyle = conf.tc; ctx.font = '700 44px Arial'; ctx.fillText('Your photo appears here', W/2, fy + fh/2);
      }
      ctx.restore();
      ctx.strokeStyle = conf.frame; ctx.lineWidth = 10;
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(fx, fy, fw, fh, 36); else ctx.rect(fx, fy, fw, fh); ctx.stroke();
      ctx.strokeStyle = conf.frame; ctx.lineWidth = 4; ctx.strokeRect(28, 28, W-56, H-56);
      var nm = nameIn.value.trim();
      if (nm) { ctx.fillStyle = conf.tc; ctx.font = '900 84px Georgia, serif'; ctx.fillText(nm, W/2, 1560); }
      var sb = subIn.value.trim();
      if (sb) { ctx.fillStyle = conf.tc; ctx.font = 'italic 46px Georgia, serif'; ctx.fillText(sb, W/2, 1650); }
      ctx.fillStyle = conf.tc; ctx.globalAlpha = 0.55; ctx.font = '32px Arial'; ctx.fillText('Made with Gearqo', W/2, 1835); ctx.globalAlpha = 1;
    }
    function pos(e) { var r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left)*W/r.width, y: (e.clientY - r.top)*H/r.height }; }
    cv.addEventListener('pointerdown', function(e){ if (!img) return; var p = pos(e); drag = { x: p.x, y: p.y, ox: offX, oy: offY }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', function(e){ if (!drag) return; var p = pos(e); offX = drag.ox + (p.x - drag.x); offY = drag.oy + (p.y - drag.y); draw(); });
    cv.addEventListener('pointerup', function(){ drag = null; });
    file.addEventListener('change', function(){
      var f = file.files[0]; if (!f) return;
      img = new Image(); img.onload = function(){ offX = 0; offY = 0; draw(); URL.revokeObjectURL(img.src); }; img.src = URL.createObjectURL(f);
    });
    [nameIn, subIn, tplSel, zoom].forEach(function(el){ el.addEventListener('input', draw); });
    box.appendChild(field('Your photo', file));
    box.appendChild(field('Template', tplSel));
    var row = h('div'); row.appendChild(field('Name on the design', nameIn)); row.appendChild(field('Extra line (date / wishes)', subIn)); box.appendChild(row);
    box.appendChild(field('Photo zoom (drag the photo to move it)', zoom));
    box.appendChild(cv);
    box.appendChild(btn('Download status image', function(){
      if (!img) { out.textContent = 'Add your photo first.'; return; }
      draw();
      var a = h('a', { href: cv.toDataURL('image/png'), download: 'status.png' }); a.click();
      out.textContent = 'Downloaded — 1080\u00D71920, ready for WhatsApp status.';
    }));
    draw();
    out.textContent = 'Your photo is never uploaded anywhere — the design is made inside your browser, on your device.';
  }


  /* ---------- designer batch (2026-12-24) ---------- */
  function dataUrlBytes(u) {
    var b = atob(u.split(',')[1]), arr = new Uint8Array(b.length), i;
    for (i = 0; i < b.length; i++) arr[i] = b.charCodeAt(i);
    return arr;
  }
  function swatchEl(hex, sub) {
    var rgb = hexToRgb(hex), dark = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) < 110;
    var d = h('div', { 'class': 'gq-sw', style: 'background:' + hex + ';color:' + (dark ? '#fff' : '#141414') }, hex.toUpperCase());
    if (sub) d.appendChild(h('span', { style: 'display:block;font-weight:400;font-size:11px;opacity:.85' }, sub));
    d.title = 'Tap to copy';
    return d;
  }

  function tPhotoPalette(box) {
    var out = res(box);
    var file = h('input', { type: 'file', accept: 'image/*' });
    var count = h('select');
    [5, 6, 8, 10].forEach(function (n) { var o = h('option', { value: n }, n + ' colours'); if (n === 6) o.selected = true; count.appendChild(o); });
    var img = h('img', { style: 'max-width:100%;max-height:200px;border-radius:12px;display:none;margin-top:10px' });
    var grid = h('div', { 'class': 'gq-swatches' });
    var cur = [];
    function run() {
      if (!img.src) return;
      var scale = Math.min(1, 400 / Math.max(img.naturalWidth, img.naturalHeight));
      var cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(img.naturalWidth * scale)); cv.height = Math.max(1, Math.round(img.naturalHeight * scale));
      var cx = cv.getContext('2d'); cx.drawImage(img, 0, 0, cv.width, cv.height);
      var data;
      try { data = cx.getImageData(0, 0, cv.width, cv.height).data; } catch (e) { out.textContent = 'That image could not be read.'; return; }
      cur = TV.quantize(data, parseInt(count.value, 10) || 6);
      grid.innerHTML = '';
      cur.forEach(function (c) {
        var d = swatchEl(c.hex, 'RGB ' + c.r + ', ' + c.g + ', ' + c.b + ' · ' + c.share + '%');
        d.addEventListener('click', function () { copyText(c.hex.toUpperCase(), out); });
        grid.appendChild(d);
      });
      out.textContent = cur.length ? 'Tap any colour to copy its HEX code.' : 'No colours found in that image.';
    }
    file.addEventListener('change', function () {
      var f = file.files[0]; if (!f) return;
      if (img.src) URL.revokeObjectURL(img.src);
      img.onload = function () { img.style.display = 'block'; run(); };
      img.src = URL.createObjectURL(f);
    });
    count.addEventListener('change', run);
    var row = h('div', { 'class': 'row' }); row.appendChild(field('Choose a photo', file)); row.appendChild(field('How many colours', count));
    box.appendChild(row); box.appendChild(img); box.appendChild(grid);
    var brow = h('div');
    brow.appendChild(btn('Copy all HEX codes', function () {
      if (!cur.length) { out.textContent = 'Choose a photo first.'; return; }
      copyText(cur.map(function (c) { return c.hex.toUpperCase(); }).join(', '), out, 'All HEX codes copied.');
    }));
    brow.appendChild(btn('Copy as CSS variables', function () {
      if (!cur.length) { out.textContent = 'Choose a photo first.'; return; }
      var css = ':root {\n' + cur.map(function (c, i) { return '  --photo-colour-' + (i + 1) + ': ' + c.hex + ';'; }).join('\n') + '\n}';
      copyText(css, out, 'CSS variables copied.');
    }));
    box.appendChild(brow);
    out.textContent = 'Choose a photo — its main colours appear below. Your photo never leaves your device.';
  }

  function tSvgOptimizer(box) {
    var out = res(box);
    var ta = area(8); ta.placeholder = 'Paste your SVG code here…';
    var file = h('input', { type: 'file', accept: '.svg,image/svg+xml' });
    function chk(label, checked) {
      var c = h('input', { type: 'checkbox' }); c.checked = checked;
      var l = h('label', { style: 'display:flex;gap:8px;align-items:center;margin:6px 0' }); l.appendChild(c); l.appendChild(document.createTextNode(label));
      return { el: l, box: c };
    }
    var cComments = chk('Remove comments', true), cMeta = chk('Remove editor junk (metadata, prolog, Inkscape leftovers)', true),
        cWs = chk('Minify whitespace', true), cDims = chk('Remove width/height (keeps viewBox, makes it scale)', false);
    var res2 = area(8); res2.readOnly = true; res2.placeholder = 'Optimised SVG appears here…';
    var prev = h('img', { style: 'max-width:100%;max-height:220px;display:none;margin-top:10px;background:repeating-conic-gradient(#2a2f3a 0 25%, #20242e 0 50%) 0 0/24px 24px;border-radius:12px;padding:8px' });
    var lastOut = '';
    file.addEventListener('change', function () {
      var f = file.files[0]; if (!f) return;
      var rd = new FileReader();
      rd.onload = function () { ta.value = String(rd.result || ''); };
      rd.readAsText(f);
    });
    box.appendChild(field('Paste SVG code', ta));
    box.appendChild(field('…or open an SVG file', file));
    box.appendChild(cComments.el); box.appendChild(cMeta.el); box.appendChild(cWs.el); box.appendChild(cDims.el);
    box.appendChild(btn('Optimise SVG', function () {
      var r = TV.svgOptimize(ta.value, { comments: cComments.box.checked, metadata: cMeta.box.checked, whitespace: cWs.box.checked, dims: cDims.box.checked });
      if (!r.ok) { out.textContent = r.err; prev.style.display = 'none'; lastOut = ''; return; }
      lastOut = r.out; res2.value = r.out;
      var pct = r.before ? Math.round((1 - r.after / r.before) * 100) : 0;
      out.textContent = 'Done: ' + TV.fmtBytes(r.before) + ' → ' + TV.fmtBytes(r.after) + ' (' + (pct >= 0 ? '−' + pct + '%' : '+' + (-pct) + '%') + '). Preview below — check it looks right before using it.';
      var url = URL.createObjectURL(new Blob([r.out], { type: 'image/svg+xml' }));
      prev.onload = function () { URL.revokeObjectURL(url); };
      prev.src = url; prev.style.display = 'block';
    }));
    box.appendChild(field('Optimised SVG', res2));
    box.appendChild(prev);
    var brow = h('div');
    brow.appendChild(btn('Copy optimised SVG', function () { if (!lastOut) { out.textContent = 'Optimise first.'; return; } copyText(lastOut, out, 'Optimised SVG copied.'); }));
    brow.appendChild(btn('Download optimised SVG', function () {
      if (!lastOut) { out.textContent = 'Optimise first.'; return; }
      var url = URL.createObjectURL(new Blob([lastOut], { type: 'image/svg+xml' }));
      download(url, 'optimised.svg'); setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    }));
    box.appendChild(brow);
    out.textContent = 'Everything happens in your browser — your SVG is never uploaded.';
  }

  function tFavicon(box) {
    var out = res(box);
    var file = h('input', { type: 'file', accept: 'image/*' });
    var sizes = [16, 32, 48, 180, 192, 512];
    var previews = h('div', { style: 'display:flex;gap:14px;flex-wrap:wrap;align-items:flex-end;margin-top:10px' });
    var dlRow = h('div');
    var snip = area(5); snip.readOnly = true;
    var made = [];
    file.addEventListener('change', function () {
      var f = file.files[0]; if (!f) return;
      fileToImg(f, function (img) {
        made = []; previews.innerHTML = ''; dlRow.innerHTML = '';
        var side = Math.min(img.width, img.height), sx = (img.width - side) / 2, sy = (img.height - side) / 2;
        sizes.forEach(function (s) {
          var cv = document.createElement('canvas'); cv.width = s; cv.height = s;
          cv.getContext('2d').drawImage(img, sx, sy, side, side, 0, 0, s, s);
          var url = cv.toDataURL('image/png');
          made.push({ size: s, url: url });
          var wrap = h('div', { style: 'text-align:center' });
          var im = h('img', { src: url, style: 'width:' + Math.min(s, 64) + 'px;height:' + Math.min(s, 64) + 'px;image-rendering:auto;border-radius:8px;background:#20242e' });
          wrap.appendChild(im); wrap.appendChild(h('p', { style: 'margin:4px 0;font-size:12px' }, s + '×' + s));
          previews.appendChild(wrap);
          dlRow.appendChild(btn('Download ' + s + '×' + s, function () { download(url, 'favicon-' + s + 'x' + s + '.png'); }));
        });
        dlRow.appendChild(btn('Download favicon.ico (16+32+48)', function () {
          var pngs = made.filter(function (m) { return m.size <= 48; }).map(function (m) { return { size: m.size, data: dataUrlBytes(m.url) }; });
          var blob = new Blob([TV.ico(pngs)], { type: 'image/x-icon' });
          var url = URL.createObjectURL(blob); download(url, 'favicon.ico');
          setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        }));
        snip.value = '<link rel="icon" type="image/x-icon" href="/favicon.ico">\n' +
          '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">\n' +
          '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">\n' +
          '<link rel="apple-touch-icon" sizes="180x180" href="/favicon-180x180.png">';
        out.textContent = 'Your favicons are ready below. A square picture works best — yours was centre-cropped to a square.';
      });
    });
    box.appendChild(field('Choose a picture (a square logo works best)', file));
    box.appendChild(previews); box.appendChild(dlRow);
    box.appendChild(field('HTML code for your site', snip));
    box.appendChild(btn('Copy HTML code', function () { if (!snip.value) { out.textContent = 'Choose a picture first.'; return; } copyText(snip.value, out, 'HTML code copied.'); }));
    out.textContent = 'Your picture never leaves your device.';
  }

  function tPattern(box) {
    var out = res(box);
    var kind = h('select');
    [['dots', 'Dots'], ['grid', 'Grid lines'], ['diagonal', 'Diagonal lines'], ['waves', 'Waves'], ['checker', 'Checkerboard'], ['plus', 'Plus signs']].forEach(function (k) { kind.appendChild(h('option', { value: k[0] }, k[1])); });
    var fg = h('input', { type: 'color', value: '#ecc987' });
    var bg = h('input', { type: 'color', value: '#121b31' });
    var transp = h('input', { type: 'checkbox' });
    var tile = h('input', { type: 'range', min: '12', max: '96', value: '36' });
    var weight = h('input', { type: 'range', min: '1', max: '12', value: '3' });
    var prev = h('div', { style: 'height:230px;border-radius:14px;border:1px solid rgba(255,255,255,.2);margin-top:10px' });
    var code = h('p', { style: 'word-break:break-all' });
    function cur() {
      return TV.pattern(kind.value, { tile: parseInt(tile.value, 10), fg: fg.value, bg: transp.checked ? 'none' : bg.value, sw: parseInt(weight.value, 10), dot: Math.max(2, parseInt(weight.value, 10) * 1.6) });
    }
    function upd() {
      var svg = cur(), uri = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
      prev.style.backgroundImage = 'url("' + uri + '")'; prev.style.backgroundRepeat = 'repeat';
      prev.style.backgroundColor = transp.checked ? 'transparent' : bg.value;
      code.textContent = 'background-color: ' + (transp.checked ? 'transparent' : bg.value) + '; background-image: url("' + uri + '");';
    }
    [kind, fg, bg, transp, tile, weight].forEach(function (el) { el.addEventListener('input', upd); el.addEventListener('change', upd); });
    box.appendChild(field('Pattern style', kind));
    var r1 = h('div', { 'class': 'row' }); r1.appendChild(field('Pattern colour', fg)); r1.appendChild(field('Background colour', bg)); box.appendChild(r1);
    var tl = h('label', { style: 'display:flex;gap:8px;align-items:center;margin:6px 0' }); tl.appendChild(transp); tl.appendChild(document.createTextNode('Transparent background')); box.appendChild(tl);
    box.appendChild(field('Tile size', tile)); box.appendChild(field('Line / dot thickness', weight));
    box.appendChild(prev); box.appendChild(code);
    var brow = h('div');
    brow.appendChild(btn('Copy CSS', function () { copyText(code.textContent, out); }));
    brow.appendChild(btn('Download SVG tile', function () {
      var url = URL.createObjectURL(new Blob([cur()], { type: 'image/svg+xml' }));
      download(url, 'pattern-tile.svg'); setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    }));
    brow.appendChild(btn('Download PNG tile (480px)', function () {
      var svg = cur(), img = new Image();
      img.onload = function () {
        var cv = document.createElement('canvas'); cv.width = 480; cv.height = 480;
        cv.getContext('2d').drawImage(img, 0, 0, 480, 480);
        download(cv.toDataURL('image/png'), 'pattern-tile.png'); URL.revokeObjectURL(img.src);
      };
      img.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    }));
    box.appendChild(brow);
    upd();
    out.textContent = 'The tile repeats seamlessly — use it as a website or design background.';
  }

  function tTypeScale(box) {
    var out = res(box);
    var base = num({ step: 'any', value: '16', min: '8', max: '32' });
    var ratio = h('select');
    [[1.125, '1.125 — Major second (subtle)'], [1.2, '1.2 — Minor third'], [1.25, '1.25 — Major third'], [1.333, '1.333 — Perfect fourth'], [1.5, '1.5 — Perfect fifth'], [1.618, '1.618 — Golden ratio']].forEach(function (r) {
      var o = h('option', { value: r[0] }, r[1]); if (r[0] === 1.25) o.selected = true; ratio.appendChild(o);
    });
    var table = h('div');
    function upd() {
      var b = parseFloat(base.value) || 16, r = parseFloat(ratio.value) || 1.25;
      var steps = TV.typeScale(b, r);
      table.innerHTML = '';
      steps.slice().reverse().forEach(function (s) {
        var row = h('div', { style: 'display:flex;gap:12px;align-items:baseline;padding:8px 0;border-bottom:1px solid rgba(255,255,255,.08);flex-wrap:wrap' });
        row.appendChild(h('span', { style: 'min-width:86px;font-weight:700' }, s.name));
        row.appendChild(h('span', { style: 'min-width:130px;color:#9aa7ba;font-size:13px' }, s.px + ' px · ' + s.rem + ' rem'));
        var sample = h('span', { style: 'font-size:' + Math.min(s.px, 52) + 'px;line-height:1.1' }, 'Design');
        row.appendChild(sample);
        table.appendChild(row);
      });
    }
    [base, ratio].forEach(function (el) { el.addEventListener('input', upd); el.addEventListener('change', upd); });
    var r1 = h('div', { 'class': 'row' }); r1.appendChild(field('Base size (px)', base)); r1.appendChild(field('Scale ratio', ratio)); box.appendChild(r1);
    box.appendChild(table);
    box.appendChild(btn('Copy as CSS variables', function () {
      var b = parseFloat(base.value) || 16, r = parseFloat(ratio.value) || 1.25;
      var names = { '-2': 'tiny', '-1': 'small', '0': 'body', '1': 'h6', '2': 'h5', '3': 'h4', '4': 'h3', '5': 'h2', '6': 'h1' };
      var css = ':root {\n' + TV.typeScale(b, r).map(function (s) { return '  --font-' + names[String(s.step)] + ': ' + s.rem + 'rem;'; }).join('\n') + '\n}';
      copyText(css, out, 'CSS variables copied.');
    }));
    upd();
    out.textContent = 'A type scale keeps every heading size in proportion — pick a base and a ratio.';
  }

  function tTintsShades(box) {
    var out = res(box);
    var col = h('input', { type: 'color', value: '#cfa14f' });
    var hexIn = txt({ value: '#cfa14f', maxlength: '7' });
    var steps = h('select');
    [5, 10].forEach(function (n) { var o = h('option', { value: n }, n + ' steps each way'); if (n === 10) o.selected = true; steps.appendChild(o); });
    var strip = h('div', { 'class': 'gq-swatches' });
    var cur = null;
    function upd() {
      var hex = col.value, n = parseInt(steps.value, 10) || 10;
      cur = TV.tintsShades(hex, n);
      strip.innerHTML = '';
      var all = cur.shades.slice().reverse().concat([hex]).concat(cur.tints);
      all.forEach(function (hx, i) {
        var isBase = hx === hex && i === cur.shades.length;
        var d = swatchEl(hx, isBase ? 'BASE' : '');
        if (isBase) d.style.outline = '3px solid #fff';
        d.addEventListener('click', function () { copyText(hx.toUpperCase(), out); });
        strip.appendChild(d);
      });
      out.textContent = 'Tap any colour to copy its HEX code.';
    }
    col.addEventListener('input', function () { hexIn.value = col.value; upd(); });
    hexIn.addEventListener('input', function () {
      var v = hexIn.value.trim(); if (/^#[0-9a-fA-F]{6}$/.test(v)) { col.value = v; upd(); }
    });
    steps.addEventListener('change', upd);
    var r1 = h('div', { 'class': 'row' }); r1.appendChild(field('Base colour', col)); r1.appendChild(field('HEX code', hexIn)); r1.appendChild(field('Steps', steps)); box.appendChild(r1);
    box.appendChild(strip);
    box.appendChild(btn('Copy as CSS variables', function () {
      if (!cur) return;
      var css = ':root {\n  --base: ' + cur.base + ';\n' +
        cur.shades.map(function (s, i) { return '  --shade-' + (i + 1) + ': ' + s + ';'; }).join('\n') + '\n' +
        cur.tints.map(function (t, i) { return '  --tint-' + (i + 1) + ': ' + t + ';'; }).join('\n') + '\n}';
      copyText(css, out, 'CSS variables copied.');
    }));
    upd();
  }

  function tRadius(box) {
    var out = res(box);
    var defs = [30, 70, 70, 30, 30, 30, 70, 70];
    var names = ['Top-left (across)', 'Top-right (across)', 'Bottom-right (across)', 'Bottom-left (across)', 'Top-left (down)', 'Top-right (down)', 'Bottom-right (down)', 'Bottom-left (down)'];
    var sliders = defs.map(function (v) { var s = h('input', { type: 'range', min: '0', max: '100', value: v }); return s; });
    var stage = h('div', { style: 'display:flex;justify-content:center;padding:18px;background:repeating-conic-gradient(#2a2f3a 0 25%, #20242e 0 50%) 0 0/24px 24px;border-radius:14px;margin-top:10px' });
    var blob = h('div', { style: 'width:210px;height:210px;background:linear-gradient(135deg,#f0d79a,#cfa14f 55%,#7c5a1e)' });
    stage.appendChild(blob);
    var code = h('p');
    function vals() { return sliders.map(function (s) { return parseInt(s.value, 10); }); }
    function upd() { var css = TV.blobRadius(vals()); blob.style.borderRadius = css; code.textContent = 'border-radius: ' + css + ';'; }
    sliders.forEach(function (s, i) { s.addEventListener('input', upd); box.appendChild(field(names[i], s)); });
    box.appendChild(stage); box.appendChild(code);
    var brow = h('div');
    brow.appendChild(btn('Copy CSS', function () { copyText(code.textContent, out); }));
    brow.appendChild(btn('Random blob', function () {
      sliders.forEach(function (s) { s.value = 15 + Math.floor(Math.random() * 75); }); upd();
    }));
    box.appendChild(brow);
    upd();
    out.textContent = 'Move the eight sliders to shape the blob — the CSS updates live.';
  }

  function tSvgToPng(box) {
    var out = res(box);
    var ta = area(6); ta.placeholder = 'Paste SVG code here (or open a file below)…';
    var file = h('input', { type: 'file', accept: '.svg,image/svg+xml' });
    var width = num({ value: '1024', min: '16', max: '8192', step: '1' });
    var bgSel = h('select');
    ['Transparent', 'White', 'Black', 'Custom colour'].forEach(function (s) { bgSel.appendChild(h('option', null, s)); });
    var bgCol = h('input', { type: 'color', value: '#121b31' });
    var prev = h('img', { style: 'max-width:100%;display:none;margin-top:10px;background:repeating-conic-gradient(#2a2f3a 0 25%, #20242e 0 50%) 0 0/24px 24px;border-radius:12px' });
    var lastUrl = '';
    file.addEventListener('change', function () {
      var f = file.files[0]; if (!f) return;
      var rd = new FileReader(); rd.onload = function () { ta.value = String(rd.result || ''); }; rd.readAsText(f);
    });
    var r1 = h('div', { 'class': 'row' }); r1.appendChild(field('Output width (px)', width)); r1.appendChild(field('Background', bgSel)); r1.appendChild(field('Custom background', bgCol)); box.appendChild(r1);
    box.appendChild(field('SVG code', ta)); box.appendChild(field('…or open an SVG file', file));
    box.appendChild(btn('Convert to PNG', function () {
      var src = ta.value.trim();
      if (!/<svg[\s>]/i.test(src)) { out.textContent = 'Paste a complete SVG first.'; return; }
      var w = Math.max(16, Math.min(8192, parseInt(width.value, 10) || 1024));
      var img = new Image();
      img.onload = function () {
        var nw = img.naturalWidth || img.width, nh = img.naturalHeight || img.height;
        if (!nw || !nh) { out.textContent = 'That SVG has no size or viewBox, so it cannot be sized. Add a viewBox in an editor and try again.'; return; }
        var cv = document.createElement('canvas'); cv.width = w; cv.height = Math.max(1, Math.round(w * nh / nw));
        var cx = cv.getContext('2d');
        if (bgSel.value !== 'Transparent') { cx.fillStyle = bgSel.value === 'White' ? '#ffffff' : bgSel.value === 'Black' ? '#000000' : bgCol.value; cx.fillRect(0, 0, cv.width, cv.height); }
        cx.drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(img.src);
        if (lastUrl) URL.revokeObjectURL(lastUrl);
        cv.toBlob(function (b) {
          if (!b) { out.textContent = 'Conversion failed in this browser.'; return; }
          lastUrl = URL.createObjectURL(b);
          prev.src = lastUrl; prev.style.display = 'block';
          out.textContent = 'Done: ' + cv.width + '×' + cv.height + ' PNG, ' + TV.fmtBytes(b.size) + '. Use the Download button below.';
        }, 'image/png');
      };
      img.onerror = function () { out.textContent = 'That SVG could not be drawn — check the code is complete and valid.'; };
      img.src = URL.createObjectURL(new Blob([src], { type: 'image/svg+xml' }));
    }));
    box.appendChild(prev);
    box.appendChild(btn('Download PNG', function () {
      if (!lastUrl) { out.textContent = 'Convert first, then download.'; return; }
      download(lastUrl, 'converted.png');
    }));
    out.textContent = 'Your SVG never leaves your device.';
  }

  /* ---------- file transfer (peer-to-peer, 2026-12-24) ---------- */
  var FT_CHUNK = 65536, FT_CHUNK_BIG = 262144, FT_WINDOW = 1048576, FT_ACK_EVERY = 8;
  var FT_BUF_HIGH = 8388608, FT_AHEAD = 67108864;
  var FT_ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] };
  function ftCode() {
    var a = 'abcdefghjkmnpqrstuvwxyz23456789', s = '', r = new Uint32Array(6), i;
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(r); else for (i = 0; i < 6; i++) r[i] = Math.floor(Math.random() * 4294967296);
    for (i = 0; i < 6; i++) s += a[r[i] % a.length];
    return s;
  }
  function ftEncode(obj) {
    return btoa(unescape(encodeURIComponent(JSON.stringify(obj)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function ftDecode(str) {
    var b = String(str).trim().replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    while (b.length % 4) b += '=';
    return JSON.parse(decodeURIComponent(escape(atob(b))));
  }
  function ftIceDone(pc) {
    return new Promise(function (res) {
      if (pc.iceGatheringState === 'complete') return res();
      var to = setTimeout(res, 5000);
      pc.addEventListener('icegatheringstatechange', function () {
        if (pc.iceGatheringState === 'complete') { clearTimeout(to); res(); }
      });
    });
  }
  function ftNormalise(d, t) {
    if (typeof d === 'string') { try { var o = JSON.parse(d); if (o && o.t && t.onCtl) t.onCtl(o); } catch (e) {} }
    else if (d instanceof ArrayBuffer) { if (t.onBin) t.onBin(d); }
    else if (typeof Blob !== 'undefined' && d instanceof Blob) { d.arrayBuffer().then(function (b) { if (t.onBin) t.onBin(b); }); }
    else if (d && typeof d === 'object' && d.t) { if (t.onCtl) t.onCtl(d); }
    else if (d && d.buffer instanceof ArrayBuffer) { if (t.onBin) t.onBin(d.buffer.slice(d.byteOffset || 0, (d.byteOffset || 0) + d.byteLength)); }
  }
  function ftPeerTransport(conn) {
    var t = {
      onCtl: null, onBin: null, onClose: null,
      sendCtl: function (o) { try { conn.send(o); } catch (e) {} },
      sendBin: function (b) { try { conn.send(b); } catch (e) {} },
      close: function () { try { conn.close(); } catch (e) {} },
      /* PeerJS splits/reassembles big payloads itself, so large chunks are safe here.
         buffered() reads the real RTCDataChannel send queue (PeerJS exposes it as
         conn.dataChannel) so the pump can pace on bufferedAmount. */
      chunkSize: FT_CHUNK_BIG,
      buffered: function () { var dc = conn.dataChannel; return (dc && typeof dc.bufferedAmount === 'number') ? dc.bufferedAmount : null; }
    };
    conn.on('data', function (d) { ftNormalise(d, t); });
    conn.on('close', function () { if (t.onClose) t.onClose(); });
    return t;
  }
  function ftDcTransport(dc, maxMsg) {
    var cs = FT_CHUNK;
    if (maxMsg && maxMsg > 0) cs = Math.max(16384, Math.min(FT_CHUNK_BIG, maxMsg));
    var t = {
      onCtl: null, onBin: null, onClose: null,
      sendCtl: function (o) { try { dc.send(JSON.stringify(o)); } catch (e) {} },
      sendBin: function (b) { try { dc.send(b); } catch (e) {} },
      close: function () { try { dc.close(); } catch (e) {} },
      chunkSize: cs,
      buffered: function () { return (typeof dc.bufferedAmount === 'number') ? dc.bufferedAmount : null; }
    };
    dc.onmessage = function (e) { ftNormalise(e.data, t); };
    dc.onclose = function () { if (t.onClose) t.onClose(); };
    return t;
  }
  function ftPump(sendBin, file, getAcked, getBuffered, chunkSize, onProgress, isDead) {
    var offset = 0, cs = chunkSize || FT_CHUNK;
    function step() {
      if (isDead() || offset >= file.size) return;
      if (getBuffered) {
        /* bufferedAmount pacing: keep the channel's send queue usefully full so the
           connection runs at full speed, pause when it backs up past FT_BUF_HIGH,
           and never run more than FT_AHEAD bytes ahead of the receiver's acks. */
        var b = getBuffered();
        if ((b !== null && b > FT_BUF_HIGH) || offset - getAcked() >= FT_AHEAD) { setTimeout(step, 20); return; }
      } else if (offset - getAcked() >= FT_WINDOW) { setTimeout(step, 30); return; }
      var slice = file.slice(offset, offset + cs);
      slice.arrayBuffer().then(function (buf) {
        if (isDead()) return;
        sendBin(buf);
        offset += buf.byteLength;
        onProgress(offset);
        step();
      }, function () { if (!isDead()) setTimeout(step, 60); });
    }
    step();
    return { done: function () { return offset >= file.size; }, sent: function () { return offset; } };
  }
  function ftAttachSender(t, file, ui) {
    var acked = 0, metaSent = false, dead = false, t0 = 0, pump = null, iv = null;
    var handle = { cancel: function () { dead = true; if (iv) clearInterval(iv); t.close(); } };
    ui.status('Connected! Waiting for the receiving side to be ready…');
    t.onBin = function () {};
    t.onCtl = function (m) {
      if (!m || dead) return;
      if (m.t === 'hello' && !metaSent) {
        metaSent = true;
        t.sendCtl({ t: 'meta', name: file.name, size: file.size, type: file.type || 'application/octet-stream' });
        ui.status('The other side can see the file. Starting…');
      } else if (m.t === 'ready') {
        if (pump) return;
        t0 = Date.now();
        ui.status('Sending… keep this page open until it finishes.');
        pump = ftPump(function (b) { t.sendBin(b); }, file, function () { return acked; },
          t.buffered ? function () { return t.buffered(); } : null, t.chunkSize || FT_CHUNK,
          function (sent) { ui.progress(sent, acked, file.size, t0); }, function () { return dead; });
        iv = setInterval(function () {
          if (dead) { clearInterval(iv); return; }
          if (pump.done()) { clearInterval(iv); t.sendCtl({ t: 'fin' }); ui.progress(file.size, acked, file.size, t0); }
        }, 120);
      } else if (m.t === 'ack') {
        acked = Math.max(acked, m.bytes || 0);
        ui.progress(pump ? pump.sent() : 0, acked, file.size, t0);
      } else if (m.t === 'got') {
        dead = true; if (iv) clearInterval(iv);
        ui.success();
      }
    };
    t.onClose = function () {
      if (!dead) { dead = true; if (iv) clearInterval(iv); ui.error('The connection closed before the file finished. Keep both pages open and try again.'); }
    };
    return handle;
  }
  function ftDiskSupported() { return typeof window.showSaveFilePicker === 'function'; }
  /* Asks the receiver where the file should go BEFORE any bytes move. On Chromium
     (showSaveFilePicker) they can pick a save location and the file is then streamed
     straight to disk; everywhere else done(null) selects the in-memory flow.
     done(writable) is called exactly once per user choice. */
  function ftPrepareSaveUI(wrap, say, meta, done) {
    if (!ftDiskSupported()) { done(null); return; }
    wrap.innerHTML = '';
    wrap.style.display = 'block';
    wrap.appendChild(h('p', { style: 'margin:0 0 8px' }, '💾 This browser can save the file straight to disk as it arrives — best for big files, because nothing is held in memory. Pick where to save it and the transfer starts.'));
    var bDisk = btn('Choose where to save', function () {
      bDisk.disabled = true; bMem.disabled = true;
      var opts = { suggestedName: String(meta.name || 'download').replace(/[\\/:*?"<>|]/g, '_') };
      window.showSaveFilePicker(opts).then(function (handle) { return handle.createWritable(); }).then(function (w) {
        wrap.innerHTML = ''; wrap.style.display = 'none';
        done(w);
      }).catch(function (err) {
        bDisk.disabled = false; bMem.disabled = false;
        if (err && err.name === 'AbortError') say('Save cancelled — choose where to save, or receive in memory instead.');
        else say('That save place could not be used — try again, or receive in memory instead.');
      });
    });
    var bMem = btn('Receive in memory instead', function () {
      wrap.innerHTML = ''; wrap.style.display = 'none';
      done(null);
    });
    wrap.appendChild(bDisk);
    wrap.appendChild(h('span', { style: 'display:inline-block;width:8px' }));
    wrap.appendChild(bMem);
  }
  function ftAttachReceiver(t, ui) {
    var meta = null, received = 0, sinceAck = 0, finished = false;
    var sink = null, sinkIsDisk = false, sinkReady = false;
    var writeChain = Promise.resolve(), writeErr = null;
    function memSink() {
      var parts = [];
      return {
        write: function (buf) { parts.push(buf); },
        settle: function () { var b = new Blob(parts, { type: (meta && meta.type) || 'application/octet-stream' }); parts = []; return Promise.resolve(b); },
        abort: function () { parts = []; }
      };
    }
    function diskSink(w) {
      return {
        write: function (buf) { return w.write(buf); },
        settle: function () { return w.close().then(function () { return null; }); },
        abort: function () { try { var p = w.abort(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
      };
    }
    function finish() {
      if (finished || !meta) return;
      finished = true;
      writeChain.then(function () {
        if (writeErr) {
          if (sink && sink.abort) sink.abort();
          ui.error('Saving the file failed part-way (' + (writeErr.name || 'error') + '). Any partial copy is incomplete — delete it and try again, or receive in memory instead.');
          return;
        }
        sink.settle().then(function (blob) {
          t.sendCtl({ t: 'got' });
          if (blob) ui.download(blob, meta);
          else if (ui.savedDisk) ui.savedDisk(meta);
          else ui.status('✅ The whole file has arrived and was saved to disk.');
        }, function () { ui.error('The file arrived but could not be finished on disk. Try again, or receive in memory instead.'); });
      });
    }
    t.onCtl = function (m) {
      if (!m) return;
      if (m.t === 'meta') {
        meta = m; received = 0; sinceAck = 0; finished = false;
        if (helloIv) { clearInterval(helloIv); helloIv = null; }
        sink = null; sinkIsDisk = false; sinkReady = false; writeErr = null; writeChain = Promise.resolve();
        ui.fileInfo(m);
        var begin = function (w) {
          sinkIsDisk = !!w;
          sink = w ? diskSink(w) : memSink();
          sinkReady = true;
          ui.status('Receiving… keep this page open.');
          t.sendCtl({ t: 'ready' });
        };
        if (ui.prepareSave) { ui.status('Your file is ready to receive — choose how to save it first.'); ui.prepareSave(m, begin); }
        else begin(null);
      } else if (m.t === 'fin') {
        if (meta && received >= meta.size) finish();
      }
    };
    t.onBin = function (buf) {
      if (!meta || finished || !sinkReady) return;
      received += buf.byteLength; sinceAck++;
      /* writes are chained so disk writes stay in order and acks only count bytes
         that are actually stored, not just arrived */
      writeChain = writeChain.then(function () { return sink.write(buf); }).catch(function (e) { if (!writeErr) writeErr = e; });
      ui.progress(received, meta.size);
      if (sinceAck >= FT_ACK_EVERY || received >= meta.size) {
        sinceAck = 0;
        var upto = received;
        writeChain.then(function () { if (!writeErr) t.sendCtl({ t: 'ack', bytes: upto }); });
      }
      if (received >= meta.size) finish();
    };
    t.onClose = function () {
      if (helloIv) { clearInterval(helloIv); helloIv = null; }
      if (!finished) {
        if (sink && sinkIsDisk) sink.abort();
        ui.error('The connection closed before the file arrived completely. Ask the sender to make a fresh link and try again.');
      }
    };
    /* Say hello, and repeat until the sender answers with the file details:
       in the backup code flow the sender only starts listening when they tap
       "Send the file", which can be after this side first says hello. */
    var helloIv = setInterval(function () {
      if (meta || finished) { clearInterval(helloIv); helloIv = null; return; }
      t.sendCtl({ t: 'hello' });
    }, 3000);
    t.sendCtl({ t: 'hello' });
  }
  function ftProgressEls() {
    var wrap = h('div', { style: 'display:none;margin-top:10px' });
    var barWrap = h('div', { 'class': 'ft-bar' }), bar = h('i');
    barWrap.appendChild(bar);
    var text = h('p', { style: 'margin:6px 0;font-size:14px' });
    wrap.appendChild(barWrap); wrap.appendChild(text);
    return {
      el: wrap,
      show: function () { wrap.style.display = 'block'; },
      hide: function () { wrap.style.display = 'none'; },
      set: function (frac, msg) { bar.style.width = Math.max(0, Math.min(100, Math.round(frac * 100))) + '%'; text.textContent = msg; }
    };
  }
  function ftSenderUI(st, er, prog) {
    var t0 = 0;
    return {
      status: function (m) { st.textContent = m; er.textContent = ''; },
      error: function (m) { er.textContent = m; },
      progress: function (sent, acked, size, start) {
        prog.show();
        if (start) t0 = start;
        var el = t0 ? (Date.now() - t0) / 1000 : 0;
        var speed = el > 1 && sent > 0 ? ' · ' + TV.fmtBytes(sent / el) + '/s' : '';
        prog.set(size ? sent / size : 0, 'Sent ' + Math.round((size ? sent / size : 0) * 100) + '% (' + TV.fmtBytes(sent) + ' of ' + TV.fmtBytes(size) + ') · Confirmed by the other side: ' + Math.round((size ? acked / size : 0) * 100) + '%' + speed);
      },
      success: function () { st.textContent = '✅ Sent! The other person has the whole file. You can close this page now.'; }
    };
  }
  function ftReceiverUI(st, er, prog, info, dlWrap) {
    return {
      status: function (m) { st.textContent = m; er.textContent = ''; },
      error: function (m) { er.textContent = m; },
      fileInfo: function (m) {
        info.style.display = 'block';
        info.innerHTML = '';
        info.appendChild(h('p', { style: 'margin:0;font-weight:700' }, '📄 ' + m.name));
        info.appendChild(h('p', { style: 'margin:4px 0' }, 'Size: ' + TV.fmtBytes(m.size) + (m.type ? ' · Type: ' + m.type : '')));
        prog.show(); prog.set(0, 'Starting…');
      },
      progress: function (got, size) {
        prog.show();
        prog.set(size ? got / size : 0, 'Received ' + Math.round((size ? got / size : 0) * 100) + '% (' + TV.fmtBytes(got) + ' of ' + TV.fmtBytes(size) + ')');
      },
      download: function (blob, m) {
        st.textContent = '✅ The whole file has arrived. Save it now — nothing is kept after you close this page.';
        prog.set(1, 'Complete: ' + TV.fmtBytes(blob.size));
        dlWrap.innerHTML = '';
        var url = URL.createObjectURL(blob);
        var a = h('a', { href: url, download: m.name, 'class': 'btn', style: 'display:inline-block;text-decoration:none' }, '⬇ Download ' + m.name + ' (' + TV.fmtBytes(blob.size) + ')');
        dlWrap.appendChild(a);
        dlWrap.style.display = 'block';
      },
      prepareSave: function (m, done) {
        ftPrepareSaveUI(dlWrap, function (msg) { st.textContent = msg; }, m, done);
      },
      savedDisk: function (m) {
        st.textContent = '✅ The whole file has arrived and was saved straight to disk as “' + m.name + '”. You can close this page now.';
        prog.set(1, 'Complete: ' + TV.fmtBytes(m.size) + ' — saved to disk');
        dlWrap.innerHTML = '';
        dlWrap.style.display = 'none';
      }
    };
  }
  /* ---------- dedicated receive screen (share-link arrivals, 2026-12-25) ----------
     Opening a share link (#c=CODE, inside the Gearqo PWA scope, so on Android it
     opens inside the installed Gearqo app) lands on this clean receive-only view:
     file name + size, progress, save choice — no tool chrome. The code flow below
     it on the page keeps working exactly as before. */
  function ftReceiveScreen(code, hasPeer) {
    var scr = h('div', { 'class': 'rs-overlay', id: 'ftRecvScreen' });
    var card = h('div', { 'class': 'rs-card' });
    card.appendChild(h('div', { 'class': 'rs-ic' }, '📥'));
    card.appendChild(h('h2', { 'class': 'rs-h' }, 'You\u2019re receiving a file'));
    card.appendChild(h('p', { 'class': 'rs-sub' }, 'It travels directly from the sender\u2019s device to yours — never uploaded or stored anywhere.'));
    var info = h('div', { 'class': 'rs-info' });
    var prog = ftProgressEls();
    var actions = h('div', { 'class': 'rs-actions' });
    var dl = h('div', { 'class': 'rs-dl' });
    var status = h('p', { 'class': 'ft-status rs-status' }, 'Connecting…');
    var err = h('p', { 'class': 'ft-err rs-err' });
    var retry = btn('Connect again', function () { rsConnect(); });
    retry.style.display = 'none';
    card.appendChild(info);
    card.appendChild(prog.el);
    card.appendChild(actions);
    card.appendChild(dl);
    card.appendChild(status);
    card.appendChild(err);
    card.appendChild(retry);
    card.appendChild(h('p', { 'class': 'rs-keep' }, '🔒 Keep this page open until the transfer finishes — if it closes, the transfer stops and nothing is kept.'));
    var full = h('button', { type: 'button', 'class': 'rs-full' }, 'Use the full File Transfer tool instead');
    full.addEventListener('click', function () {
      if (rsPeer) { try { rsPeer.destroy(); } catch (e) {} }
      if (scr.parentNode) scr.parentNode.removeChild(scr);
    });
    card.appendChild(full);
    scr.appendChild(card);
    document.body.appendChild(scr);

    var ui = {
      status: function (m) { status.textContent = m; err.textContent = ''; },
      error: function (m) { err.textContent = m; retry.style.display = 'inline-block'; },
      fileInfo: function (m) {
        info.innerHTML = '';
        info.appendChild(h('p', { style: 'margin:0;font-weight:700;font-size:17px' }, '📄 ' + m.name));
        info.appendChild(h('p', { style: 'margin:4px 0 0' }, 'Size: ' + TV.fmtBytes(m.size) + (m.type ? ' · Type: ' + m.type : '')));
        info.style.display = 'block';
        prog.show(); prog.set(0, 'Starting…');
      },
      progress: function (got, size) {
        prog.show();
        prog.set(size ? got / size : 0, 'Received ' + Math.round((size ? got / size : 0) * 100) + '% (' + TV.fmtBytes(got) + ' of ' + TV.fmtBytes(size) + ')');
      },
      prepareSave: function (m, done) { ftPrepareSaveUI(actions, function (msg) { status.textContent = msg; }, m, done); },
      download: function (blob, m) {
        status.textContent = '✅ The whole file has arrived. Save it now — nothing is kept after you close this page.';
        prog.set(1, 'Complete: ' + TV.fmtBytes(blob.size));
        dl.innerHTML = '';
        var url = URL.createObjectURL(blob);
        dl.appendChild(h('a', { href: url, download: m.name, 'class': 'btn', style: 'display:inline-block;text-decoration:none' }, '⬇ Download ' + m.name + ' (' + TV.fmtBytes(blob.size) + ')'));
        dl.style.display = 'block';
      },
      savedDisk: function (m) {
        status.textContent = '✅ Saved straight to your device as “' + m.name + '”. You can close this page now.';
        prog.set(1, 'Complete: ' + TV.fmtBytes(m.size) + ' — saved to disk');
        actions.innerHTML = '';
      }
    };

    var rsPeer = null, rsTimer = null;
    function rsConnect() {
      err.textContent = ''; retry.style.display = 'none';
      if (!hasPeer) { err.textContent = 'The automatic link service could not be loaded on this device. Use the full tool (link below) — its backup code way needs no service at all.'; return; }
      if (rsPeer) { try { rsPeer.destroy(); } catch (e) {} }
      status.textContent = 'Connecting…';
      var gotMeta = false;
      rsPeer = new Peer();
      rsPeer.on('open', function () {
        var conn = rsPeer.connect('gearqo-ft-' + code, { reliable: true });
        conn.on('open', function () {
          status.textContent = 'Connected — waiting for the file…';
          var ui2 = Object.create(ui);
          ui2.fileInfo = function (mm) { gotMeta = true; ui.fileInfo(mm); };
          ftAttachReceiver(ftPeerTransport(conn), ui2);
          clearTimeout(rsTimer);
          rsTimer = setTimeout(function () {
            if (!gotMeta) { err.textContent = 'Connected, but no file arrived. Ask the sender to check their page is still open with the file chosen.'; retry.style.display = 'inline-block'; }
          }, 25000);
        });
        conn.on('error', function () { err.textContent = 'The connection failed. Check your internet and try again.'; retry.style.display = 'inline-block'; });
      });
      rsPeer.on('error', function (e) {
        if (e.type === 'peer-unavailable') err.textContent = 'That link is not live. Make sure the sender still has their page open, then connect again.';
        else err.textContent = 'Could not connect (' + e.type + '). Check your internet, or use the full tool\u2019s backup code way.';
        retry.style.display = 'inline-block';
      });
    }
    rsConnect();
  }

  function tFileTransfer(box) {
    var hasPeer = typeof window.Peer === 'function';
    var note = h('div', { 'class': 'ft-note' });
    note.appendChild(h('p', null, '📡 Your file travels directly from this device to the other person\u2019s device — it is never uploaded to, or stored on, any server. Gearqo only helps the two browsers find each other.'));
    note.appendChild(h('p', null, '⏰ Both people must keep this page open at the same time. If either page closes, the transfer stops.'));
    note.appendChild(h('p', null, '🔑 Share the link or code only with the person you mean to send to — anyone who has it can receive the file while your page is open.'));
    note.appendChild(h('p', null, 'Honest limits: in Chrome or Edge the receiver can save the file straight to disk as it arrives, so even very large files move safely. In other browsers the whole file is held in memory on the receiving device while it moves — files up to a few hundred MB are usually fine there, but a file over about 1–2 GB can fail on a phone or a low-memory computer. Speed depends on both connections.'));
    box.appendChild(note);

    var tabs = h('div', { 'class': 'ft-tabs' });
    var tabSend = h('button', { type: 'button', 'class': 'ft-tab on' }, '📤 Send a file');
    var tabRecv = h('button', { type: 'button', 'class': 'ft-tab' }, '📥 Receive a file');
    tabs.appendChild(tabSend); tabs.appendChild(tabRecv);
    box.appendChild(tabs);
    var sendPanel = h('div'), recvPanel = h('div'); recvPanel.hidden = true;
    box.appendChild(sendPanel); box.appendChild(recvPanel);
    function showTab(send) {
      tabSend.classList.toggle('on', send); tabRecv.classList.toggle('on', !send);
      sendPanel.hidden = !send; recvPanel.hidden = send;
    }
    tabSend.addEventListener('click', function () { showTab(true); });
    tabRecv.addEventListener('click', function () { showTab(false); });

    /* ---------- SEND ---------- */
    var curFile = null;
    var drop = h('div', { 'class': 'ft-drop' }, 'Tap here to choose a file, or drop a file onto this box');
    var fileIn = h('input', { type: 'file', style: 'display:none' });
    var fileInfo = h('p', { style: 'font-weight:700' });
    drop.addEventListener('click', function () { fileIn.click(); });
    drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', function () { drop.classList.remove('over'); });
    drop.addEventListener('drop', function (e) {
      e.preventDefault(); drop.classList.remove('over');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]);
    });
    fileIn.addEventListener('change', function () { if (fileIn.files[0]) setFile(fileIn.files[0]); });
    function setFile(f) {
      curFile = f;
      fileInfo.textContent = '📄 ' + f.name + ' — ' + TV.fmtBytes(f.size);
      sErr.textContent = ''; mErr.textContent = '';
    }
    sendPanel.appendChild(drop); sendPanel.appendChild(fileIn); sendPanel.appendChild(fileInfo);

    var sStatus = h('p', { 'class': 'ft-status' }), sErr = h('p', { 'class': 'ft-err' });
    var sProg = ftProgressEls();
    var createBtn = btn('Create my share link', startPeerSend);
    var linkWrap = h('div', { style: 'display:none;margin-top:8px' });
    var bigCode = h('div', { 'class': 'ft-code' });
    var linkIn = h('input', { type: 'text', readonly: 'readonly' });
    var copyRow = h('div'); copyRow.appendChild(btn('Copy link', function () { copyText(linkIn.value, sStatus, 'Link copied — send it to the other person.'); }));
    linkWrap.appendChild(h('p', { style: 'margin:6px 0' }, 'Send this link to the other person (WhatsApp, email, anything):'));
    linkWrap.appendChild(field('Share link', linkIn)); linkWrap.appendChild(copyRow);
    linkWrap.appendChild(h('p', { style: 'margin:10px 0 2px' }, '…or tell them this code to type on this page:'));
    linkWrap.appendChild(bigCode);
    var cancelBtn = btn('Cancel transfer', function () { if (sendHandle) sendHandle.cancel(); if (peer) { try { peer.destroy(); } catch (e) {} } sStatus.textContent = 'Cancelled. Create a new link to try again.'; sProg.hide(); });
    linkWrap.appendChild(cancelBtn);
    sendPanel.appendChild(createBtn); sendPanel.appendChild(linkWrap);
    sendPanel.appendChild(sProg.el); sendPanel.appendChild(sStatus); sendPanel.appendChild(sErr);
    var sUI = ftSenderUI(sStatus, sErr, sProg);
    var peer = null, sendHandle = null, idRetries = 0;
    function pageUrl() { return location.href.split('#')[0]; }
    function startPeerSend() {
      if (!curFile) { sErr.textContent = 'Choose a file first.'; return; }
      if (!hasPeer) { sErr.textContent = 'The automatic link service could not be loaded (your network may be blocking it). Use the backup code way below — it needs no service at all.'; return; }
      if (peer) { try { peer.destroy(); } catch (e) {} }
      sProg.hide(); sErr.textContent = '';
      var code = ftCode();
      peer = new Peer('gearqo-ft-' + code);
      peer.on('open', function () {
        linkIn.value = pageUrl() + '#c=' + code;
        bigCode.textContent = code.toUpperCase();
        linkWrap.style.display = 'block';
        sStatus.textContent = 'Your link is live. Waiting for the other person to open it… keep this page open.';
      });
      peer.on('connection', function (conn) {
        conn.on('open', function () {
          if (!curFile) { sErr.textContent = 'Choose the file again, then ask them to reconnect.'; return; }
          sendHandle = ftAttachSender(ftPeerTransport(conn), curFile, sUI);
        });
      });
      peer.on('error', function (e) {
        if (e.type === 'unavailable-id' && idRetries < 2) { idRetries++; startPeerSend(); return; }
        if (e.type === 'peer-unavailable') return;
        sErr.textContent = 'The link service hit a problem (' + e.type + '). Check your internet, or use the backup code way below.';
      });
      peer.on('disconnected', function () { try { peer.reconnect(); } catch (e) {} });
    }

    /* send — backup code way */
    var sDet = h('details', { style: 'margin-top:16px' });
    sDet.appendChild(h('summary', { style: 'cursor:pointer;font-weight:700' }, 'Backup: connect with codes instead (no link, no service)'));
    var mStatus = h('p', { 'class': 'ft-status' }), mErr = h('p', { 'class': 'ft-err' });
    var mProg = ftProgressEls();
    var offerTa = area(4); offerTa.readOnly = true; offerTa.placeholder = 'Your connection code appears here…';
    var answerTa = area(4); answerTa.placeholder = 'Paste the other person\u2019s reply code here…';
    var mpc = null, mSendBtn = null, mHandle = null, mTransport = null;
    sDet.appendChild(h('p', null, 'Step 1: tap “Create connection code” and send the long code to the other person. Step 2: they open this page, choose Receive → backup way, and send you a reply code. Step 3: paste their reply code here and connect, then send the file.'));
    sDet.appendChild(btn('Create connection code', function () {
      mErr.textContent = '';
      try {
        if (mpc) { try { mpc.close(); } catch (e) {} }
        mpc = new RTCPeerConnection(FT_ICE);
        var dc = mpc.createDataChannel('gearqo-file');
        dc.binaryType = 'arraybuffer';
        dc.onopen = function () {
          mTransport = ftDcTransport(dc, (mpc && mpc.sctp) ? mpc.sctp.maxMessageSize : 0);
          mStatus.textContent = 'Connected! Now tap “Send the file”.';
          if (mSendBtn) mSendBtn.disabled = false;
        };
        dc.onclose = function () { mStatus.textContent = 'Connection closed.'; };
        mpc.createOffer().then(function (o) { return mpc.setLocalDescription(o); }).then(function () { return ftIceDone(mpc); }).then(function () {
          offerTa.value = ftEncode(mpc.localDescription);
          mStatus.textContent = 'Connection code ready — send it to the other person, then wait for their reply code.';
        }).catch(function () { mErr.textContent = 'Could not create a connection code in this browser.'; });
      } catch (e) { mErr.textContent = 'This browser does not support direct connections.'; }
    }));
    sDet.appendChild(field('Your connection code (send this)', offerTa));
    sDet.appendChild(btn('Copy connection code', function () { if (!offerTa.value) { mErr.textContent = 'Create the code first.'; return; } copyText(offerTa.value, mStatus, 'Connection code copied.'); }));
    sDet.appendChild(field('Their reply code (paste here)', answerTa));
    sDet.appendChild(btn('Connect with reply code', function () {
      if (!mpc) { mErr.textContent = 'Create your connection code first.'; return; }
      try {
        var ans = ftDecode(answerTa.value);
        mpc.setRemoteDescription(ans).then(function () { mStatus.textContent = 'Connecting…'; }).catch(function () { mErr.textContent = 'That reply code could not be used — check it was copied fully.'; });
      } catch (e) { mErr.textContent = 'That reply code does not look right — check it was copied fully.'; }
    }));
    mSendBtn = btn('Send the file', function () {
      if (!curFile) { mErr.textContent = 'Choose a file at the top first.'; return; }
      if (!mTransport) { mErr.textContent = 'Not connected yet — finish the code steps above.'; return; }
      mHandle = ftAttachSender(mTransport, curFile, ftSenderUI(mStatus, mErr, mProg));
    });
    mSendBtn.disabled = true;
    sDet.appendChild(mSendBtn);
    sDet.appendChild(mProg.el); sDet.appendChild(mStatus); sDet.appendChild(mErr);
    sendPanel.appendChild(sDet);

    /* ---------- RECEIVE ---------- */
    var rStatus = h('p', { 'class': 'ft-status' }), rErr = h('p', { 'class': 'ft-err' });
    var rProg = ftProgressEls();
    var rInfo = h('div', { style: 'display:none;margin-top:10px' });
    var rDl = h('div', { style: 'display:none;margin-top:10px' });
    var rUI = ftReceiverUI(rStatus, rErr, rProg, rInfo, rDl);
    var codeIn = txt({ placeholder: 'e.g. K7M2QX', style: 'text-transform:uppercase' });
    var rPeer = null, rTimer = null;
    recvPanel.appendChild(h('p', null, 'The sender gives you a link or a 6-letter code. Open the link (the code fills itself in), or type the code here, then tap Connect. Keep this page open until the file arrives.'));
    recvPanel.appendChild(field('Sender\u2019s code', codeIn));
    recvPanel.appendChild(btn('Connect', function () {
      var code = codeIn.value.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      if (code.length < 4) { rErr.textContent = 'Type the 6-letter code from the sender.'; return; }
      if (!hasPeer) { rErr.textContent = 'The automatic link service could not be loaded. Use the backup code way below — it needs no service at all.'; return; }
      if (rPeer) { try { rPeer.destroy(); } catch (e) {} }
      rErr.textContent = ''; rInfo.style.display = 'none'; rDl.style.display = 'none'; rProg.hide();
      rStatus.textContent = 'Connecting…';
      rPeer = new Peer();
      var gotMeta = false;
      rPeer.on('open', function () {
        var conn = rPeer.connect('gearqo-ft-' + code, { reliable: true });
        conn.on('open', function () {
          rStatus.textContent = 'Connected — waiting for the file…';
          var t = ftPeerTransport(conn);
          var ui2 = Object.create(rUI);
          var origFile = rUI.fileInfo;
          ui2.fileInfo = function (m) { gotMeta = true; origFile(m); };
          ftAttachReceiver(t, ui2);
          clearTimeout(rTimer);
          rTimer = setTimeout(function () {
            if (!gotMeta) rErr.textContent = 'Connected, but no file arrived. Ask the sender to check their page is still open with the file chosen.';
          }, 25000);
        });
        conn.on('error', function () { rErr.textContent = 'The connection failed. Check the code and try again.'; });
      });
      rPeer.on('error', function (e) {
        if (e.type === 'peer-unavailable') rErr.textContent = 'That code is not live. Check the code, and make sure the sender still has their page open — then try again.';
        else rErr.textContent = 'Could not connect (' + e.type + '). Check your internet, or use the backup code way below.';
      });
    }));
    recvPanel.appendChild(rProg.el); recvPanel.appendChild(rInfo); recvPanel.appendChild(rDl);
    recvPanel.appendChild(rStatus); recvPanel.appendChild(rErr);

    /* receive — backup code way */
    var rDet = h('details', { style: 'margin-top:16px' });
    rDet.appendChild(h('summary', { style: 'cursor:pointer;font-weight:700' }, 'Backup: connect with codes instead (no link, no service)'));
    var rmStatus = h('p', { 'class': 'ft-status' }), rmErr = h('p', { 'class': 'ft-err' });
    var rmProg = ftProgressEls();
    var rmInfo = h('div', { style: 'display:none;margin-top:10px' });
    var rmDl = h('div', { style: 'display:none;margin-top:10px' });
    var rmUI = ftReceiverUI(rmStatus, rmErr, rmProg, rmInfo, rmDl);
    var offerIn = area(4); offerIn.placeholder = 'Paste the sender\u2019s connection code here…';
    var replyTa = area(4); replyTa.readOnly = true; replyTa.placeholder = 'Your reply code appears here…';
    var rpc = null;
    rDet.appendChild(h('p', null, 'Paste the sender\u2019s connection code, create your reply code, and send the reply code back to them. When they connect and send, the file arrives here.'));
    rDet.appendChild(field('Sender\u2019s connection code', offerIn));
    rDet.appendChild(btn('Create my reply code', function () {
      rmErr.textContent = '';
      try {
        var offer = ftDecode(offerIn.value);
        if (rpc) { try { rpc.close(); } catch (e) {} }
        rpc = new RTCPeerConnection(FT_ICE);
        rpc.ondatachannel = function (ev) {
          var dc = ev.channel;
          dc.binaryType = 'arraybuffer';
          dc.onopen = function () {
            rmStatus.textContent = 'Connected — waiting for the file…';
            ftAttachReceiver(ftDcTransport(dc), rmUI);
          };
        };
        rpc.setRemoteDescription(offer).then(function () { return rpc.createAnswer(); }).then(function (a) { return rpc.setLocalDescription(a); }).then(function () { return ftIceDone(rpc); }).then(function () {
          replyTa.value = ftEncode(rpc.localDescription);
          rmStatus.textContent = 'Reply code ready — send it back to the sender.';
        }).catch(function () { rmErr.textContent = 'That connection code could not be used — check it was copied fully.'; });
      } catch (e) { rmErr.textContent = 'That connection code does not look right — check it was copied fully.'; }
    }));
    rDet.appendChild(field('Your reply code (send this back)', replyTa));
    rDet.appendChild(btn('Copy reply code', function () { if (!replyTa.value) { rmErr.textContent = 'Create the reply code first.'; return; } copyText(replyTa.value, rmStatus, 'Reply code copied.'); }));
    rDet.appendChild(rmProg.el); rDet.appendChild(rmInfo); rDet.appendChild(rmDl);
    rDet.appendChild(rmStatus); rDet.appendChild(rmErr);
    recvPanel.appendChild(rDet);

    /* arriving from a share link */
    var m = /#c=([a-z0-9]{4,})/i.exec(location.hash || '');
    if (m) {
      codeIn.value = m[1].toUpperCase();
      showTab(false);
      rStatus.textContent = 'A file is being shared with you — tap Connect to receive it.';
      ftReceiveScreen(m[1].toLowerCase(), hasPeer);
    }
    if (!hasPeer) {
      sStatus.textContent = 'Note: the automatic link service did not load on this device — the backup code way (below, in each tab) still works and needs no service.';
    }
  }
  /* ---------- business / accounts tools ---------- */
  function escHtml(s) { return String(s == null ? '' : s).replace(/</g, '&lt;'); }
  function docTable(itemsText) {
    var rows = String(itemsText || '').split('\n').filter(Boolean), sub = 0, body = '';
    rows.forEach(function (l) {
      var p = l.split(','), q = parseFloat(p[p.length - 2]) || 0, rt = parseFloat(p[p.length - 1]) || 0, d = p.slice(0, p.length - 2).join(',');
      var tot = q * rt; sub += tot;
      body += '<tr><td style="padding:6px;border-bottom:1px solid #ddd">' + escHtml(d) + '</td><td style="padding:6px;border-bottom:1px solid #ddd;text-align:right">' + q + '</td><td style="padding:6px;border-bottom:1px solid #ddd;text-align:right">' + rt.toFixed(2) + '</td><td style="padding:6px;border-bottom:1px solid #ddd;text-align:right">' + tot.toFixed(2) + '</td></tr>';
    });
    return { sub: sub, body: body, count: rows.length };
  }
  function tQuotation(box) {
    var out = res(box);
    var seller = h('input', { type: 'text', placeholder: 'Your business name' });
    var buyer = h('input', { type: 'text', placeholder: 'Customer name' });
    var qno = h('input', { type: 'text', placeholder: 'e.g. Q-2026-014' });
    var qdate = dateEntry(); qdate.value = new Date().toISOString().slice(0, 10);
    var valid = dateEntry();
    var items = h('textarea', { rows: '5', placeholder: 'One item per line: Description, Qty, Rate\nExample:\nWebsite design, 1, 3000\nHosting setup, 1, 500' });
    var disc = num({ placeholder: 'Discount % (0 if none)', step: 'any', value: '0' });
    var tax = num({ placeholder: 'Tax / VAT % (0 if none)', step: 'any', value: '5' });
    var notes = h('input', { type: 'text', placeholder: 'e.g. 50% advance, balance on delivery' });
    box.appendChild(field('From (your business)', seller)); box.appendChild(field('Prepared for (customer)', buyer));
    box.appendChild(field('Quotation number', qno)); box.appendChild(field('Date', qdate)); box.appendChild(field('Valid until', valid));
    box.appendChild(field('Items', items)); box.appendChild(field('Discount %', disc)); box.appendChild(field('Tax / VAT %', tax)); box.appendChild(field('Notes / terms (optional)', notes));
    box.appendChild(btn('Create quotation', function () {
      var t = docTable(items.value);
      if (!t.sub && !t.count) { out.textContent = 'Add at least one item line like "Website design, 1, 3000".'; return; }
      var dAmt = t.sub * (parseFloat(disc.value) || 0) / 100;
      var taxed = t.sub - dAmt, tx = taxed * (parseFloat(tax.value) || 0) / 100, total = taxed + tx;
      var meta = 'From: <b>' + escHtml(seller.value) + '</b> · Prepared for: <b>' + escHtml(buyer.value) + '</b>' + (qno.value ? ' · No: ' + escHtml(qno.value) : '') + ' · Date: ' + (qdate.value ? new Date(qdate.value + 'T00:00:00').toLocaleDateString('en-GB') : '') + (valid.value ? ' · <b>Valid until: ' + new Date(valid.value + 'T00:00:00').toLocaleDateString('en-GB') + '</b>' : '');
      var sums = 'Subtotal: ' + t.sub.toFixed(2) + (dAmt ? '<br>Discount: −' + dAmt.toFixed(2) : '') + '<br>Tax / VAT: ' + tx.toFixed(2) + '<br><b style="font-size:17px">Total: ' + total.toFixed(2) + '</b>';
      out.innerHTML = '<div style="background:#fff;color:#152030;border-radius:12px;padding:22px;font-family:Arial,sans-serif"><h1 style="margin:0;color:#0b2a5b">QUOTATION</h1><p style="margin:4px 0;font-size:13px">' + meta + '</p><table style="width:100%;border-collapse:collapse;font-size:14px;margin-top:10px"><tr><th style="text-align:left;padding:6px;border-bottom:2px solid #0b2a5b">Item</th><th style="text-align:right;padding:6px;border-bottom:2px solid #0b2a5b">Qty</th><th style="text-align:right;padding:6px;border-bottom:2px solid #0b2a5b">Rate</th><th style="text-align:right;padding:6px;border-bottom:2px solid #0b2a5b">Amount</th></tr>' + t.body + '</table><p style="text-align:right;font-size:14px;margin:10px 0 0">' + sums + '</p>' + (notes.value ? '<p style="font-size:13px;margin:12px 0 0">Notes: ' + escHtml(notes.value) + '</p>' : '') + '<p style="font-size:12px;color:#667;margin:10px 0 0">This is an estimate, not a tax invoice. Prices hold until the validity date above.</p></div>';
    }));
    box.appendChild(btn('Print / Save as PDF', function () { window.print(); }));
    out.textContent = 'Fill the boxes and tap Create quotation. Discount is applied first, then tax on the discounted amount — the standard way quotes are totalled.';
  }
  function tReceipt(box) {
    var out = res(box);
    var seller = h('input', { type: 'text', placeholder: 'Your business name' });
    var rno = h('input', { type: 'text', placeholder: 'e.g. R-1042' });
    var rdate = dateEntry(); rdate.value = new Date().toISOString().slice(0, 10);
    var from = h('input', { type: 'text', placeholder: 'Who paid you' });
    var amt = num({ placeholder: 'Amount received', step: 'any' });
    var curr = h('input', { type: 'text', value: 'AED' });
    var method = h('select'); ['Cash', 'Card', 'Bank transfer', 'Cheque'].forEach(function (o) { method.appendChild(h('option', null, o)); });
    var ref = h('input', { type: 'text', placeholder: 'Cheque no. / transfer ref (optional)' });
    var forWhat = h('input', { type: 'text', placeholder: 'e.g. Advance for website project' });
    box.appendChild(field('Your business', seller)); box.appendChild(field('Receipt number', rno)); box.appendChild(field('Date', rdate));
    box.appendChild(field('Received from', from)); box.appendChild(field('Amount', amt)); box.appendChild(field('Currency', curr));
    box.appendChild(field('Payment method', method)); box.appendChild(field('Reference (optional)', ref)); box.appendChild(field('For (payment towards)', forWhat));
    box.appendChild(btn('Create receipt', function () {
      var a = parseFloat(amt.value);
      if (!(a > 0)) { out.textContent = 'Enter the amount received.'; return; }
      var whole = Math.floor(a), fils = Math.round((a - whole) * 100);
      if (fils === 100) { whole += 1; fils = 0; }
      var words = escHtml(curr.value || 'AED') + ' ' + TV.numWords(whole) + (fils ? ' and ' + fils + '/100' : '') + ' Only';
      var meta = (seller.value ? '<b>' + escHtml(seller.value) + '</b>' : '') + (rno.value ? ' · Receipt No: ' + escHtml(rno.value) : '') + ' · Date: ' + (rdate.value ? new Date(rdate.value + 'T00:00:00').toLocaleDateString('en-GB') : '');
      out.innerHTML = '<div style="background:#fff;color:#152030;border-radius:12px;padding:22px;font-family:Arial,sans-serif"><h1 style="margin:0;color:#0b2a5b">RECEIPT</h1><p style="margin:4px 0;font-size:13px">' + meta + '</p><p style="font-size:15px;margin:14px 0 6px">Received with thanks from <b>' + escHtml(from.value) + '</b></p><p style="font-size:15px;margin:6px 0">the sum of <b>' + words + '</b></p>' + (forWhat.value ? '<p style="font-size:14px;margin:6px 0">For: ' + escHtml(forWhat.value) + '</p>' : '') + '<p style="font-size:14px;margin:6px 0">Payment method: ' + escHtml(method.value) + (ref.value ? ' · Ref: ' + escHtml(ref.value) : '') + '</p><p style="text-align:right;font-size:18px;margin:14px 0 0"><b>' + escHtml(curr.value || 'AED') + ' ' + a.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '</b></p><p style="font-size:12px;color:#667;margin:16px 0 0">Signature: ______________________</p></div>';
    }));
    box.appendChild(btn('Print / Save as PDF', function () { window.print(); }));
    out.textContent = 'Fill the boxes and tap Create receipt — the amount is written out in words automatically, like a proper accounts receipt.';
  }
  function tBizLoan(box) {
    var out = res(box);
    var amt = num({ placeholder: 'Loan amount', step: 'any', value: '500000' });
    var rate = num({ placeholder: 'Annual interest rate %', step: 'any', value: '6' });
    var months = num({ placeholder: 'Term (months)', step: '1', value: '36' });
    var fee = num({ placeholder: 'Processing fee % (0 if none)', step: 'any', value: '1' });
    box.appendChild(field('Loan amount', amt)); box.appendChild(field('Interest rate (% per year)', rate)); box.appendChild(field('Term (months)', months)); box.appendChild(field('Processing fee %', fee));
    box.appendChild(btn('Calculate EMI', function () {
      var L = TV.bizLoan(parseFloat(amt.value), parseFloat(rate.value), parseFloat(months.value), parseFloat(fee.value));
      if (!L) { out.textContent = 'Enter the loan amount and term.'; return; }
      var rows = '';
      L.years.forEach(function (y) { rows += '<tr><td style="padding:6px;border-bottom:1px solid #ddd">Year ' + y.year + '</td><td style="padding:6px;border-bottom:1px solid #ddd;text-align:right">' + fmt(y.principal) + '</td><td style="padding:6px;border-bottom:1px solid #ddd;text-align:right">' + fmt(y.interest) + '</td><td style="padding:6px;border-bottom:1px solid #ddd;text-align:right">' + fmt(y.balance) + '</td></tr>'; });
      out.innerHTML = '';
      ['Monthly EMI: ' + fmt(L.emi),
       'Processing fee (one-time): ' + fmt(L.fee),
       'Total interest: ' + fmt(L.interest),
       'Total repayment (EMI × term): ' + fmt(L.total),
       'Total cost including fee: ' + fmt(L.grandTotal)].forEach(function (t) { out.appendChild(h('p', null, t)); });
      var tbl = h('table', { style: 'width:100%;border-collapse:collapse;font-size:14px;margin-top:8px' });
      tbl.innerHTML = '<tr><th style="text-align:left;padding:6px;border-bottom:2px solid #cfa14f">Period</th><th style="text-align:right;padding:6px;border-bottom:2px solid #cfa14f">Principal paid</th><th style="text-align:right;padding:6px;border-bottom:2px solid #cfa14f">Interest paid</th><th style="text-align:right;padding:6px;border-bottom:2px solid #cfa14f">Balance left</th></tr>' + rows;
      out.appendChild(tbl);
      out.appendChild(h('p', null, 'Estimate for a standard reducing-balance business loan. Your bank\u2019s exact figures can differ slightly with fees and insurance.'));
    }));
  }
  function tGratuity(box) {
    var out = res(box);
    var totalSal = num({ placeholder: 'Total monthly salary', step: 'any', value: '8000' });
    var basicSal = num({ placeholder: 'Basic salary (monthly, from contract)', step: 'any', value: '4800' });
    var start = dateEntry();
    var end = dateEntry(); end.value = new Date().toISOString().slice(0, 10);
    box.appendChild(field('Total monthly salary', totalSal)); box.appendChild(field('Basic salary (monthly)', basicSal));
    box.appendChild(field('Job start date', start)); box.appendChild(field('Last working day', end));
    box.appendChild(btn('Calculate salary figures & gratuity', function () {
      var tot = parseFloat(totalSal.value), bas = parseFloat(basicSal.value);
      if (!(tot > 0 && bas > 0)) { out.textContent = 'Enter both salary figures.'; return; }
      if (!start.value || !end.value) { out.textContent = 'Pick the start and end dates.'; return; }
      var sd = new Date(start.value + 'T00:00:00'), ed = new Date(end.value + 'T00:00:00');
      if (ed <= sd) { out.textContent = 'The last working day must be after the start date.'; return; }
      var svc = TV.age(sd, ed), yearsFloat = svc.years + svc.months / 12 + svc.days / 365;
      var g = TV.gratuity(bas, yearsFloat);
      var ls = [
        'Annual package: ' + fmt(tot * 12) + ' · Daily rate (÷30): ' + fmt(tot / 30) + ' · Hourly (÷30 days, 8 hrs): ' + fmt(tot / 240),
        'Service: ' + svc.years + ' years, ' + svc.months + ' months, ' + svc.days + ' days'
      ];
      if (!g.eligible) ls.push('End-of-service gratuity: none — UAE gratuity starts after 1 full year of service.');
      else {
        ls.push('Gratuity days earned: ' + g.days + ' days of basic salary (21 days/year for the first 5 years, 30 days/year after that)');
        ls.push('Daily basic wage: ' + fmt(bas / 30));
        ls.push('Estimated gratuity: ' + fmt(g.amount) + (g.capped ? ' (capped at 2 years\u2019 basic salary, the legal maximum)' : ''));
      }
      ls.push('Estimate only, based on the UAE Labour Law end-of-service rules on basic salary. Your final figure is confirmed by your employer / MOHRE and can differ with contract type and unpaid leave.');
      lines(out, ls);
    }));
  }
  function tLatePay(box) {
    var out = res(box);
    var amt = num({ placeholder: 'Invoice amount', step: 'any', value: '10000' });
    var due = dateEntry();
    var paid = dateEntry(); paid.value = new Date().toISOString().slice(0, 10);
    var rate = num({ placeholder: 'Late fee rate %', step: 'any', value: '12' });
    var period = h('select'); ['per year', 'per month'].forEach(function (o) { period.appendChild(h('option', null, o)); });
    box.appendChild(field('Invoice amount', amt)); box.appendChild(field('Due date', due)); box.appendChild(field('Payment date (today if still unpaid)', paid));
    box.appendChild(field('Late payment rate %', rate)); box.appendChild(field('Rate period', period));
    box.appendChild(btn('Calculate late interest', function () {
      var a = parseFloat(amt.value);
      if (!(a > 0)) { out.textContent = 'Enter the invoice amount.'; return; }
      if (!due.value || !paid.value) { out.textContent = 'Pick both dates.'; return; }
      var days = Math.round((new Date(paid.value + 'T00:00:00') - new Date(due.value + 'T00:00:00')) / 86400000);
      if (days <= 0) { lines(out, ['Not overdue — the payment date is on or before the due date.', 'Amount due: ' + fmt(a)]); return; }
      var annual = (parseFloat(rate.value) || 0) * (period.value === 'per month' ? 12 : 1);
      var L = TV.lateInterest(a, annual, days);
      lines(out, ['Days overdue: ' + days, 'Interest rate used: ' + annual + '% per year (simple interest, no compounding)', 'Late interest: ' + fmt(L.interest), 'Total now due: ' + fmt(L.total), 'Note: only charge late fees your contract or invoice terms actually allow — this is a calculation aid, not legal advice.']);
    }));
  }
  function tExpenses(box) {
    var out = res(box);
    var KEY = 'gearqo-expense-tracker-v1', entries = [];
    try { entries = JSON.parse(localStorage.getItem(KEY) || '[]'); if (!Array.isArray(entries)) entries = []; } catch (e) { entries = []; }
    function save() { try { localStorage.setItem(KEY, JSON.stringify(entries)); } catch (e) {} }
    var dIn = dateEntry(); dIn.value = new Date().toISOString().slice(0, 10);
    var desc = h('input', { type: 'text', placeholder: 'e.g. Office rent — December' });
    var cat = h('select'); ['Rent', 'Salaries & Wages', 'Supplies & Materials', 'Transport', 'Marketing', 'Utilities', 'Equipment', 'Food & Hospitality', 'Other'].forEach(function (o) { cat.appendChild(h('option', null, o)); });
    var amt = num({ placeholder: 'Amount', step: 'any' });
    var month = h('input', { type: 'month' }); month.value = new Date().toISOString().slice(0, 7);
    box.appendChild(field('Date', dIn)); box.appendChild(field('Description', desc)); box.appendChild(field('Category', cat)); box.appendChild(field('Amount', amt));
    box.appendChild(btn('Add expense', function () {
      var a = parseFloat(amt.value);
      if (!dIn.value || !(a > 0)) { out.textContent = 'Pick a date and enter an amount above 0.'; return; }
      entries.push({ d: dIn.value, t: desc.value.trim() || 'Expense', c: cat.value, a: a });
      entries.sort(function (x, y) { return x.d < y.d ? -1 : 1; });
      save(); desc.value = ''; amt.value = '';
      month.value = dIn.value.slice(0, 7);
      render();
    }));
    box.appendChild(field('Show month', month));
    month.addEventListener('change', render);
    var row = h('div');
    row.appendChild(btn('Download CSV (this month)', function () {
      var list = entries.filter(function (e) { return e.d.slice(0, 7) === month.value; });
      download('data:text/csv;charset=utf-8,' + encodeURIComponent(TV.expCsv(list)), 'expenses-' + month.value + '.csv');
    }));
    row.appendChild(btn('Clear all data', function () {
      if (window.confirm('Delete ALL saved expenses from this browser? Export a CSV first if you need them.')) { entries = []; save(); render(); }
    }));
    box.appendChild(row);
    function render() {
      out.innerHTML = '';
      var list = entries.map(function (e, i) { return { e: e, i: i }; }).filter(function (x) { return x.e.d.slice(0, 7) === month.value; });
      if (!entries.length) { out.textContent = 'No expenses saved yet. Add your first one above — entries are saved only in this browser on this device, nothing is uploaded.'; return; }
      if (!list.length) { out.textContent = 'No expenses in ' + month.value + '. Pick another month or add one above.'; return; }
      var tbl = h('table', { style: 'width:100%;border-collapse:collapse;font-size:14px' });
      var thead = h('tr');
      ['Date', 'Description', 'Category', 'Amount', ''].forEach(function (t, ix) { var th = h('th', { style: 'text-align:' + (ix === 3 ? 'right' : 'left') + ';padding:6px;border-bottom:2px solid #cfa14f' }, t); thead.appendChild(th); });
      tbl.appendChild(thead);
      list.forEach(function (x) {
        var tr = h('tr');
        [x.e.d, x.e.t, x.e.c].forEach(function (v) { tr.appendChild(h('td', { style: 'padding:6px;border-bottom:1px solid #333' }, v)); });
        tr.appendChild(h('td', { style: 'padding:6px;border-bottom:1px solid #333;text-align:right' }, fmt(parseFloat(x.e.a) || 0)));
        var td = h('td', { style: 'padding:6px;border-bottom:1px solid #333;text-align:right' });
        var del = h('button', { 'class': 'btn', type: 'button' }, '✕');
        del.addEventListener('click', function () { entries.splice(x.i, 1); save(); render(); });
        td.appendChild(del); tr.appendChild(td); tbl.appendChild(tr);
      });
      out.appendChild(tbl);
      var tot = TV.expTotals(list.map(function (x) { return x.e; }));
      out.appendChild(h('p', null, 'Total for ' + month.value + ': ' + fmt(tot.total) + ' across ' + list.length + ' entries'));
      var parts = Object.keys(tot.byCat).sort().map(function (c) { return c + ': ' + fmt(tot.byCat[c]); });
      out.appendChild(h('p', null, 'By category — ' + parts.join(' · ')));
      out.appendChild(h('p', null, 'Saved only in this browser (localStorage) — clearing browser data deletes these entries, so export a CSV for your records.'));
    }
    render();
  }
  function tDiscountTax(box) {
    var price = num({ placeholder: 'e.g. 1050', step: 'any' }), disc = num({ placeholder: 'e.g. 10', step: 'any', value: '0' }), tax = num({ placeholder: 'e.g. 5', step: 'any', value: '5' });
    var mode = h('select'); ['Price excludes tax', 'Price includes tax'].forEach(function (o) { mode.appendChild(h('option', null, o)); });
    var row = h('div', { 'class': 'row' });
    row.appendChild(field('Price', price)); row.appendChild(field('Discount (%)', disc)); row.appendChild(field('Tax / VAT (%)', tax)); row.appendChild(field('Shelf price is', mode));
    var r = res(box);
    function upd() {
      var P = TV.priceCalc(parseFloat(price.value), parseFloat(disc.value), parseFloat(tax.value), mode.selectedIndex === 1);
      if (!P) { r.textContent = 'Enter a price to see the full breakdown.'; return; }
      var ls = [];
      if (mode.selectedIndex === 1) ls.push('Price before tax (taken out of the shelf price): ' + fmt(P.startNet));
      ls.push('Discount: −' + fmt(P.discountAmt));
      ls.push('Price after discount (before tax): ' + fmt(P.afterDiscount));
      ls.push('Tax: +' + fmt(P.taxAmt));
      ls.push('Customer pays: ' + fmt(P.final));
      lines(r, ls);
    }
    [price, disc, tax].forEach(function (i) { i.addEventListener('input', upd); });
    mode.addEventListener('change', upd);
    box.appendChild(row); upd();
  }
  function tRoi(box) {
    var out = res(box);
    var inv = num({ placeholder: 'Money invested', step: 'any', value: '50000' });
    var ret = num({ placeholder: 'Money returned / final value', step: 'any', value: '75000' });
    var yrs = num({ placeholder: 'Period (years) — for annualised return', step: 'any', value: '2' });
    box.appendChild(field('Invested', inv)); box.appendChild(field('Returned', ret)); box.appendChild(field('Period (years)', yrs));
    box.appendChild(btn('Calculate ROI', function () {
      var R = TV.roi(parseFloat(inv.value), parseFloat(ret.value), parseFloat(yrs.value));
      if (!R) { out.textContent = 'Enter what you invested and what came back.'; return; }
      var ls = [(R.gain >= 0 ? 'Gain: +' : 'Loss: ') + fmt(R.gain), 'Return on investment (ROI): ' + R.pct + '%'];
      if (R.annualised !== null) ls.push('Annualised return: ' + R.annualised + '% per year');
      ls.push('ROI compares money out vs money back only — it does not count your time or running costs unless you included them in the figures.');
      lines(out, ls);
    }));
  }
  function tDayRate(box) {
    var out = res(box);
    var target = num({ placeholder: 'Target income per month', step: 'any', value: '15000' });
    var days = num({ placeholder: 'Billable days per month', step: 'any', value: '20' });
    var buffer = num({ placeholder: 'Buffer for tax & expenses %', step: 'any', value: '20' });
    box.appendChild(field('Target take-home (per month)', target)); box.appendChild(field('Billable days per month', days)); box.appendChild(field('Buffer % (tax, software, unpaid admin time)', buffer));
    box.appendChild(btn('Calculate my rate', function () {
      var D = TV.dayRate(parseFloat(target.value), parseFloat(days.value), parseFloat(buffer.value));
      if (!D) { out.textContent = 'Enter your target income and billable days.'; return; }
      lines(out, ['You must bill per month: ' + fmt(D.need), 'Day rate: ' + fmt(D.day), 'Hourly rate (8-hour day): ' + fmt(D.hour), 'Weekly rate (5 billable days): ' + fmt(D.week), 'Billable days are the days you can actually charge a client — most freelancers and small agencies manage 15–22 a month after admin, marketing and holidays.']);
    }));
  }

  /* ---------- HR & workers tools ---------- */
  function fmtDateLong(iso) {
    var d = TV.dateOnly(iso);
    return d ? d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
  }
  function hm(mins) {
    mins = Math.round(mins);
    var h = Math.floor(mins / 60), m = mins % 60;
    return h + ' h ' + ('0' + m).slice(-2) + ' min';
  }
  function wkPicker(defaults) {
    var wrap = h('div', { style: 'display:flex;flex-wrap:wrap;gap:8px' });
    var names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], boxes = [];
    names.forEach(function (n, i) {
      var lab = h('label', { style: 'display:inline-flex;align-items:center;gap:4px;font-size:14px' });
      var cb = h('input', { type: 'checkbox' });
      cb.checked = (defaults || []).indexOf(i) >= 0;
      lab.appendChild(cb); lab.appendChild(document.createTextNode(n));
      wrap.appendChild(lab); boxes.push(cb);
    });
    wrap.getWeekend = function () { var r = []; boxes.forEach(function (cb, i) { if (cb.checked) r.push(i); }); return r; };
    return wrap;
  }
  function tWorkingDays(box) {
    var out = res(box);
    var d1 = dateEntry(), d2 = dateEntry();
    var wk = wkPicker([0, 6]);
    box.appendChild(field('From date', d1)); box.appendChild(field('To date', d2));
    box.appendChild(field('Weekend days (tick your weekly off days)', wk));
    box.appendChild(btn('Count working days', function () {
      if (!d1.value || !d2.value) { out.textContent = 'Please pick both dates.'; return; }
      var c = TV.dayCounts(d1.value, d2.value, wk.getWeekend());
      if (!c) { out.textContent = 'The To date must be on or after the From date.'; return; }
      lines(out, ['Total calendar days: ' + c.total, 'Working days: ' + c.working, 'Weekend / weekly-off days: ' + c.weekendDays]);
    }));
    out.textContent = 'Counts both the first and the last day. UAE weekends are Saturday and Sunday for most offices — tick Friday instead if that is your weekly off.';
  }
  function tNoticePeriod(box) {
    var out = res(box);
    var nd = dateEntry();
    var days = num({ placeholder: 'Notice period in days', step: '1', value: '30' });
    var mode = h('select');
    ['Day after the notice date (usual)', 'Including the notice date'].forEach(function (o) { mode.appendChild(h('option', null, o)); });
    box.appendChild(field('Date notice is given / resignation accepted', nd));
    box.appendChild(field('Notice period (days — 30 is common in the UAE)', days));
    box.appendChild(field('How the days are counted', mode));
    box.appendChild(btn('Find my last working day', function () {
      var n = parseInt(days.value, 10);
      if (!nd.value || !(n > 0)) { out.textContent = 'Pick the notice date and enter the notice period in days.'; return; }
      var last = TV.addDays(nd.value, mode.selectedIndex === 0 ? n : n - 1);
      var ls = ['Last working day: ' + fmtDateLong(last)];
      var today = TV.isoOf(new Date());
      var diff = Math.round((TV.dateOnly(last) - TV.dateOnly(today)) / 86400000);
      if (diff > 0) ls.push('That is ' + diff + ' calendar days from today (' + Math.floor(diff / 7) + ' weeks and ' + (diff % 7) + ' days).');
      else if (diff === 0) ls.push('That is today.');
      else ls.push('That date has already passed.');
      ls.push('This counts calendar days, the way most UAE contracts count a notice period. If your contract counts working days instead, use the Working Days Calculator. Always confirm the final date with your HR in writing.');
      lines(out, ls);
    }));
  }
  function tShiftHours(box) {
    var out = res(box);
    var st = timeEntry(), en = timeEntry();
    var brk = num({ placeholder: 'Break minutes (e.g. 60)', step: '1', value: '60' });
    var per = num({ placeholder: 'Shifts like this per week', step: '1', value: '6' });
    var rate = num({ placeholder: 'Hourly rate (optional)', step: 'any' });
    box.appendChild(field('Shift start', st)); box.appendChild(field('Shift end (next day is fine for night shifts)', en));
    box.appendChild(field('Unpaid break (minutes)', brk)); box.appendChild(field('Shifts per week', per)); box.appendChild(field('Hourly rate (optional — for pay)', rate));
    box.appendChild(btn('Calculate shift hours', function () {
      var r = TV.shiftMinutes(st.value, en.value, brk.value);
      if (!r) { out.textContent = 'Please set both the start and end times.'; return; }
      var n = Math.max(1, parseInt(per.value, 10) || 1);
      var ls = ['Time at work (before break): ' + hm(r.gross), 'Paid time per shift: ' + hm(r.net) + ' (' + r.hours + ' hours)', 'Paid time per week (' + n + ' shifts): ' + hm(r.net * n) + ' (' + Math.round(r.hours * n * 100) / 100 + ' hours)'];
      var rt = parseFloat(rate.value);
      if (rt > 0) ls.push('Pay per shift: ' + fmt(r.hours * rt) + ' · Pay per week: ' + fmt(r.hours * n * rt));
      lines(out, ls);
    }));
  }
  function tOvertime(box) {
    var out = res(box);
    var rate = num({ placeholder: 'Your hourly rate', step: 'any' });
    var sal = num({ placeholder: 'Monthly salary (optional — fills the hourly rate)', step: 'any' });
    box.appendChild(field('Hourly rate', rate));
    box.appendChild(field('…or monthly salary (hourly = salary ÷ 30 days ÷ 8 hours, the usual UAE payroll basis)', sal));
    box.appendChild(btn('Use monthly salary', function () {
      var s = parseFloat(sal.value);
      if (!(s > 0)) { out.textContent = 'Enter your monthly salary first.'; return; }
      rate.value = Math.round(s / 240 * 100) / 100;
      out.textContent = 'Hourly rate set to ' + rate.value + ' — now enter your overtime hours below and tap Calculate.';
    }));
    var defs = [
      ['Normal overtime hours (weekday, after hours)', '1.25'],
      ['Rest-day / weekend overtime hours', '1.5'],
      ['Night overtime hours', '1.5']
    ];
    var rows = [];
    defs.forEach(function (d) {
      var hrs = num({ placeholder: 'Hours', step: 'any', value: '0' });
      var mult = num({ placeholder: 'Multiplier', step: 'any', value: d[1] });
      box.appendChild(field(d[0] + ' — hours', hrs));
      box.appendChild(field(d[0] + ' — pay multiplier (editable)', mult));
      rows.push({ hrs: hrs, mult: mult, label: d[0] });
    });
    var cHrs = num({ placeholder: 'Hours', step: 'any', value: '0' });
    var cMult = num({ placeholder: 'Multiplier', step: 'any', value: '1' });
    box.appendChild(field('Any other overtime — hours', cHrs));
    box.appendChild(field('Any other overtime — pay multiplier (editable)', cMult));
    rows.push({ hrs: cHrs, mult: cMult, label: 'Other overtime' });
    box.appendChild(btn('Calculate overtime pay', function () {
      var rt = parseFloat(rate.value);
      if (!(rt > 0)) { out.textContent = 'Enter your hourly rate (or use the monthly salary button above).'; return; }
      var data = rows.map(function (r) { return { hours: r.hrs.value, rate: rt, mult: r.mult.value, label: r.label }; });
      var t = TV.overtime(data);
      if (!t) { out.textContent = 'Enter at least one row of overtime hours.'; return; }
      var ls = data.filter(function (r) { return (parseFloat(r.hours) || 0) > 0; }).map(function (r) {
        return r.label + ': ' + (parseFloat(r.hours) || 0) + ' h × ' + rt + ' × ' + (parseFloat(r.mult) || 0) + ' = ' + fmt((parseFloat(r.hours) || 0) * rt * (parseFloat(r.mult) || 0));
      });
      ls.push('Total overtime: ' + t.hours + ' hours');
      ls.push('Total overtime pay: ' + fmt(t.pay));
      ls.push('The 1.25× and 1.5× multipliers are the usual UAE Labour Law rates for overtime and rest-day/night work. Your contract or company policy controls the final figure — edit the multipliers to match it.');
      lines(out, ls);
    }));
  }
  function tSalaryBreakdown(box) {
    var out = res(box);
    var m = num({ placeholder: 'Total monthly salary', step: 'any', value: '8000' });
    var bp = num({ placeholder: 'Basic salary % of total', step: 'any', value: '60' });
    box.appendChild(field('Total monthly salary (full package)', m));
    box.appendChild(field('Basic salary share (%) — from your contract; 60% is common in the UAE', bp));
    box.appendChild(btn('Break it down', function () {
      var b = TV.salaryBreakdown(parseFloat(m.value), parseFloat(bp.value));
      if (!b) { out.textContent = 'Enter a monthly salary and a basic share between 1 and 100%.'; return; }
      lines(out, [
        'Basic salary (monthly): ' + fmt(b.basic),
        'Allowances (monthly): ' + fmt(b.allowances),
        'Per year — total: ' + fmt(b.annualTotal) + ' · basic: ' + fmt(b.annualBasic),
        'Per day (÷ 30) — total: ' + fmt(b.dailyTotal) + ' · basic: ' + fmt(b.dailyBasic),
        'Per hour (÷ 30 days, 8 hrs) — total: ' + fmt(b.hourlyTotal) + ' · basic: ' + fmt(b.hourlyBasic),
        'End-of-service gratuity in the UAE is calculated on the BASIC salary — that is why the basic share matters. Estimate yours with the UAE Gratuity Calculator (in this section).'
      ]);
    }));
  }
  function tLeaveBalance(box) {
    var out = res(box);
    var ent = num({ placeholder: 'Annual leave entitlement (days)', step: 'any', value: '30' });
    var taken = num({ placeholder: 'Days already taken this year', step: 'any', value: '0' });
    var carry = num({ placeholder: 'Days carried over from last year', step: 'any', value: '0' });
    var months = num({ placeholder: 'Months completed this year (optional — for accrual)', step: 'any' });
    box.appendChild(field('Annual leave entitlement (days — 30 is the UAE standard after one year)', ent));
    box.appendChild(field('Leave days already taken', taken));
    box.appendChild(field('Carried over from last year (days)', carry));
    box.appendChild(field('Months of this leave year completed (optional)', months));
    box.appendChild(btn('Check my balance', function () {
      var e = parseFloat(ent.value), t = parseFloat(taken.value) || 0, c = parseFloat(carry.value) || 0;
      if (!(e > 0)) { out.textContent = 'Enter your annual entitlement.'; return; }
      var ls = ['Total available this year: ' + fmt(e + c) + ' days (' + fmt(e) + ' entitlement + ' + fmt(c) + ' carried over)', 'Already taken: ' + fmt(t) + ' days', 'Balance remaining: ' + fmt(e + c - t) + ' days'];
      var mo = parseFloat(months.value);
      if (mo > 0) {
        var acc = Math.round(e * Math.min(mo, 12) / 12 * 100) / 100;
        ls.push('Accrued by now (' + mo + ' months): ' + fmt(acc) + ' days' + (c ? ' + ' + fmt(c) + ' carried over' : '') + ' — usable balance if your company releases leave only as it accrues: ' + fmt(Math.max(0, acc + c - t)) + ' days');
      }
      ls.push('Rules differ by company — some let you use the full year\u2019s leave in advance, others only what you have accrued. Your HR policy decides.');
      lines(out, ls);
    }));
  }
  function tLeavePlanner(box) {
    var out = res(box);
    var bal = num({ placeholder: 'Your current leave balance (days)', step: 'any', value: '20' });
    var d1 = dateEntry(), d2 = dateEntry();
    var hol = num({ placeholder: 'Public holidays inside those dates', step: '1', value: '0' });
    var wk = wkPicker([0, 6]);
    box.appendChild(field('Current leave balance (days)', bal));
    box.appendChild(field('Leave starts', d1)); box.appendChild(field('Leave ends (last day away)', d2));
    box.appendChild(field('Public holidays that fall inside the trip (days)', hol));
    box.appendChild(field('Weekend days (your weekly off days)', wk));
    box.appendChild(btn('Plan this leave', function () {
      if (!d1.value || !d2.value) { out.textContent = 'Pick the start and end dates.'; return; }
      var c = TV.dayCounts(d1.value, d2.value, wk.getWeekend());
      if (!c) { out.textContent = 'The end date must be on or after the start date.'; return; }
      var hdays = Math.max(0, parseInt(hol.value, 10) || 0);
      var need = Math.max(0, c.working - hdays);
      var b = parseFloat(bal.value) || 0;
      var ls = ['Calendar days away: ' + c.total, 'Weekly-off days inside: ' + c.weekendDays, 'Public holidays deducted: ' + hdays, 'Leave days needed from your balance: ' + need, 'Balance after this leave: ' + fmt(b - need) + ' days'];
      if (need > b) ls.push('Careful: this trip needs ' + need + ' days but your balance is ' + fmt(b) + ' — the extra ' + fmt(need - b) + ' days would be unpaid leave unless your company agrees otherwise.');
      lines(out, ls);
    }));
  }
  function tPayslip(box) {
    var out = res(box);
    var comp = txt({ placeholder: 'e.g. Al Noor Trading LLC' });
    var emp = txt({ placeholder: 'e.g. Priya Kumar' });
    var desig = txt({ placeholder: 'e.g. Sales Executive' });
    var month = h('input', { type: 'month' });
    var basic = num({ placeholder: 'Basic salary', step: 'any', value: '0' });
    function moneyRow(labelText, ph) { var n = num({ placeholder: ph || '0', step: 'any', value: '0' }); box.appendChild(field(labelText, n)); return n; }
    box.appendChild(field('Company name', comp)); box.appendChild(field('Employee name', emp)); box.appendChild(field('Designation', desig)); box.appendChild(field('Payslip month', month));
    box.appendChild(field('Basic salary', basic));
    var hra = moneyRow('Housing allowance', '0'), tra = moneyRow('Transport allowance', '0'), oth = moneyRow('Other allowances', '0');
    var otp = moneyRow('Overtime pay', '0'), bon = moneyRow('Bonus / other earnings', '0');
    var ded1 = moneyRow('Deduction — unpaid leave / absence', '0'), ded2 = moneyRow('Deduction — loan / advance recovery', '0'), ded3 = moneyRow('Deduction — other', '0');
    box.appendChild(btn('Create payslip', function () {
      function v(x) { return parseFloat(x.value) || 0; }
      var earn = [['Basic salary', v(basic)], ['Housing allowance', v(hra)], ['Transport allowance', v(tra)], ['Other allowances', v(oth)], ['Overtime pay', v(otp)], ['Bonus / other earnings', v(bon)]];
      var ded = [['Unpaid leave / absence', v(ded1)], ['Loan / advance recovery', v(ded2)], ['Other deductions', v(ded3)]];
      var gross = earn.reduce(function (s, r) { return s + r[1]; }, 0);
      var td = ded.reduce(function (s, r) { return s + r[1]; }, 0);
      out.innerHTML = '';
      var wrap = h('div', { style: 'background:#fff;color:#111;padding:18px;border-radius:10px' });
      wrap.appendChild(h('h3', { style: 'margin:0 0 2px;color:#111' }, comp.value.trim() || 'Company'));
      wrap.appendChild(h('p', { style: 'margin:0 0 10px;color:#333' }, 'Payslip — ' + (month.value || '') + (emp.value.trim() ? ' · ' + emp.value.trim() : '') + (desig.value.trim() ? ' · ' + desig.value.trim() : '')));
      var tbl = h('table', { style: 'width:100%;border-collapse:collapse;font-size:14px;color:#111' });
      function row(a, b, bold) {
        var tr = h('tr');
        tr.appendChild(h('td', { style: 'padding:5px 6px;border-bottom:1px solid #ccc' + (bold ? ';font-weight:700' : '') }, a));
        tr.appendChild(h('td', { style: 'padding:5px 6px;border-bottom:1px solid #ccc;text-align:right' + (bold ? ';font-weight:700' : '') }, fmt(b)));
        tbl.appendChild(tr);
      }
      earn.forEach(function (r) { if (r[1]) row(r[0], r[1]); });
      row('Gross pay', gross, true);
      ded.forEach(function (r) { if (r[1]) row(r[0], -r[1]); });
      row('Total deductions', td, true);
      row('NET PAY', gross - td, true);
      wrap.appendChild(tbl);
      wrap.appendChild(h('p', { style: 'margin:10px 0 0;color:#333;font-size:12px' }, 'Generated with Gearqo. This payslip is a simple statement of the figures entered — check them against your payroll records.'));
      out.appendChild(wrap);
    }));
    box.appendChild(btn('Print / Save as PDF', function () { window.print(); }));
    out.textContent = 'Fill the boxes and tap Create payslip, then Print to save it as a PDF.';
  }
  function tOfferLetter(box) {
    var out = res(box);
    var comp = txt({ placeholder: 'e.g. Al Noor Trading LLC' });
    var cand = txt({ placeholder: 'e.g. Priya Kumar' });
    var title = txt({ placeholder: 'e.g. Sales Executive' });
    var loc = txt({ placeholder: 'e.g. Dubai, UAE' });
    var start = dateEntry();
    var sal = num({ placeholder: 'Total monthly salary', step: 'any' });
    var bp = num({ placeholder: 'Basic salary % of total', step: 'any', value: '60' });
    var prob = num({ placeholder: 'Probation period (months)', step: '1', value: '6' });
    var notice = num({ placeholder: 'Notice period (days)', step: '1', value: '30' });
    var leave = num({ placeholder: 'Annual leave (days)', step: '1', value: '30' });
    var hr = txt({ placeholder: 'e.g. Fatima Al Mansoori, HR Manager' });
    box.appendChild(field('Company name', comp)); box.appendChild(field('Candidate name', cand)); box.appendChild(field('Job title', title));
    box.appendChild(field('Work location', loc)); box.appendChild(field('Joining date', start));
    box.appendChild(field('Total monthly salary', sal)); box.appendChild(field('Basic salary (% of total)', bp));
    box.appendChild(field('Probation (months)', prob)); box.appendChild(field('Notice period (days)', notice)); box.appendChild(field('Annual leave (days)', leave));
    box.appendChild(field('Signed by (name & title)', hr));
    box.appendChild(btn('Create offer letter', function () {
      var s = parseFloat(sal.value), p = parseFloat(bp.value);
      if (!comp.value.trim() || !cand.value.trim() || !title.value.trim() || !(s > 0)) { out.textContent = 'Fill at least the company, candidate, job title and salary.'; return; }
      var basic = Math.round(s * (p > 0 && p <= 100 ? p : 60) / 100 * 100) / 100;
      var L = [];
      L.push(comp.value.trim());
      L.push('');
      L.push('Date: ' + new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }));
      L.push('');
      L.push('Dear ' + cand.value.trim() + ',');
      L.push('');
      L.push('We are pleased to offer you the position of ' + title.value.trim() + (loc.value.trim() ? ' at our ' + loc.value.trim() + ' office' : '') + '. The main terms of your employment are:');
      L.push('');
      L.push('• Joining date: ' + (start.value ? fmtDateLong(start.value) : 'to be agreed'));
      L.push('• Monthly salary: ' + fmt(s) + ' in total, made up of a basic salary of ' + fmt(basic) + ' and allowances of ' + fmt(Math.round((s - basic) * 100) / 100) + '.');
      L.push('• Probation: ' + (parseInt(prob.value, 10) || 0) + ' months from the joining date.');
      L.push('• Annual leave: ' + (parseInt(leave.value, 10) || 0) + ' days per year.');
      L.push('• Notice period: ' + (parseInt(notice.value, 10) || 0) + ' days from either side, as per the UAE Labour Law and your employment contract.');
      L.push('');
      L.push('This offer is subject to the terms of the employment contract, which you will sign on or before your joining date, and to verification of your documents.');
      L.push('');
      L.push('Please sign and return a copy of this letter to confirm your acceptance. We look forward to welcoming you to the team.');
      L.push('');
      L.push('For ' + comp.value.trim());
      L.push(hr.value.trim() || 'HR Department');
      L.push('');
      L.push('Accepted: ______________________   Date: ____________');
      L.push(cand.value.trim());
      out.innerHTML = '';
      var ta = h('textarea', { rows: '24', style: 'width:100%' });
      ta.value = L.join('\n');
      out.appendChild(ta);
      out.appendChild(h('p', null, 'This is a generated template, not a legal document — have your HR or legal adviser review it before issuing. You can edit the text above before printing.'));
    }));
    box.appendChild(btn('Print / Save as PDF', function () { window.print(); }));
  }
  function tAttendanceRegister(box) {
    var out = res(box);
    var KEY = 'gearqo-attendance-register-v1', state = { employees: [], marks: {} };
    try { var raw = JSON.parse(localStorage.getItem(KEY) || 'null'); if (raw && Array.isArray(raw.employees) && raw.marks) state = raw; } catch (e) {}
    function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
    var month = h('input', { type: 'month' }); month.value = new Date().toISOString().slice(0, 7);
    var nameIn = txt({ placeholder: 'Employee name — e.g. Priya Kumar' });
    box.appendChild(field('Register month', month));
    box.appendChild(field('Add employee', nameIn));
    box.appendChild(btn('Add employee', function () {
      var n = nameIn.value.trim();
      if (!n) { out.textContent = 'Type an employee name first.'; return; }
      if (state.employees.indexOf(n) >= 0) { out.textContent = n + ' is already on the list.'; return; }
      state.employees.push(n); save(); nameIn.value = ''; render();
    }));
    month.addEventListener('change', render);
    var btnRow = h('div');
    btnRow.appendChild(btn('Download CSV (this month)', function () {
      var dim = daysInMonth(), head = ['Employee'];
      for (var d = 1; d <= dim; d++) head.push(String(d));
      head.push('Present', 'Absent', 'Leave', 'Half day', 'Weekly off', 'Attendance %');
      var rows = [head.join(',')];
      state.employees.forEach(function (emp) {
        var r = ['"' + emp.replace(/"/g, '""') + '"'], ms = [];
        for (var d2 = 1; d2 <= dim; d2++) { var mk = state.marks[key(emp, d2)] || ''; ms.push(mk); r.push(mk); }
        var s = TV.attSummary(ms);
        r.push(s.P, s.A, s.L, s.H, s.W, s.pct + '%');
        rows.push(r.join(','));
      });
      download('data:text/csv;charset=utf-8,' + encodeURIComponent(rows.join('\n')), 'attendance-register-' + month.value + '.csv');
    }));
    btnRow.appendChild(btn('Clear this month\u2019s marks', function () {
      if (!window.confirm('Remove all attendance marks for ' + month.value + '? Employee names stay.')) return;
      Object.keys(state.marks).forEach(function (k) { if (k.split('|')[1].slice(0, 7) === month.value) delete state.marks[k]; });
      save(); render();
    }));
    btnRow.appendChild(btn('Clear all data', function () {
      if (!window.confirm('Delete ALL attendance data (employees and marks) from this browser?')) return;
      state = { employees: [], marks: {} }; save(); render();
    }));
    box.appendChild(btnRow);
    function daysInMonth() { var p = month.value.split('-'); return new Date(+p[0], +p[1], 0).getDate(); }
    function key(emp, d) { return emp + '|' + month.value + '-' + ('0' + d).slice(-2); }
    function render() {
      out.innerHTML = '';
      if (!state.employees.length) { out.textContent = 'Add your first employee above. The register is saved only in this browser on this device — nothing is uploaded, and clearing browser data deletes it, so download a CSV for your records.'; return; }
      var dim = daysInMonth();
      var wrap = h('div', { style: 'overflow-x:auto' });
      var tbl = h('table', { style: 'border-collapse:collapse;font-size:12px;white-space:nowrap' });
      var head = h('tr');
      head.appendChild(h('th', { style: 'padding:4px 6px;border-bottom:2px solid #cfa14f;text-align:left' }, 'Employee'));
      for (var d = 1; d <= dim; d++) head.appendChild(h('th', { style: 'padding:4px 2px;border-bottom:2px solid #cfa14f' }, String(d)));
      head.appendChild(h('th', { style: 'padding:4px 6px;border-bottom:2px solid #cfa14f' }, 'Attendance'));
      tbl.appendChild(head);
      state.employees.forEach(function (emp) {
        var tr = h('tr');
        var nameTd = h('td', { style: 'padding:4px 6px;border-bottom:1px solid #333' });
        nameTd.appendChild(document.createTextNode(emp + ' '));
        var del = h('button', { 'class': 'btn', type: 'button', style: 'padding:1px 7px;font-size:11px' }, '✕');
        del.addEventListener('click', function () {
          if (!window.confirm('Remove ' + emp + ' and all their marks?')) return;
          state.employees = state.employees.filter(function (e) { return e !== emp; });
          Object.keys(state.marks).forEach(function (k) { if (k.split('|')[0] === emp) delete state.marks[k]; });
          save(); render();
        });
        nameTd.appendChild(del);
        tr.appendChild(nameTd);
        var pctTd = h('td', { style: 'padding:4px 6px;border-bottom:1px solid #333;font-weight:700' }, '');
        for (var dd = 1; dd <= dim; dd++) {
          (function (day) {
            var td = h('td', { style: 'padding:2px 1px;border-bottom:1px solid #333' });
            var sel = h('select', { style: 'font-size:11px;padding:1px 0;max-width:44px' });
            ['', 'P', 'A', 'L', 'H', 'W'].forEach(function (o) { sel.appendChild(h('option', { value: o }, o || '–')); });
            sel.value = state.marks[key(emp, day)] || '';
            sel.addEventListener('change', function () {
              if (sel.value) state.marks[key(emp, day)] = sel.value; else delete state.marks[key(emp, day)];
              save();
              var ms = [];
              for (var x = 1; x <= dim; x++) ms.push(state.marks[key(emp, x)] || '');
              var s = TV.attSummary(ms.filter(function (v) { return v; }));
              pctTd.textContent = s.marked ? s.pct + '% (P' + s.P + ' A' + s.A + ' L' + s.L + ' H' + s.H + ')' : '';
            });
            td.appendChild(sel); tr.appendChild(td);
          })(dd);
        }
        var ms0 = [];
        for (var x0 = 1; x0 <= dim; x0++) { var mv = state.marks[key(emp, x0)]; if (mv) ms0.push(mv); }
        var s0 = TV.attSummary(ms0);
        pctTd.textContent = s0.marked ? s0.pct + '% (P' + s0.P + ' A' + s0.A + ' L' + s0.L + ' H' + s0.H + ')' : '';
        tr.appendChild(pctTd);
        tbl.appendChild(tr);
      });
      wrap.appendChild(tbl);
      out.appendChild(wrap);
      out.appendChild(h('p', null, 'P = Present · A = Absent · L = Leave · H = Half day · W = Weekly off. Attendance % = Present ÷ (Present + Absent + Leave + Half day); weekly-off days are not counted. Saved only in this browser — download the CSV for your records.'));
    }
    render();
  }

  /* ---------- designer batch 2 — A-to-Z pass (2026-12-24) ---------- */
  function tCmyk(box) {
    var out = res(box);
    var col = h('input', { type: 'color', value: '#d4af37' });
    var hexIn = txt({ value: '#D4AF37' });
    var rIn = num({ value: 212, min: 0, max: 255 }), gIn = num({ value: 175, min: 0, max: 255 }), bIn = num({ value: 55, min: 0, max: 255 });
    var cIn = num({ value: 0, min: 0, max: 100 }), mIn = num({ value: 18, min: 0, max: 100 }), yIn = num({ value: 74, min: 0, max: 100 }), kIn = num({ value: 17, min: 0, max: 100 });
    var prev = h('div', { style: 'height:110px;border-radius:14px;background:#d4af37;margin:8px 0' });
    var syncing = false;
    function clamp(v, mx) { v = parseInt(v, 10); if (isNaN(v)) v = 0; return Math.max(0, Math.min(mx, v)); }
    function show(rgb, cmyk) {
      var hex = rgbToHex(rgb[0], rgb[1], rgb[2]);
      prev.style.background = hex;
      out.textContent = 'HEX ' + hex.toUpperCase() + ' · RGB ' + rgb.join(', ') + ' · CMYK ' + cmyk.join(', ') + '. Note: screen CMYK is a close approximation — for exact brand colours, ask your printer for a printed proof.';
    }
    function fromRgb() {
      if (syncing) return; syncing = true;
      var rgb = [clamp(rIn.value, 255), clamp(gIn.value, 255), clamp(bIn.value, 255)];
      var cmyk = TV.rgbToCmyk(rgb[0], rgb[1], rgb[2]);
      cIn.value = cmyk[0]; mIn.value = cmyk[1]; yIn.value = cmyk[2]; kIn.value = cmyk[3];
      hexIn.value = rgbToHex(rgb[0], rgb[1], rgb[2]).toUpperCase(); col.value = rgbToHex(rgb[0], rgb[1], rgb[2]);
      show(rgb, cmyk); syncing = false;
    }
    function fromCmyk() {
      if (syncing) return; syncing = true;
      var cmyk = [clamp(cIn.value, 100), clamp(mIn.value, 100), clamp(yIn.value, 100), clamp(kIn.value, 100)];
      var rgb = TV.cmykToRgb(cmyk[0], cmyk[1], cmyk[2], cmyk[3]);
      rIn.value = rgb[0]; gIn.value = rgb[1]; bIn.value = rgb[2];
      hexIn.value = rgbToHex(rgb[0], rgb[1], rgb[2]).toUpperCase(); col.value = rgbToHex(rgb[0], rgb[1], rgb[2]);
      show(rgb, cmyk); syncing = false;
    }
    [rIn, gIn, bIn].forEach(function (i) { i.addEventListener('input', fromRgb); });
    [cIn, mIn, yIn, kIn].forEach(function (i) { i.addEventListener('input', fromCmyk); });
    col.addEventListener('input', function () { var rgb = hexToRgb(col.value); rIn.value = rgb[0]; gIn.value = rgb[1]; bIn.value = rgb[2]; fromRgb(); });
    hexIn.addEventListener('change', function () {
      var v = hexIn.value.trim().replace(/^#/, '');
      if (/^[0-9a-fA-F]{6}$/.test(v)) { var rgb = hexToRgb('#' + v); rIn.value = rgb[0]; gIn.value = rgb[1]; bIn.value = rgb[2]; fromRgb(); }
    });
    var row1 = h('div', { 'class': 'row' }); row1.appendChild(field('Pick a colour', col)); row1.appendChild(field('HEX', hexIn));
    box.appendChild(row1);
    var row2 = h('div', { 'class': 'row' }); row2.appendChild(field('Red (0–255)', rIn)); row2.appendChild(field('Green (0–255)', gIn)); row2.appendChild(field('Blue (0–255)', bIn));
    box.appendChild(row2);
    var row3 = h('div', { 'class': 'row' }); row3.appendChild(field('Cyan %', cIn)); row3.appendChild(field('Magenta %', mIn)); row3.appendChild(field('Yellow %', yIn)); row3.appendChild(field('Black (K) %', kIn));
    box.appendChild(row3);
    box.appendChild(prev);
    var brow = h('div');
    brow.appendChild(btn('Copy HEX', function () { copyText(hexIn.value.toUpperCase(), out, 'HEX copied.'); }));
    brow.appendChild(btn('Copy CMYK', function () { copyText('cmyk(' + [cIn.value, mIn.value, yIn.value, kIn.value].join(', ') + ')', out, 'CMYK copied.'); }));
    box.appendChild(brow);
    fromRgb();
  }

  function tPaper(box) {
    var out = res(box);
    var sel = h('select');
    Object.keys(TV.PAPER).forEach(function (n) { sel.appendChild(h('option', { value: n }, n)); });
    sel.value = 'A4';
    var landC = h('input', { type: 'checkbox' });
    var landL = h('label', { style: 'display:flex;gap:8px;align-items:center;margin:6px 0' }); landL.appendChild(landC); landL.appendChild(document.createTextNode('Landscape (swap width and height)'));
    var prev = h('div', { style: 'background:#2b3446;border:2px solid #e9c883;border-radius:6px;margin:10px auto;transition:all .2s' });
    var table = h('div', { style: 'font-size:16px;line-height:1.9' });
    function run() {
      var mm = TV.PAPER[sel.value], w = mm[0], hh = mm[1];
      if (landC.checked) { var t = w; w = hh; hh = t; }
      var inch = function (v) { return (v / 25.4).toFixed(2); };
      var cm = function (v) { return (v / 10).toFixed(1); };
      var px = function (v, dpi) { return Math.round(v / 25.4 * dpi); };
      table.innerHTML = '';
      [['Millimetres', w + ' × ' + hh + ' mm'], ['Centimetres', cm(w) + ' × ' + cm(hh) + ' cm'], ['Inches', inch(w) + ' × ' + inch(hh) + ' in'],
       ['Pixels at 72 DPI (screen)', px(w, 72) + ' × ' + px(hh, 72) + ' px'], ['Pixels at 150 DPI', px(w, 150) + ' × ' + px(hh, 150) + ' px'], ['Pixels at 300 DPI (print)', px(w, 300) + ' × ' + px(hh, 300) + ' px']
      ].forEach(function (r) {
        var d = h('div', { style: 'display:flex;justify-content:space-between;border-bottom:1px solid #232a38;padding:2px 0' });
        d.appendChild(h('span', { style: 'color:#9aa7ba' }, r[0])); d.appendChild(h('strong', null, r[1])); table.appendChild(d);
      });
      var mx = Math.max(w, hh), sc = 250 / mx;
      prev.style.width = Math.round(w * sc) + 'px'; prev.style.height = Math.round(hh * sc) + 'px';
      out.textContent = sel.value + (landC.checked ? ' landscape' : ' portrait') + ': ' + w + ' × ' + hh + ' mm. For print, export at the 300 DPI pixel size.';
    }
    sel.addEventListener('change', run); landC.addEventListener('change', run);
    box.appendChild(field('Paper size', sel)); box.appendChild(landL); box.appendChild(prev); box.appendChild(table);
    run();
  }

    /* ---------- Poster Maker — prompt-led, all occasions (all artwork drawn in code; no images) ---------- */
  function tChristmasPoster(box) {
    var out = res(box);
    var FAMS = [
      { id: 'christmas', name: 'Christmas', greet: 'Merry Christmas', wishPh: 'Wishing you joy, health and happiness this Christmas', tpls: [
        { id: 'classic', name: 'Classic Red & Gold' },
        { id: 'snowy', name: 'Snowy Night' },
        { id: 'goldblack', name: 'Gold on Black' },
        { id: 'cream', name: 'Cream & Ornaments' },
        { id: 'santa', name: 'Cute Santa' },
        { id: 'village', name: 'Snow Village' },
        { id: 'minimal', name: 'Minimal White & Gold' },
        { id: 'wreath', name: 'Wreath & Candles' }
      ] },
      { id: 'birthday', name: 'Birthday', greet: 'Happy Birthday', wishPh: 'Wishing you a wonderful day and a great year ahead', tpls: [
        { id: 'bday-balloons', name: 'Balloons & Confetti' },
        { id: 'bday-cake', name: 'Birthday Cake' },
        { id: 'bday-bunting', name: 'Party Bunting' },
        { id: 'bday-gold', name: 'Gold Celebration' }
      ] },
      { id: 'newyear', name: 'New Year', greet: 'Happy New Year', wishPh: 'Wishing you health, happiness and success in the year ahead', tpls: [
        { id: 'ny-fireworks', name: 'Fireworks Night' },
        { id: 'ny-gold', name: 'Golden Sparkle' },
        { id: 'ny-midnight', name: 'Midnight Sky' },
        { id: 'ny-bubbles', name: 'Champagne Bubbles' }
      ] },
      { id: 'eid', name: 'Eid', greet: 'Eid Mubarak', wishPh: 'Wishing you and your family peace, health and blessings', tpls: [
        { id: 'eid-night', name: 'Crescent & Lanterns' },
        { id: 'eid-geo', name: 'Geometric Gold' }
      ] },
      { id: 'diwali', name: 'Diwali', greet: 'Happy Diwali', wishPh: 'Wishing you light, health and prosperity', tpls: [
        { id: 'diwali-diyas', name: 'Diya Lights' },
        { id: 'diwali-rangoli', name: 'Rangoli Gold' }
      ] },
      { id: 'generic', name: 'Celebration', greet: 'Congratulations', wishPh: 'Wishing you every happiness', tpls: [
        { id: 'gen-floral', name: 'Floral Frame' },
        { id: 'gen-party', name: 'Confetti Party' }
      ] }
    ];
    var state = { fam: 'christmas', tpl: 'classic', size: 'post', greet: 'Merry Christmas', wish: '', from: '', photoImg: null };
    function famObj() { for (var i = 0; i < FAMS.length; i++) if (FAMS[i].id === state.fam) return FAMS[i]; return FAMS[0]; }
    function famGreet() { return famObj().greet; }

    var cv = h('canvas', { style: 'max-width:100%;height:auto;border-radius:14px;box-shadow:0 10px 34px rgba(0,0,0,.45);display:block;margin:12px auto 4px' });
    var SIZES = { post: [1080, 1080], story: [1080, 1920], wallpaper: [1080, 1920] };

    /* seeded random so the design is stable while typing */
    function rng(seed) { var a = seed >>> 0; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

    /* ---- richness pass (2026-12-25): shading, glow, grain, vignette, gold foil ---- */
    function hx(c) { var n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
    function mixc(c1, c2, t) { var a = hx(c1), b = hx(c2); return 'rgb(' + Math.round(a[0] + (b[0] - a[0]) * t) + ',' + Math.round(a[1] + (b[1] - a[1]) * t) + ',' + Math.round(a[2] + (b[2] - a[2]) * t) + ')'; }
    function lighten(c, t) { return mixc(c, '#ffffff', t); }
    function darken(c, t) { return mixc(c, '#000000', t); }
    function glowC(cx, x, y, r, rgb, alpha) {
      if (r <= 0) return;
      cx.save();
      var g = cx.createRadialGradient(x, y, 1, x, y, r);
      g.addColorStop(0, 'rgba(' + rgb + ',' + alpha + ')');
      g.addColorStop(1, 'rgba(' + rgb + ',0)');
      cx.fillStyle = g; cx.fillRect(x - r, y - r, r * 2, r * 2);
      cx.restore();
    }
    var grainTile = null;
    function grain(cx, W, H, alpha) {
      if (!grainTile) {
        /* small tile, upscaled smooth: soft paper mottling that PNG still compresses well */
        grainTile = document.createElement('canvas'); grainTile.width = grainTile.height = 52;
        var gc = grainTile.getContext('2d'), id = gc.createImageData(52, 52), dd = id.data, gr = rng(99);
        for (var i = 0; i < dd.length; i += 4) { var v = 122 + Math.floor(gr() * 76); dd[i] = dd[i + 1] = dd[i + 2] = v; dd[i + 3] = 255; }
        gc.putImageData(id, 0, 0);
      }
      cx.save(); cx.globalAlpha = alpha; cx.globalCompositeOperation = 'overlay';
      var ts = Math.max(240, Math.round(W / 3));
      for (var gy = 0; gy < H; gy += ts) for (var gx = 0; gx < W; gx += ts) cx.drawImage(grainTile, gx, gy, ts, ts);
      cx.restore();
    }
    function vignette(cx, W, H, dark, warm) {
      cx.save();
      var r = Math.sqrt(W * W + H * H) * 0.62;
      var g = cx.createRadialGradient(W / 2, H * 0.46, r * 0.40, W / 2, H * 0.46, r);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, warm ? 'rgba(84,52,8,' + dark + ')' : 'rgba(2,4,12,' + dark + ')');
      cx.fillStyle = g; cx.fillRect(0, 0, W, H);
      cx.restore();
    }
    function corners(cx, x, y, w, h, len, color, lw) {
      cx.save(); cx.strokeStyle = color; cx.fillStyle = color; cx.lineWidth = lw; cx.lineCap = 'round';
      var cs = [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]];
      for (var i = 0; i < 4; i++) {
        var px = cs[i][0], py = cs[i][1], sx = cs[i][2], sy = cs[i][3];
        cx.beginPath(); cx.moveTo(px + sx * len, py); cx.lineTo(px, py); cx.lineTo(px, py + sy * len); cx.stroke();
        cx.beginPath(); cx.arc(px + sx * len * 0.5, py + sy * len * 0.5, lw * 1.2, 0, 7); cx.fill();
      }
      cx.restore();
    }
    function finish(cx, W, H, tpl, wall) {
      var LIGHT = { cream: 1, 'bday-cake': 1, 'ny-bubbles': 1, minimal: 1, 'gen-floral': 1 };
      var v = LIGHT[tpl] ? 0.10 : 0.20;
      if (tpl === 'minimal') v = 0.05;
      if (tpl === 'eid-geo' || tpl === 'goldblack' || tpl === 'ny-gold' || tpl === 'bday-gold') v = 0.13;
      vignette(cx, W, H, wall ? v * 0.65 : v, !!LIGHT[tpl]);
      grain(cx, W, H, tpl === 'minimal' ? 0.03 : (LIGHT[tpl] ? 0.035 : 0.045));
    }
    function star(cx, x, y, r, color) {
      cx.save(); cx.fillStyle = color; cx.beginPath();
      for (var i = 0; i < 10; i++) { var ang = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? r * 0.45 : r; var px = x + Math.cos(ang) * rad, py = y + Math.sin(ang) * rad; i ? cx.lineTo(px, py) : cx.moveTo(px, py); }
      cx.closePath(); cx.fill(); cx.restore();
    }
    function sparkle(cx, x, y, r, color, alpha) {
      cx.save(); cx.globalAlpha = alpha; cx.fillStyle = color; cx.beginPath();
      cx.moveTo(x, y - r); cx.quadraticCurveTo(x, y, x + r, y); cx.quadraticCurveTo(x, y, x, y + r); cx.quadraticCurveTo(x, y, x - r, y); cx.quadraticCurveTo(x, y, x, y - r); cx.fill(); cx.restore();
    }
    function flake(cx, x, y, r, color, alpha) {
      cx.save(); cx.globalAlpha = alpha; cx.strokeStyle = color; cx.lineWidth = Math.max(1.2, r / 6); cx.lineCap = 'round';
      for (var i = 0; i < 6; i++) { var a = i * Math.PI / 3; cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        var bx = x + Math.cos(a) * r * 0.62, by = y + Math.sin(a) * r * 0.62;
        cx.moveTo(bx, by); cx.lineTo(bx + Math.cos(a + 0.7) * r * 0.34, by + Math.sin(a + 0.7) * r * 0.34);
        cx.moveTo(bx, by); cx.lineTo(bx + Math.cos(a - 0.7) * r * 0.34, by + Math.sin(a - 0.7) * r * 0.34); cx.stroke(); }
      cx.restore();
    }
    function tree(cx, x, yBase, s, body, dark, gold) {
      /* s = height of tree */
      cx.save();
      cx.fillStyle = 'rgba(0,0,0,.15)'; cx.beginPath(); cx.ellipse(x, yBase + s * 0.02, s * 0.36, s * 0.05, 0, 0, 7); cx.fill();
      cx.fillStyle = '#6b4226'; cx.fillRect(x - s * 0.045, yBase - s * 0.07, s * 0.09, s * 0.08);
      var tiers = [[0.50, 0.16], [0.40, 0.42], [0.29, 0.68]];
      for (var i = 0; i < 3; i++) {
        var w = s * tiers[i][0], topY = yBase - s * tiers[i][1] - s * 0.30, botY = yBase - s * tiers[i][1] + s * 0.06;
        var tg = cx.createLinearGradient(0, topY, 0, botY);
        tg.addColorStop(0, lighten(body, 0.18)); tg.addColorStop(0.55, body); tg.addColorStop(1, dark);
        cx.fillStyle = tg;
        cx.beginPath(); cx.moveTo(x - w, botY); cx.lineTo(x, topY); cx.lineTo(x + w, botY);
        cx.quadraticCurveTo(x, botY + s * 0.05, x - w, botY); cx.fill();
      }
      var gcol = hx(gold);
      glowC(cx, x, yBase - s * 1.0, s * 0.17, gcol[0] + ',' + gcol[1] + ',' + gcol[2], 0.38);
      star(cx, x, yBase - s * 1.0, s * 0.075, gold);
      var R = rng(7), cols = ['#e63946', gold, '#f4f1de', '#e63946', gold];
      for (var b = 0; b < 14; b++) {
        var ty = yBase - s * (0.12 + R() * 0.72), tw = s * 0.46 * (1 - (yBase - ty) / s) + s * 0.05;
        var bxc = x + (R() * 2 - 1) * tw * 0.8, bcol = cols[b % cols.length];
        var bgx = cx.createRadialGradient(bxc - s * 0.008, ty - s * 0.008, 0.5, bxc, ty, s * 0.021);
        bgx.addColorStop(0, lighten(bcol, 0.45)); bgx.addColorStop(0.4, bcol); bgx.addColorStop(1, darken(bcol, 0.25));
        cx.fillStyle = bgx;
        cx.beginPath(); cx.arc(bxc, ty, s * 0.021, 0, 7); cx.fill();
      }
      cx.restore();
    }
    function bauble(cx, x, y, r, color) {
      cx.save();
      cx.fillStyle = '#c9a227'; cx.fillRect(x - r * 0.28, y - r * 1.28, r * 0.56, r * 0.3);
      var g = cx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r * 1.05);
      g.addColorStop(0, lighten(color, 0.55)); g.addColorStop(0.30, color); g.addColorStop(0.78, darken(color, 0.18)); g.addColorStop(1, darken(color, 0.42));
      cx.fillStyle = g; cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fill();
      cx.fillStyle = 'rgba(255,255,255,.75)'; cx.beginPath(); cx.arc(x - r * 0.36, y - r * 0.38, r * 0.17, 0, 7); cx.fill();
      cx.fillStyle = 'rgba(255,255,255,.20)'; cx.beginPath(); cx.ellipse(x + r * 0.30, y + r * 0.55, r * 0.28, r * 0.13, 0.6, 0, 7); cx.fill();
      cx.restore();
    }
    function wreath(cx, x, y, r, leaf, berry, gold) {
      cx.save();
      var R = rng(11), i, a;
      for (i = 0; i < 44; i++) {
        a = i / 44 * Math.PI * 2; var rr = r + (R() - 0.5) * r * 0.16;
        cx.fillStyle = i % 3 ? leaf : '#14532d';
        cx.beginPath(); cx.ellipse(x + Math.cos(a) * rr, y + Math.sin(a) * rr, r * 0.16, r * 0.09, a, 0, 7); cx.fill();
      }
      for (i = 0; i < 9; i++) { a = R() * Math.PI * 2; var wx = x + Math.cos(a) * r, wy = y + Math.sin(a) * r;
        var wg = cx.createRadialGradient(wx - r * 0.02, wy - r * 0.02, 0.5, wx, wy, r * 0.055);
        wg.addColorStop(0, lighten(berry, 0.4)); wg.addColorStop(1, darken(berry, 0.25));
        cx.fillStyle = wg; cx.beginPath(); cx.arc(wx, wy, r * 0.055, 0, 7); cx.fill(); }
      /* bow at bottom */
      cx.fillStyle = berry;
      cx.beginPath(); cx.moveTo(x, y + r * 1.02); cx.lineTo(x - r * 0.30, y + r * 0.82); cx.lineTo(x - r * 0.26, y + r * 1.22); cx.closePath(); cx.fill();
      cx.beginPath(); cx.moveTo(x, y + r * 1.02); cx.lineTo(x + r * 0.30, y + r * 0.82); cx.lineTo(x + r * 0.26, y + r * 1.22); cx.closePath(); cx.fill();
      cx.fillStyle = gold; cx.beginPath(); cx.arc(x, y + r * 1.02, r * 0.09, 0, 7); cx.fill();
      cx.restore();
    }
    function candle(cx, x, yBase, s, glow) {
      cx.save();
      if (glow) { var g = cx.createRadialGradient(x, yBase - s * 1.06, 2, x, yBase - s * 1.06, s * 0.85); g.addColorStop(0, 'rgba(255,190,80,.5)'); g.addColorStop(1, 'rgba(255,190,80,0)'); cx.fillStyle = g; cx.fillRect(x - s, yBase - s * 2, s * 2, s * 2.1); }
      var cb2 = cx.createLinearGradient(x - s * 0.16, 0, x + s * 0.16, 0);
      cb2.addColorStop(0, '#fffaf0'); cb2.addColorStop(0.6, '#f7f0dc'); cb2.addColorStop(1, '#e0d0ac');
      cx.fillStyle = cb2; cx.fillRect(x - s * 0.16, yBase - s * 0.82, s * 0.32, s * 0.82);
      cx.fillStyle = '#e8dcc0'; cx.fillRect(x - s * 0.16, yBase - s * 0.82, s * 0.32, s * 0.09);
      cx.fillStyle = '#ffdf8a'; cx.beginPath(); cx.ellipse(x, yBase - s * 1.02, s * 0.085, s * 0.20, 0, 0, 7); cx.fill();
      cx.fillStyle = '#ff9d2e'; cx.beginPath(); cx.ellipse(x, yBase - s * 0.97, s * 0.045, s * 0.11, 0, 0, 7); cx.fill();
      cx.restore();
    }
    function balloon(cx, x, y, r, color) {
      cx.save();
      var g = cx.createRadialGradient(x - r * 0.34, y - r * 0.42, r * 0.08, x, y, r * 1.08);
      g.addColorStop(0, lighten(color, 0.5)); g.addColorStop(0.32, color); g.addColorStop(0.75, darken(color, 0.16)); g.addColorStop(1, darken(color, 0.38));
      cx.fillStyle = g; cx.beginPath(); cx.ellipse(x, y, r * 0.82, r, 0, 0, 7); cx.fill();
      cx.strokeStyle = 'rgba(0,0,0,.13)'; cx.lineWidth = 1.6; cx.stroke();
      cx.fillStyle = darken(color, 0.15); cx.beginPath(); cx.moveTo(x - r * 0.10, y + r * 0.96); cx.lineTo(x + r * 0.10, y + r * 0.96); cx.lineTo(x, y + r * 1.12); cx.closePath(); cx.fill();
      cx.strokeStyle = 'rgba(255,255,255,.45)'; cx.lineWidth = 2;
      cx.beginPath(); cx.moveTo(x, y + r * 1.12); cx.quadraticCurveTo(x + r * 0.22, y + r * 1.45, x, y + r * 1.8); cx.stroke();
      cx.fillStyle = 'rgba(255,255,255,.75)'; cx.beginPath(); cx.ellipse(x - r * 0.32, y - r * 0.42, r * 0.15, r * 0.25, -0.5, 0, 7); cx.fill();
      cx.restore();
    }
    function confetti(cx, R, W, y0, y1, n, cols) {
      /* two depth layers: small dim pieces far away, larger shaded pieces near */
      for (var layer = 0; layer < 2; layer++) {
        var cnt = layer ? Math.ceil(n * 0.55) : n;
        for (var i = 0; i < cnt; i++) {
          var x = R() * W, y = y0 + R() * (y1 - y0), s = layer ? 9 + R() * 11 : 5 + R() * 7, a = R() * Math.PI;
          cx.save(); cx.translate(x, y); cx.rotate(a);
          cx.globalAlpha = layer ? 0.75 + R() * 0.25 : 0.35 + R() * 0.3;
          cx.fillStyle = layer ? cols[i % cols.length] : darken(cols[i % cols.length], 0.1);
          if (layer) { cx.shadowColor = 'rgba(0,0,0,.25)'; cx.shadowBlur = 3; cx.shadowOffsetY = 1.5; }
          if (i % 3 === 0) { cx.beginPath(); cx.arc(0, 0, s * 0.36, 0, 7); cx.fill(); }
          else cx.fillRect(-s / 2, -s * 0.18, s, s * 0.36);
          cx.restore();
        }
      }
      cx.globalAlpha = 1;
    }
    function bunting(cx, W, yTop, drop, cols) {
      var rows = [0, 1];
      for (var rI = 0; rI < rows.length; rI++) {
        var yy = yTop + rI * drop * 1.15, sag = drop * (rI ? 0.8 : 1);
        cx.save(); cx.strokeStyle = 'rgba(255,255,255,.65)'; cx.lineWidth = 3;
        cx.beginPath(); cx.moveTo(W * 0.03, yy); cx.quadraticCurveTo(W * 0.5, yy + sag * 2, W * 0.97, yy); cx.stroke();
        var n = 9, i, t, px, py;
        for (i = 0; i < n; i++) {
          t = (i + 0.5) / n;
          px = (1 - t) * (1 - t) * W * 0.03 + 2 * (1 - t) * t * W * 0.5 + t * t * W * 0.97;
          py = (1 - t) * (1 - t) * yy + 2 * (1 - t) * t * (yy + sag * 2) + t * t * yy;
          var fcol = cols[(i + rI * 3) % cols.length];
          var fg = cx.createLinearGradient(px, py, px, py + drop * 0.92);
          fg.addColorStop(0, lighten(fcol, 0.22)); fg.addColorStop(1, darken(fcol, 0.20));
          cx.fillStyle = fg;
          cx.beginPath(); cx.moveTo(px - W * 0.026, py); cx.lineTo(px + W * 0.026, py); cx.lineTo(px, py + drop * 0.92); cx.closePath(); cx.fill();
          cx.fillStyle = 'rgba(255,255,255,.35)'; cx.fillRect(px - W * 0.026, py, W * 0.052, 2.5);
        }
        cx.restore();
      }
    }
    function firework(cx, x, y, r, color, R) {
      cx.save(); cx.strokeStyle = color; cx.lineCap = 'round';
      var fgc = hx(color);
      glowC(cx, x, y, r * 1.15, fgc[0] + ',' + fgc[1] + ',' + fgc[2], 0.20);
      for (var i = 0; i < 18; i++) {
        var a = i / 18 * Math.PI * 2 + R() * 0.2, len = r * (0.55 + R() * 0.45);
        cx.lineWidth = 3.5; cx.globalAlpha = 0.9; cx.shadowColor = color; cx.shadowBlur = 13;
        cx.beginPath(); cx.moveTo(x + Math.cos(a) * r * 0.14, y + Math.sin(a) * r * 0.14); cx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); cx.stroke();
        cx.shadowBlur = 0;
        cx.fillStyle = color; cx.globalAlpha = 1;
        cx.beginPath(); cx.arc(x + Math.cos(a) * len, y + Math.sin(a) * len, 3.2, 0, 7); cx.fill();
        cx.fillStyle = 'rgba(255,255,255,.8)';
        cx.beginPath(); cx.arc(x + Math.cos(a) * len, y + Math.sin(a) * len, 1.3, 0, 7); cx.fill();
      }
      for (var j = 0; j < 9; j++) {
        var a2 = j / 9 * Math.PI * 2 + 0.3, len2 = r * 0.34;
        cx.strokeStyle = 'rgba(255,255,255,.85)'; cx.globalAlpha = 0.7; cx.lineWidth = 2.2;
        cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x + Math.cos(a2) * len2, y + Math.sin(a2) * len2); cx.stroke();
      }
      cx.globalAlpha = 1; sparkle(cx, x, y, r * 0.16, '#ffffff', 0.95);
      cx.restore();
    }
    function lantern(cx, x, yTop, s, gold) {
      /* hangs from yTop; s = height of lantern body. Geometric only — no figures. */
      cx.save();
      var glow = cx.createRadialGradient(x, yTop + s * 0.55, 2, x, yTop + s * 0.55, s * 1.05);
      glow.addColorStop(0, 'rgba(255,196,86,.45)'); glow.addColorStop(1, 'rgba(255,196,86,0)');
      cx.fillStyle = glow; cx.fillRect(x - s * 1.1, yTop - s * 0.5, s * 2.2, s * 2.2);
      cx.strokeStyle = gold; cx.lineWidth = 2.5;
      cx.beginPath(); cx.moveTo(x, yTop - s * 0.42); cx.lineTo(x, yTop); cx.stroke();
      cx.fillStyle = gold; cx.fillRect(x - s * 0.16, yTop - s * 0.02, s * 0.32, s * 0.09);
      var grd = cx.createLinearGradient(x, yTop, x, yTop + s);
      grd.addColorStop(0, '#ffb84d'); grd.addColorStop(0.5, '#ffdf8a'); grd.addColorStop(1, '#f59e0b');
      cx.fillStyle = grd;
      cx.beginPath();
      cx.moveTo(x - s * 0.20, yTop + s * 0.07);
      cx.quadraticCurveTo(x - s * 0.52, yTop + s * 0.30, x - s * 0.44, yTop + s * 0.55);
      cx.quadraticCurveTo(x - s * 0.40, yTop + s * 0.78, x - s * 0.16, yTop + s * 0.90);
      cx.lineTo(x + s * 0.16, yTop + s * 0.90);
      cx.quadraticCurveTo(x + s * 0.40, yTop + s * 0.78, x + s * 0.44, yTop + s * 0.55);
      cx.quadraticCurveTo(x + s * 0.52, yTop + s * 0.30, x + s * 0.20, yTop + s * 0.07);
      cx.closePath(); cx.fill();
      cx.fillStyle = 'rgba(255,255,255,.30)';
      cx.beginPath(); cx.ellipse(x - s * 0.19, yTop + s * 0.48, s * 0.065, s * 0.30, 0.15, 0, 7); cx.fill();
      cx.strokeStyle = 'rgba(146,64,14,.55)'; cx.lineWidth = 2;
      [-0.22, 0, 0.22].forEach(function (off) {
        cx.beginPath(); cx.moveTo(x + off * s, yTop + s * 0.10);
        cx.quadraticCurveTo(x + off * s * 1.5, yTop + s * 0.5, x + off * s, yTop + s * 0.88); cx.stroke();
      });
      cx.fillStyle = gold; cx.fillRect(x - s * 0.16, yTop + s * 0.90, s * 0.32, s * 0.08);
      cx.strokeStyle = gold; cx.lineWidth = 2;
      for (var i = -1; i <= 1; i++) { cx.beginPath(); cx.moveTo(x + i * s * 0.10, yTop + s * 0.98); cx.lineTo(x + i * s * 0.10, yTop + s * 1.16); cx.stroke(); }
      cx.restore();
    }
    function diya(cx, x, yBase, s, body) {
      /* s = width of the lamp */
      cx.save();
      var glow = cx.createRadialGradient(x, yBase - s * 0.30, 2, x, yBase - s * 0.30, s * 0.95);
      glow.addColorStop(0, 'rgba(255,178,64,.5)'); glow.addColorStop(1, 'rgba(255,178,64,0)');
      cx.fillStyle = glow; cx.fillRect(x - s, yBase - s * 1.3, s * 2, s * 1.6);
      cx.fillStyle = '#ffdf8a'; cx.beginPath(); cx.ellipse(x, yBase - s * 0.34, s * 0.075, s * 0.20, 0, 0, 7); cx.fill();
      cx.fillStyle = '#ff9d2e'; cx.beginPath(); cx.ellipse(x, yBase - s * 0.28, s * 0.04, s * 0.11, 0, 0, 7); cx.fill();
      cx.fillStyle = 'rgba(255,246,200,.9)'; cx.beginPath(); cx.ellipse(x, yBase - s * 0.30, s * 0.018, s * 0.05, 0, 0, 7); cx.fill();
      var g = cx.createLinearGradient(0, yBase - s * 0.22, 0, yBase + s * 0.30);
      g.addColorStop(0, body); g.addColorStop(1, '#5f1d0e');
      cx.fillStyle = g;
      cx.beginPath(); cx.moveTo(x - s * 0.5, yBase - s * 0.20);
      cx.quadraticCurveTo(x, yBase + s * 0.42, x + s * 0.5, yBase - s * 0.20);
      cx.quadraticCurveTo(x, yBase - s * 0.02, x - s * 0.5, yBase - s * 0.20); cx.fill();
      cx.fillStyle = '#ffd76a'; cx.beginPath(); cx.ellipse(x, yBase - s * 0.20, s * 0.5, s * 0.055, 0, 0, 7); cx.fill();
      cx.fillStyle = 'rgba(0,0,0,.22)'; cx.beginPath(); cx.ellipse(x, yBase + s * 0.20, s * 0.40, s * 0.06, 0, 0, 7); cx.fill();
      cx.restore();
    }
    function geoStar(cx, x, y, r, color, alpha) {
      cx.save(); cx.globalAlpha = alpha; cx.fillStyle = color; cx.beginPath();
      for (var i = 0; i < 16; i++) { var ang = -Math.PI / 2 + i * Math.PI / 8, rad = i % 2 ? r * 0.52 : r; var px = x + Math.cos(ang) * rad, py = y + Math.sin(ang) * rad; i ? cx.lineTo(px, py) : cx.moveTo(px, py); }
      cx.closePath(); cx.fill(); cx.restore();
    }
    function flower(cx, x, y, r, petal, centre) {
      cx.save();
      for (var i = 0; i < 5; i++) { var a = i / 5 * Math.PI * 2 - Math.PI / 2, ex = x + Math.cos(a) * r * 0.62, ey = y + Math.sin(a) * r * 0.62;
        var pg = cx.createRadialGradient(x, y, r * 0.08, ex, ey, r * 0.9);
        pg.addColorStop(0, lighten(petal, 0.28)); pg.addColorStop(1, darken(petal, 0.14));
        cx.fillStyle = pg; cx.beginPath(); cx.ellipse(ex, ey, r * 0.52, r * 0.30, a, 0, 7); cx.fill(); }
      var cg3 = cx.createRadialGradient(x - r * 0.1, y - r * 0.1, 0.5, x, y, r * 0.30);
      cg3.addColorStop(0, lighten(centre, 0.35)); cg3.addColorStop(1, darken(centre, 0.2));
      cx.fillStyle = cg3; cx.beginPath(); cx.arc(x, y, r * 0.30, 0, 7); cx.fill();
      cx.restore();
    }
    function house(cx, x, yBase, s, wall, roof, win) {
      cx.save();
      var hw = cx.createLinearGradient(0, yBase - s * 0.62, 0, yBase);
      hw.addColorStop(0, lighten(wall, 0.13)); hw.addColorStop(1, darken(wall, 0.16));
      cx.fillStyle = hw; cx.fillRect(x - s * 0.5, yBase - s * 0.62, s, s * 0.62);
      var hr = cx.createLinearGradient(0, yBase - s * 1.05, 0, yBase - s * 0.60);
      hr.addColorStop(0, lighten(roof, 0.16)); hr.addColorStop(1, darken(roof, 0.18));
      cx.fillStyle = hr; cx.beginPath(); cx.moveTo(x - s * 0.66, yBase - s * 0.60); cx.lineTo(x, yBase - s * 1.05); cx.lineTo(x + s * 0.66, yBase - s * 0.60); cx.closePath(); cx.fill();
      cx.fillStyle = '#ffffff'; cx.beginPath(); cx.moveTo(x - s * 0.66, yBase - s * 0.60); cx.lineTo(x, yBase - s * 1.05); cx.lineTo(x + s * 0.66, yBase - s * 0.60); cx.lineTo(x + s * 0.58, yBase - s * 0.60); cx.lineTo(x, yBase - s * 0.96); cx.lineTo(x - s * 0.58, yBase - s * 0.60); cx.closePath(); cx.fill();
      cx.fillStyle = win; cx.fillRect(x - s * 0.32, yBase - s * 0.48, s * 0.20, s * 0.20); cx.fillRect(x + s * 0.12, yBase - s * 0.48, s * 0.20, s * 0.20);
      glowC(cx, x - s * 0.22, yBase - s * 0.38, s * 0.30, '255,205,90', 0.35);
      glowC(cx, x + s * 0.22, yBase - s * 0.38, s * 0.30, '255,205,90', 0.35);
      cx.fillStyle = '#5b3a1e'; cx.fillRect(x - s * 0.09, yBase - s * 0.34, s * 0.18, s * 0.34);
      cx.fillStyle = '#e63946'; cx.beginPath(); cx.arc(x, yBase - s * 0.78, s * 0.045, 0, 7); cx.fill();
      cx.restore();
    }
    function moon(cx, x, y, r, color) {
      cx.save();
      glowC(cx, x, y, r * 2.7, '250,240,200', 0.26);
      cx.fillStyle = color; cx.beginPath();
      cx.arc(x, y, r, 0, 7); cx.arc(x + r * 0.42, y - r * 0.22, r * 0.86, 0, 7);
      cx.fill('evenodd'); cx.restore();
    }
    function fitFont(cx, text, maxW, base, weight, family) {
      var fs = base;
      cx.font = weight + ' ' + fs + 'px ' + family;
      while (cx.measureText(text).width > maxW && fs > 18) { fs -= 4; cx.font = weight + ' ' + fs + 'px ' + family; }
      return fs;
    }
    function wrap2(cx, text, maxW) {
      var words = text.split(/\s+/), lines = [], cur = '';
      for (var i = 0; i < words.length; i++) { var t = cur ? cur + ' ' + words[i] : words[i]; if (cx.measureText(t).width > maxW && cur) { lines.push(cur); cur = words[i]; } else cur = t; }
      if (cur) lines.push(cur);
      return lines.slice(0, 3);
    }
    function drawTexts(cx, W, yG, yW, yF, o) {
      cx.save(); cx.textAlign = 'center'; cx.textBaseline = 'middle';
      if (o.shadow) { cx.shadowColor = 'rgba(0,0,0,.35)'; cx.shadowBlur = 10; cx.shadowOffsetY = 3; }
      var g = state.greet.trim() || famGreet();
      var fs = fitFont(cx, g, W * (o.gold ? 0.84 : 0.88), o.greetSize, o.greetWeight, o.greetFont);
      if (o.gold) {
        var gg = cx.createLinearGradient(0, yG - fs * 0.58, 0, yG + fs * 0.58);
        gg.addColorStop(0, '#fff6cf'); gg.addColorStop(0.35, '#f7d774'); gg.addColorStop(0.58, '#c39a2e'); gg.addColorStop(0.78, '#f7e7bb'); gg.addColorStop(1, '#9c741f');
        cx.fillStyle = gg;
        cx.shadowColor = 'rgba(60,38,0,.45)'; cx.shadowBlur = Math.max(6, fs * 0.10); cx.shadowOffsetY = 3;
        try { cx.letterSpacing = Math.max(1, Math.round(fs * 0.03)) + 'px'; } catch (e) {}
      } else cx.fillStyle = o.greetColor;
      cx.font = o.greetWeight + ' ' + fs + 'px ' + o.greetFont;
      cx.fillText(g, W / 2, yG);
      try { cx.letterSpacing = '0px'; } catch (e) {}
      cx.shadowColor = 'transparent'; cx.shadowBlur = 0; cx.shadowOffsetY = 0;
      var y = yW;
      if (state.wish.trim()) {
        cx.fillStyle = o.textColor;
        var wfs = fitFont(cx, state.wish.trim(), W * 0.84, o.wishSize, '400', o.textFont);
        cx.font = '400 ' + wfs + 'px ' + o.textFont;
        var lines = wrap2(cx, state.wish.trim(), W * 0.84);
        cx.font = '400 ' + Math.min(wfs, o.wishSize) + 'px ' + o.textFont;
        for (var i = 0; i < lines.length; i++) { cx.fillText(lines[i], W / 2, y); y += o.wishSize * 1.35; }
      }
      if (state.from.trim()) {
        cx.fillStyle = o.textColor; cx.globalAlpha = 0.92;
        var ffs = fitFont(cx, '— ' + state.from.trim(), W * 0.8, o.fromSize, '600', o.textFont);
        cx.font = '600 ' + ffs + 'px ' + o.textFont;
        cx.fillText('— ' + state.from.trim(), W / 2, yF);
        cx.globalAlpha = 1;
      }
      cx.restore();
    }

    function render() {
      var dim = SIZES[state.size], W = dim[0], H = dim[1];
      cv.width = W; cv.height = H;
      /* supersample: draw the whole scene at 2x on an offscreen canvas, then
         downscale onto the visible canvas — smoother edges and gradients,
         while the exported PNG keeps the exact spec size. */
      var SS = 2;
      if (!render._oc) render._oc = document.createElement('canvas');
      var oc = render._oc; oc.width = W * SS; oc.height = H * SS;
      var cx = oc.getContext('2d');
      cx.setTransform(SS, 0, 0, SS, 0, 0);
      var wall = state.size === 'wallpaper';
      var tall = H > W;
      /* text anchor points */
      var yG, yW, yF, artY, artS;
      if (!tall) { artY = H * 0.40; artS = H * 0.46; yG = H * 0.755; yW = H * 0.845; yF = H * 0.925; }
      else if (wall) { artY = H * 0.47; artS = H * 0.30; yG = H * 0.735; yW = H * 0.805; yF = H * 0.875; }
      else { artY = H * 0.38; artS = H * 0.30; yG = H * 0.665; yW = H * 0.735; yF = H * 0.805; }
      /* with a photo, the artwork makes room for a circular photo frame above the greeting
         (on Wallpaper the frame sits below the quiet top band, with the artwork) */
      if (state.photoImg) {
        if (!tall) { artY = H * 0.335; artS = H * 0.35; yG = H * 0.80; yW = H * 0.87; yF = H * 0.935; }
        else if (wall) { artY = H * 0.45; artS = H * 0.28; yG = H * 0.80; yW = H * 0.855; yF = H * 0.905; }
        else { artY = H * 0.335; artS = H * 0.28; yG = H * 0.715; yW = H * 0.78; yF = H * 0.84; }
      }
      var R = rng(42), i, x, y;
      var tpl = state.tpl;
      var SERIF = 'Georgia, "Times New Roman", serif', SANS = 'Arial, Helvetica, sans-serif';

      if (tpl === 'classic') {
        var g = cx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#8f1220'); g.addColorStop(0.5, '#b01a28'); g.addColorStop(1, '#7a0d18');
        cx.fillStyle = g; cx.fillRect(0, 0, W, H);
        glowC(cx, W / 2, artY, W * 0.54, '255,176,102', 0.20);
        cx.strokeStyle = '#e9c883'; cx.lineWidth = 5; cx.strokeRect(W * 0.035, H * 0.028, W * 0.93, H * 0.944);
        cx.lineWidth = 1.6; cx.strokeRect(W * 0.055, H * 0.045, W * 0.89, H * 0.91);
        corners(cx, W * 0.035 + 9, H * 0.028 + 9, W * 0.93 - 18, H * 0.944 - 18, W * 0.05, '#e9c883', 3);
        for (i = 0; i < 26; i++) { x = R() * W; y = (wall ? H * 0.27 : 0) + R() * H * (wall ? 0.68 : 0.95); sparkle(cx, x, y, 5 + R() * 9, '#f7d774', 0.25 + R() * 0.4); }
        tree(cx, W / 2, artY + artS * 0.52, artS, '#1e7a46', '#14532d', '#f7d774');
        drawTexts(cx, W, yG, yW, yF, { greetSize: W * 0.105, greetWeight: '700', greetFont: SERIF, greetColor: '#f7d774', gold: true, textColor: '#fdf6e0', wishSize: W * 0.042, fromSize: W * 0.040, textFont: SANS, shadow: true });
      }
      else if (tpl === 'snowy') {
        var g2 = cx.createLinearGradient(0, 0, 0, H); g2.addColorStop(0, '#0a1c38'); g2.addColorStop(0.7, '#14335f'); g2.addColorStop(1, '#1b4070');
        cx.fillStyle = g2; cx.fillRect(0, 0, W, H);
        moon(cx, W * 0.80, wall ? H * 0.33 : H * 0.15, W * 0.055, '#f4f6fb');
        for (i = 0; i < 90; i++) { x = R() * W; y = R() * H; if (wall && y < H * 0.27) continue; flake(cx, x, y, 3 + R() * 8, '#ffffff', 0.25 + R() * 0.55); }
        cx.fillStyle = '#eef4fb'; cx.beginPath(); cx.ellipse(W / 2, H * 1.02, W * 0.75, H * 0.16, 0, Math.PI, 0); cx.fill();
        tree(cx, W * 0.30, artY + artS * 0.55, artS * 0.92, '#0d2f2a', '#082118', '#dfe9f5');
        tree(cx, W * 0.72, artY + artS * 0.58, artS * 0.66, '#0d2f2a', '#082118', '#dfe9f5');
        drawTexts(cx, W, yG, yW, yF, { greetSize: W * 0.10, greetWeight: '700', greetFont: SERIF, greetColor: '#ffffff', textColor: '#d7e6fa', wishSize: W * 0.042, fromSize: W * 0.040, textFont: SANS, shadow: true });
      }
      else if (tpl === 'goldblack') {
        cx.fillStyle = '#0a0a0c'; cx.fillRect(0, 0, W, H);
        cx.strokeStyle = 'rgba(201,162,39,.85)'; cx.lineWidth = 2.5; cx.strokeRect(W * 0.045, H * (tall ? 0.025 : 0.04), W * 0.91, H * (tall ? 0.95 : 0.92));
        corners(cx, W * 0.045 + 9, H * (tall ? 0.025 : 0.04) + 9, W * 0.91 - 18, H * (tall ? 0.95 : 0.92) - 18, W * 0.045, '#c9a227', 2.5);
        for (i = 0; i < 22; i++) { x = R() * W; y = (wall ? H * 0.28 : H * 0.05) + R() * H * 0.6; sparkle(cx, x, y, 4 + R() * 8, '#e9c883', 0.3 + R() * 0.45); }
        /* gold line tree */
        cx.save(); cx.strokeStyle = '#e9c883'; cx.lineWidth = 4; cx.lineJoin = 'round';
        cx.shadowColor = 'rgba(233,200,131,.75)'; cx.shadowBlur = 12;
        var tx = W / 2, tb = artY + artS * 0.52, ts = artS;
        for (i = 0; i < 3; i++) { var w = ts * (0.50 - i * 0.105), topY = tb - ts * (0.16 + i * 0.26) - ts * 0.30, botY = tb - ts * (0.16 + i * 0.26) + ts * 0.06; cx.beginPath(); cx.moveTo(tx - w, botY); cx.lineTo(tx, topY); cx.lineTo(tx + w, botY); cx.stroke(); }
        cx.beginPath(); cx.moveTo(tx, tb); cx.lineTo(tx, tb + ts * 0.07); cx.stroke();
        star(cx, tx, tb - ts * 1.02, ts * 0.07, '#e9c883');
        cx.restore();
        drawTexts(cx, W, yG, yW, yF, { greetSize: W * 0.10, greetWeight: '700', greetFont: SERIF, greetColor: '#e9c883', gold: true, textColor: '#d9c48f', wishSize: W * 0.042, fromSize: W * 0.040, textFont: SANS, shadow: false });
      }
      else if (tpl === 'cream') {
        cx.fillStyle = '#faf3e2'; cx.fillRect(0, 0, W, H);
        cx.strokeStyle = '#b01218'; cx.lineWidth = 4; cx.strokeRect(W * 0.035, H * (tall ? 0.02 : 0.035), W * 0.93, H * (tall ? 0.96 : 0.93));
        corners(cx, W * 0.035 + 9, H * (tall ? 0.02 : 0.035) + 9, W * 0.93 - 18, H * (tall ? 0.96 : 0.93) - 18, W * 0.05, '#c9a227', 3);
        var cols = ['#b01218', '#1e7a46', '#c9a227', '#b01218', '#1e7a46', '#c9a227', '#b01218'];
        var topY0 = wall ? H * 0.26 : H * 0.055;
        for (i = 0; i < 7; i++) {
          x = W * (0.10 + i * 0.133); var drop = (i % 3) * H * 0.045 + H * 0.02;
          cx.strokeStyle = 'rgba(107,79,42,.55)'; cx.lineWidth = 2.5;
          cx.beginPath(); cx.moveTo(x, topY0); cx.lineTo(x, topY0 + drop + H * 0.055); cx.stroke();
          bauble(cx, x, topY0 + drop + H * 0.055 + W * 0.052, W * 0.050, cols[i]);
        }
        for (i = 0; i < 16; i++) { x = R() * W; y = H * 0.30 + R() * H * 0.36; sparkle(cx, x, y, 5 + R() * 8, '#c9a227', 0.35 + R() * 0.3); }
        tree(cx, W * 0.5, artY + artS * 0.60, artS * 0.52, '#1e7a46', '#14532d', '#c9a227');
        drawTexts(cx, W, yG, yW, yF, { greetSize: W * 0.10, greetWeight: '700', greetFont: SERIF, greetColor: '#b01218', textColor: '#6b4f2a', wishSize: W * 0.042, fromSize: W * 0.040, textFont: SANS, shadow: false });
      }
      else if (tpl === 'santa') {
        var g5 = cx.createLinearGradient(0, 0, 0, H); g5.addColorStop(0, '#c1272d'); g5.addColorStop(1, '#9c1620');
        cx.fillStyle = g5; cx.fillRect(0, 0, W, H);
        for (i = 0; i < 60; i++) { x = R() * W; y = R() * H; if (wall && y < H * 0.27) continue; cx.fillStyle = 'rgba(255,255,255,.5)'; cx.beginPath(); cx.arc(x, y, 2 + R() * 3.4, 0, 7); cx.fill(); }
        var fx = W / 2, fy = artY - artS * 0.06, fr = artS * 0.34;
        /* beard */
        var bdG = cx.createLinearGradient(0, fy, 0, fy + fr * 1.7);
        bdG.addColorStop(0, '#ffffff'); bdG.addColorStop(1, '#dde5ee');
        cx.fillStyle = bdG;
        cx.beginPath(); cx.arc(fx, fy + fr * 0.52, fr * 1.02, 0, Math.PI); cx.fill();
        for (i = 0; i < 5; i++) { cx.beginPath(); cx.arc(fx - fr * 0.8 + i * fr * 0.4, fy + fr * 0.95, fr * 0.30, 0, 7); cx.fill(); }
        cx.beginPath(); cx.arc(fx, fy + fr * 1.28, fr * 0.34, 0, 7); cx.fill();
        /* face */
        var fcG = cx.createRadialGradient(fx - fr * 0.3, fy - fr * 0.35, fr * 0.15, fx, fy, fr * 1.05);
        fcG.addColorStop(0, '#ffe9d0'); fcG.addColorStop(0.55, '#ffd9b8'); fcG.addColorStop(1, '#f2c094');
        cx.fillStyle = fcG; cx.beginPath(); cx.arc(fx, fy, fr, 0, 7); cx.fill();
        /* hat */
        var htG = cx.createLinearGradient(0, fy - fr * 1.5, 0, fy - fr * 0.35);
        htG.addColorStop(0, '#f0524f'); htG.addColorStop(0.6, '#d9232e'); htG.addColorStop(1, '#a3121d');
        cx.fillStyle = htG;
        cx.beginPath(); cx.moveTo(fx - fr * 1.05, fy - fr * 0.42);
        cx.quadraticCurveTo(fx - fr * 0.9, fy - fr * 1.5, fx + fr * 0.25, fy - fr * 1.42);
        cx.quadraticCurveTo(fx + fr * 1.05, fy - fr * 1.30, fx + fr * 1.02, fy - fr * 0.55);
        cx.quadraticCurveTo(fx, fy - fr * 0.95, fx - fr * 1.05, fy - fr * 0.42); cx.fill();
        cx.fillStyle = '#ffffff'; cx.beginPath(); cx.arc(fx + fr * 1.06, fy - fr * 0.52, fr * 0.21, 0, 7); cx.fill();
        cx.fillStyle = '#ffffff'; roundRect(cx, fx - fr * 1.12, fy - fr * 0.58, fr * 2.24, fr * 0.34, fr * 0.17); cx.fill();
        /* eyes, nose, cheeks, moustache */
        cx.fillStyle = '#26221f';
        cx.beginPath(); cx.arc(fx - fr * 0.36, fy - fr * 0.05, fr * 0.075, 0, 7); cx.fill();
        cx.beginPath(); cx.arc(fx + fr * 0.36, fy - fr * 0.05, fr * 0.075, 0, 7); cx.fill();
        cx.fillStyle = '#f1948a'; cx.globalAlpha = 0.55;
        cx.beginPath(); cx.arc(fx - fr * 0.62, fy + fr * 0.28, fr * 0.15, 0, 7); cx.fill();
        cx.beginPath(); cx.arc(fx + fr * 0.62, fy + fr * 0.28, fr * 0.15, 0, 7); cx.fill();
        cx.globalAlpha = 1;
        cx.fillStyle = '#e2574c'; cx.beginPath(); cx.ellipse(fx, fy + fr * 0.22, fr * 0.14, fr * 0.11, 0, 0, 7); cx.fill();
        cx.fillStyle = '#ffffff';
        cx.beginPath(); cx.ellipse(fx - fr * 0.24, fy + fr * 0.44, fr * 0.30, fr * 0.13, -0.35, 0, 7); cx.fill();
        cx.beginPath(); cx.ellipse(fx + fr * 0.24, fy + fr * 0.44, fr * 0.30, fr * 0.13, 0.35, 0, 7); cx.fill();
        drawTexts(cx, W, yG, yW, yF, { greetSize: W * 0.105, greetWeight: '800', greetFont: SANS, greetColor: '#ffffff', textColor: '#ffe9c9', wishSize: W * 0.042, fromSize: W * 0.040, textFont: SANS, shadow: true });
      }
      else if (tpl === 'village') {
        var g6 = cx.createLinearGradient(0, 0, 0, H); g6.addColorStop(0, '#141c3f'); g6.addColorStop(0.6, '#2c3a6e'); g6.addColorStop(1, '#46589c');
        cx.fillStyle = g6; cx.fillRect(0, 0, W, H);
        moon(cx, W * 0.78, wall ? H * 0.34 : H * 0.16, W * 0.06, '#f7f3df');
        for (i = 0; i < 70; i++) { x = R() * W; y = R() * H * 0.55; if (wall && y < H * 0.27) continue; sparkle(cx, x, y, 3 + R() * 6, '#ffffff', 0.3 + R() * 0.5); }
        /* hills */
        cx.fillStyle = '#dfe9f7'; cx.beginPath(); cx.ellipse(W * 0.16, artY + artS * 0.78, W * 0.62, artS * 0.52, 0, Math.PI, 0); cx.fill();
        cx.fillStyle = '#f4f8fd'; cx.beginPath(); cx.ellipse(W * 0.88, artY + artS * 0.86, W * 0.66, artS * 0.58, 0, Math.PI, 0); cx.fill();
        var vgG = cx.createLinearGradient(0, artY + artS * 0.72, 0, H);
        vgG.addColorStop(0, '#ffffff'); vgG.addColorStop(1, '#d7e5f6');
        cx.fillStyle = vgG; cx.fillRect(0, artY + artS * 0.72, W, H - (artY + artS * 0.72));
        var hb = artY + artS * 0.74;
        house(cx, W * 0.26, hb, W * 0.20, '#8a5a34', '#5d3a1a', '#ffd76a');
        house(cx, W * 0.55, hb + artS * 0.05, W * 0.26, '#a5713d', '#6e4520', '#ffd76a');
        house(cx, W * 0.83, hb, W * 0.18, '#7c4f2c', '#54341a', '#ffd76a');
        tree(cx, W * 0.115, hb + artS * 0.02, artS * 0.34, '#14532d', '#0d3a20', '#f7d774');
        tree(cx, W * 0.955, hb + artS * 0.03, artS * 0.28, '#14532d', '#0d3a20', '#f7d774');
        for (i = 0; i < 40; i++) { x = R() * W; y = R() * H; if (wall && y < H * 0.27) continue; flake(cx, x, y, 3 + R() * 6, '#ffffff', 0.3 + R() * 0.5); }
        drawTexts(cx, W, yG, yW, yF, { greetSize: W * 0.10, greetWeight: '700', greetFont: SERIF, greetColor: '#16324f', textColor: '#33506e', wishSize: W * 0.042, fromSize: W * 0.040, textFont: SANS, shadow: false });
      }
      else if (tpl === 'minimal') {
        cx.fillStyle = '#fdfcf8'; cx.fillRect(0, 0, W, H);
        cx.strokeStyle = '#c9a227'; cx.lineWidth = 2;
        cx.beginPath(); cx.moveTo(W * 0.30, artY - artS * 0.62); cx.lineTo(W * 0.70, artY - artS * 0.62); cx.stroke();
        /* thin gold line tree */
        cx.save(); cx.strokeStyle = '#b8912a'; cx.lineWidth = 3; cx.lineJoin = 'round';
        var mx = W / 2, mb = artY + artS * 0.42, ms = artS;
        for (i = 0; i < 3; i++) { var w2 = ms * (0.46 - i * 0.10), tY = mb - ms * (0.14 + i * 0.26) - ms * 0.30, bY = mb - ms * (0.14 + i * 0.26) + ms * 0.05; cx.beginPath(); cx.moveTo(mx - w2, bY); cx.lineTo(mx, tY); cx.lineTo(mx + w2, bY); cx.stroke(); }
        cx.beginPath(); cx.moveTo(mx, mb); cx.lineTo(mx, mb + ms * 0.08); cx.stroke();
        star(cx, mx, mb - ms * 1.0, ms * 0.055, '#b8912a');
        cx.restore();
        cx.strokeStyle = '#c9a227'; cx.beginPath(); cx.moveTo(W * 0.30, artY + artS * 0.66); cx.lineTo(W * 0.70, artY + artS * 0.66); cx.stroke();
        var gTxt = (state.greet.trim() || famGreet()).toUpperCase();
        cx.save(); cx.textAlign = 'center'; cx.textBaseline = 'middle';
        var fs7 = fitFont(cx, gTxt, W * 0.86, W * 0.072, '600', SERIF);
        try { cx.letterSpacing = '6px'; } catch (e) {}
        cx.fillStyle = '#2b2b2b'; cx.font = '600 ' + fs7 + 'px ' + SERIF;
        cx.fillText(gTxt, W / 2, yG);
        try { cx.letterSpacing = '0px'; } catch (e) {}
        cx.restore();
        drawTexts(cx, W, -9999, yW, yF, { greetSize: 1, greetWeight: '700', greetFont: SERIF, greetColor: 'rgba(0,0,0,0)', textColor: '#7a7261', wishSize: W * 0.040, fromSize: W * 0.038, textFont: SANS, shadow: false });
      }
      else if (tpl === 'wreath') {
        var g8 = cx.createLinearGradient(0, 0, 0, H); g8.addColorStop(0, '#0f4030'); g8.addColorStop(1, '#082a1f');
        cx.fillStyle = g8; cx.fillRect(0, 0, W, H);
        for (i = 0; i < 20; i++) { x = R() * W; y = (wall ? H * 0.28 : H * 0.04) + R() * H * 0.55; sparkle(cx, x, y, 4 + R() * 7, '#f7d774', 0.22 + R() * 0.3); }
        wreath(cx, W / 2, artY - artS * 0.02, artS * 0.40, '#1e7a46', '#e63946', '#e9c883');
        glowC(cx, W / 2, artY - artS * 0.02, artS * 0.30, '247,215,116', 0.30);
        star(cx, W / 2, artY - artS * 0.02, artS * 0.085, '#e9c883');
        candle(cx, W * 0.16, artY + artS * 0.46, artS * 0.34, true);
        candle(cx, W * 0.84, artY + artS * 0.46, artS * 0.34, true);
        candle(cx, W * 0.27, artY + artS * 0.50, artS * 0.24, true);
        candle(cx, W * 0.73, artY + artS * 0.50, artS * 0.24, true);
        drawTexts(cx, W, yG, yW, yF, { greetSize: W * 0.10, greetWeight: '700', greetFont: SERIF, greetColor: '#f7e7bb', gold: true, textColor: '#f3ead2', wishSize: W * 0.042, fromSize: W * 0.040, textFont: SANS, shadow: true });
      }
      else if (tpl === 'bday-balloons') {
        var gb1 = cx.createLinearGradient(0, 0, 0, H); gb1.addColorStop(0, '#2a1650'); gb1.addColorStop(1, '#4b2078');
        cx.fillStyle = gb1; cx.fillRect(0, 0, W, H);
        glowC(cx, W / 2, artY, W * 0.58, '168,102,255', 0.22);
        confetti(cx, R, W, wall ? H * 0.28 : H * 0.04, H * 0.66, 54, ['#ff5d8f', '#ffd166', '#4ecdc4', '#f7f7f7', '#ff8c42']);
        balloon(cx, W * 0.20, artY - artS * 0.10, W * 0.105, '#ff5d8f');
        balloon(cx, W * 0.80, artY - artS * 0.16, W * 0.115, '#4ecdc4');
        balloon(cx, W * 0.50, artY - artS * 0.34, W * 0.085, '#ffd166');
        balloon(cx, W * 0.34, artY + artS * 0.16, W * 0.07, '#ff8c42');
        balloon(cx, W * 0.66, artY + artS * 0.12, W * 0.075, '#c77dff');
        for (i = 0; i < 18; i++) { x = R() * W; y = (wall ? H * 0.28 : H * 0.03) + R() * H * 0.5; sparkle(cx, x, y, 4 + R() * 7, '#ffe9a8', 0.3 + R() * 0.4); }
        drawTexts(cx, W, yG, yW, yF, { greetSize: W * 0.115, greetWeight: '800', greetFont: SANS, greetColor: '#ffffff', textColor: '#f3e8ff', wishSize: W * 0.042, fromSize: W * 0.040, textFont: SANS, shadow: true });
      }
      else if (tpl === 'bday-cake') {
        cx.fillStyle = '#fff7e8'; cx.fillRect(0, 0, W, H);
        cx.strokeStyle = '#e8a2bf'; cx.lineWidth = 4; cx.strokeRect(W * 0.035, H * (tall ? 0.02 : 0.035), W * 0.93, H * (tall ? 0.96 : 0.93));
        corners(cx, W * 0.035 + 9, H * (tall ? 0.02 : 0.035) + 9, W * 0.93 - 18, H * (tall ? 0.96 : 0.93) - 18, W * 0.05, '#e8a2bf', 3);
        confetti(cx, R, W, H * 0.05, H * 0.30, 30, ['#ff5d8f', '#ffd166', '#4ecdc4', '#c77dff']);
        var cb = artY + artS * 0.52, cw = W * 0.54;
        /* plate */
        var plG = cx.createRadialGradient(W / 2, cb, 4, W / 2, cb + artS * 0.03, cw * 0.62);
        plG.addColorStop(0, '#f8eed6'); plG.addColorStop(1, '#d8bf92');
        cx.fillStyle = plG; cx.beginPath(); cx.ellipse(W / 2, cb + artS * 0.03, cw * 0.62, artS * 0.055, 0, 0, 7); cx.fill();
        cx.fillStyle = 'rgba(0,0,0,.10)'; cx.beginPath(); cx.ellipse(W / 2, cb + artS * 0.045, cw * 0.55, artS * 0.035, 0, 0, 7); cx.fill();
        /* tiers */
        var tiersB = [[0.54, 0.30, '#ff8fab'], [0.43, 0.52, '#ffd166'], [0.32, 0.72, '#4ecdc4']];
        for (i = 0; i < 3; i++) {
          var tw3 = W * tiersB[i][0], th3 = artS * 0.20, ty3 = cb - artS * tiersB[i][1];
          var cg2 = cx.createLinearGradient(0, ty3, 0, ty3 + th3);
          cg2.addColorStop(0, lighten(tiersB[i][2], 0.18)); cg2.addColorStop(0.75, tiersB[i][2]); cg2.addColorStop(1, darken(tiersB[i][2], 0.15));
          cx.fillStyle = cg2; roundRect(cx, W / 2 - tw3 / 2, ty3, tw3, th3, 12); cx.fill();
          cx.fillStyle = 'rgba(255,255,255,.85)';
          for (var dI = 0; dI < 7; dI++) { cx.beginPath(); cx.arc(W / 2 - tw3 / 2 + tw3 * (dI + 0.5) / 7, ty3 + 3, artS * 0.028, 0, 7); cx.fill(); }
        }
        candle(cx, W * 0.42, cb - artS * 0.72 + artS * 0.02, artS * 0.17, true);
        candle(cx, W * 0.50, cb - artS * 0.72 + artS * 0.02, artS * 0.20, true);
        candle(cx, W * 0.58, cb - artS * 0.72 + artS * 0.02, artS * 0.17, true);
        drawTexts(cx, W, yG, yW, yF, { greetSize: W * 0.11, greetWeight: '800', greetFont: SANS, greetColor: '#d6336c', textColor: '#7a4a21', wishSize: W * 0.042, fromSize: W * 0.040, textFont: SANS, shadow: false });
      }
      else if (tpl === 'bday-bunting') {
        var gb3 = cx.createLinearGradient(0, 0, 0, H); gb3.addColorStop(0, '#0f766e'); gb3.addColorStop(1, '#134e4a');
        cx.fillStyle = gb3; cx.fillRect(0, 0, W, H);
        bunting(cx, W, wall ? H * 0.285 : H * 0.055, H * 0.075, ['#ff5d8f', '#ffd166', '#4ecdc4', '#f7f7f7', '#ff8c42']);
        confetti(cx, R, W, H * 0.30, H * 0.62, 48, ['#ffd166', '#ff5d8f', '#ffffff', '#4ecdc4']);
        for (i = 0; i < 12; i++) { x = R() * W; y = H * 0.30 + R() * H * 0.3; sparkle(cx, x, y, 5 + R() * 8, '#ffe9a8', 0.35 + R() * 0.4); }
        star(cx, W * 0.16, artY + artS * 0.1, W * 0.028, '#ffd166');
        star(cx, W * 0.84, artY + artS * 0.1, W * 0.028, '#ffd166');
        drawTexts(cx, W, yG, yW, yF, { greetSize: W * 0.115, greetWeight: '800', greetFont: SANS, greetColor: '#ffffff', textColor: '#d9f5ef', wishSize: W * 0.042, fromSize: W * 0.040, textFont: SANS, shadow: true });
      }
      else if (tpl === 'bday-gold') {
        cx.fillStyle = '#0c0a08'; cx.fillRect(0, 0, W, H);
        cx.strokeStyle = 'rgba(201,162,39,.85)'; cx.lineWidth = 2.5; cx.strokeRect(W * 0.045, H * (tall ? 0.025 : 0.04), W * 0.91, H * (tall ? 0.95 : 0.92));
        corners(cx, W * 0.045 + 9, H * (tall ? 0.025 : 0.04) + 9, W * 0.91 - 18, H * (tall ? 0.95 : 0.92) - 18, W * 0.045, '#c9a227', 2.5);
        balloon(cx, W * 0.17, artY - artS * 0.05, W * 0.095, '#c9a227');
        balloon(cx, W * 0.83, artY - artS * 0.05, W * 0.095, '#e9c883');
        balloon(cx, W * 0.50, artY - artS * 0.30, W * 0.075, '#f7d774');
        confetti(cx, R, W, wall ? H * 0.28 : H * 0.05, H * 0.62, 34, ['#e9c883', '#c9a227', '#f7e7bb']);
        drawTexts(cx, W, yG, yW, yF, { greetSize: W * 0.105, greetWeight: '700', greetFont: SERIF, greetColor: '#e9c883', gold: true, textColor: '#d9c48f', wishSize: W * 0.042, fromSize: W * 0.040, textFont: SANS, shadow: false });
      }
      else if (tpl === 'ny-fireworks') {
        var gn1 = cx.createLinearGradient(0, 0, 0, H); gn1.addColorStop(0, '#050914'); gn1.addColorStop(1, '#0d1b3e');
        cx.fillStyle = gn1; cx.fillRect(0, 0, W, H);
        for (i = 0; i < 75; i++) { x = R() * W; y = R() * H * 0.6; if (wall && y < H * 0.27) continue; cx.fillStyle = 'rgba(255,255,255,.65)'; cx.beginPath(); cx.arc(x, y, 1.6 + R() * 2, 0, 7); cx.fill(); }
        firework(cx, W * 0.26, artY - artS * 0.18, W * 0.155, '#ffd166', R);
        firework(cx, W * 0.74, artY - artS * 0.26, W * 0.135, '#7dd3fc', R);
        firework(cx, W * 0.52, artY + artS * 0.16, W * 0.10, '#f0abfc', R);
        drawTexts(cx, W, yG, yW, yF, { greetSize: W * 0.105, greetWeight: '700', greetFont: SERIF, greetColor: '#ffffff', textColor: '#c7d6f5', wishSize: W * 0.042, fromSize: W * 0.040, textFont: SANS, shadow: true });
      }
      else if (tpl === 'ny-gold') {
        cx.fillStyle = '#0a0a0c'; cx.fillRect(0, 0, W, H);
        cx.strokeStyle = 'rgba(201,162,39,.9)'; cx.lineWidth = 2.5; cx.strokeRect(W * 0.045, H * (tall ? 0.025 : 0.04), W * 0.91, H * (tall ? 0.95 : 0.92));
        corners(cx, W * 0.045 + 9, H * (tall ? 0.025 : 0.04) + 9, W * 0.91 - 18, H * (tall ? 0.95 : 0.92) - 18, W * 0.045, '#c9a227', 2.5);
        firework(cx, W * 0.5, artY - artS * 0.12, W * 0.17, '#e9c883', R);
        for (i = 0; i < 30; i++) { x = R() * W; y = (wall ? H * 0.28 : H * 0.05) + R() * H * 0.55; sparkle(cx, x, y, 4 + R() * 9, '#f7d774', 0.3 + R() * 0.5); }
        confetti(cx, R, W, H * 0.55, H * 0.68, 18, ['#e9c883', '#c9a227']);
        drawTexts(cx, W, yG, yW, yF, { greetSize: W * 0.105, greetWeight: '700', greetFont: SERIF, greetColor: '#e9c883', gold: true, textColor: '#d9c48f', wishSize: W * 0.042, fromSize: W * 0.040, textFont: SANS, shadow: false });
      }
      else if (tpl === 'ny-midnight') {
        var gn3 = cx.createLinearGradient(0, 0, 0, H); gn3.addColorStop(0, '#0b1030'); gn3.addColorStop(1, '#1d2a5e');
        cx.fillStyle = gn3; cx.fillRect(0, 0, W, H);
        moon(cx, W * 0.80, wall ? H * 0.33 : H * 0.14, W * 0.05, '#f4f6fb');
        for (i = 0; i < 70; i++) { x = R() * W; y = R() * H * 0.5; if (wall && y < H * 0.27) continue; cx.fillStyle = 'rgba(255,255,255,.6)'; cx.beginPath(); cx.arc(x, y, 1.5 + R() * 2, 0, 7); cx.fill(); }
        firework(cx, W * 0.22, artY - artS * 0.22, W * 0.09, '#ffd166', R);
        /* skyline silhouette along the bottom of the art zone */
        var skyB = artY + artS * 0.52; cx.fillStyle = '#060a1c';
        var bx = 0;
        while (bx < W) { var bw = W * (0.06 + R() * 0.07), bh = artS * (0.18 + R() * 0.3); cx.fillRect(bx, skyB - bh, bw, bh + H * 0.02); bx += bw + W * 0.012; }
        cx.fillStyle = 'rgba(255,209,102,.85)';
        cx.shadowColor = 'rgba(255,209,102,.9)'; cx.shadowBlur = 6;
        for (i = 0; i < 42; i++) { cx.fillRect(R() * W, skyB - artS * 0.34 + R() * artS * 0.3, 4, 5); }
        cx.shadowBlur = 0;
        drawTexts(cx, W, yG, yW, yF, { greetSize: W * 0.105, greetWeight: '700', greetFont: SERIF, greetColor: '#dbeafe', textColor: '#b9cdf3', wishSize: W * 0.042, fromSize: W * 0.040, textFont: SANS, shadow: true });
      }
      else if (tpl === 'ny-bubbles') {
        cx.fillStyle = '#fdf6e9'; cx.fillRect(0, 0, W, H);
        cx.strokeStyle = '#c9a227'; cx.lineWidth = 3; cx.strokeRect(W * 0.035, H * (tall ? 0.02 : 0.035), W * 0.93, H * (tall ? 0.96 : 0.93));
        corners(cx, W * 0.035 + 9, H * (tall ? 0.02 : 0.035) + 9, W * 0.93 - 18, H * (tall ? 0.96 : 0.93) - 18, W * 0.05, '#c9a227', 3);
        for (i = 0; i < 26; i++) {
          x = R() * W; y = (wall ? H * 0.28 : H * 0.05) + R() * H * 0.55; var br = 6 + R() * 20;
          var bbG = cx.createRadialGradient(x - br * 0.3, y - br * 0.35, br * 0.1, x, y, br);
          bbG.addColorStop(0, 'rgba(255,255,255,.55)'); bbG.addColorStop(0.5, 'rgba(255,244,214,.12)'); bbG.addColorStop(1, 'rgba(201,162,39,.12)');
          cx.fillStyle = bbG; cx.beginPath(); cx.arc(x, y, br, 0, 7); cx.fill();
          cx.strokeStyle = 'rgba(160,124,32,.6)'; cx.lineWidth = 2;
          cx.beginPath(); cx.arc(x, y, br, 0, 7); cx.stroke();
          cx.fillStyle = 'rgba(255,255,255,.85)'; cx.beginPath(); cx.arc(x - br * 0.3, y - br * 0.3, br * 0.18, 0, 7); cx.fill();
        }
        confetti(cx, R, W, H * 0.06, H * 0.4, 22, ['#c9a227', '#b01218', '#e9c883']);
        firework(cx, W * 0.5, artY - artS * 0.1, W * 0.11, '#c9a227', R);
        drawTexts(cx, W, yG, yW, yF, { greetSize: W * 0.105, greetWeight: '700', greetFont: SERIF, greetColor: '#8a6d1f', textColor: '#6b5a2a', wishSize: W * 0.042, fromSize: W * 0.040, textFont: SANS, shadow: false });
      }
      else if (tpl === 'eid-night') {
        var ge1 = cx.createLinearGradient(0, 0, 0, H); ge1.addColorStop(0, '#06231f'); ge1.addColorStop(1, '#0b3d33');
        cx.fillStyle = ge1; cx.fillRect(0, 0, W, H);
        cx.strokeStyle = 'rgba(201,162,39,.8)'; cx.lineWidth = 2.5; cx.strokeRect(W * 0.045, H * (tall ? 0.025 : 0.04), W * 0.91, H * (tall ? 0.95 : 0.92));
        corners(cx, W * 0.045 + 9, H * (tall ? 0.025 : 0.04) + 9, W * 0.91 - 18, H * (tall ? 0.95 : 0.92) - 18, W * 0.045, '#c9a227', 2.5);
        for (i = 0; i < 56; i++) { x = R() * W; y = (wall ? H * 0.28 : H * 0.04) + R() * H * 0.5; sparkle(cx, x, y, 3 + R() * 6, '#f7e7bb', 0.25 + R() * 0.45); }
        moon(cx, W / 2, artY - artS * 0.26, W * 0.062, '#f7d774');
        star(cx, W / 2 + W * 0.085, artY - artS * 0.40, W * 0.020, '#f7d774');
        lantern(cx, W * 0.17, (wall ? H * 0.285 : H * 0.06), artS * 0.34, '#e9c883');
        lantern(cx, W * 0.83, (wall ? H * 0.285 : H * 0.06), artS * 0.34, '#e9c883');
        lantern(cx, W * 0.315, (wall ? H * 0.285 : H * 0.06), artS * 0.24, '#e9c883');
        lantern(cx, W * 0.685, (wall ? H * 0.285 : H * 0.06), artS * 0.24, '#e9c883');
        drawTexts(cx, W, yG, yW, yF, { greetSize: W * 0.105, greetWeight: '700', greetFont: SERIF, greetColor: '#f7e7bb', gold: true, textColor: '#e6f2ec', wishSize: W * 0.042, fromSize: W * 0.040, textFont: SANS, shadow: true });
      }
      else if (tpl === 'eid-geo') {
        cx.fillStyle = '#0e4d3c'; cx.fillRect(0, 0, W, H);
        var gs = W * 0.16;
        for (var gy = 0; gy < H / gs + 1; gy++) for (var gx = 0; gx < W / gs + 1; gx++) {
          geoStar(cx, gx * gs + (gy % 2 ? gs * 0.5 : 0), gy * gs, gs * 0.30, '#e9c883', 0.13);
        }
        cx.strokeStyle = '#e9c883'; cx.lineWidth = 3; cx.strokeRect(W * 0.04, H * (tall ? 0.022 : 0.035), W * 0.92, H * (tall ? 0.956 : 0.93));
        corners(cx, W * 0.04 + 9, H * (tall ? 0.022 : 0.035) + 9, W * 0.92 - 18, H * (tall ? 0.956 : 0.93) - 18, W * 0.05, '#e9c883', 3);
        cx.save();
        glowC(cx, W / 2, artY, artS * 0.66, '233,200,131', 0.20);
        cx.beginPath(); cx.arc(W / 2, artY, artS * 0.46, 0, 7); cx.fillStyle = 'rgba(4,32,25,.55)'; cx.fill();
        cx.strokeStyle = '#e9c883'; cx.lineWidth = 3; cx.stroke();
        cx.beginPath(); cx.arc(W / 2, artY, artS * 0.38, 0, 7); cx.lineWidth = 1.6; cx.stroke();
        geoStar(cx, W / 2, artY, artS * 0.30, '#e9c883', 0.9);
        geoStar(cx, W / 2, artY, artS * 0.17, '#0e4d3c', 1);
        moon(cx, W / 2, artY, W * 0.035, '#f7d774');
        cx.restore();
        drawTexts(cx, W, yG, yW, yF, { greetSize: W * 0.105, greetWeight: '700', greetFont: SERIF, greetColor: '#ffe9a8', gold: true, textColor: '#eaf5ee', wishSize: W * 0.042, fromSize: W * 0.040, textFont: SANS, shadow: true });
      }
      else if (tpl === 'diwali-diyas') {
        var gd1 = cx.createLinearGradient(0, 0, 0, H); gd1.addColorStop(0, '#2b0a12'); gd1.addColorStop(1, '#4a0e18');
        cx.fillStyle = gd1; cx.fillRect(0, 0, W, H);
        for (i = 0; i < 38; i++) { x = R() * W; y = (wall ? H * 0.28 : H * 0.04) + R() * H * 0.5; sparkle(cx, x, y, 3 + R() * 7, '#ffd76a', 0.25 + R() * 0.45); }
        var db = artY + artS * 0.42;
        diya(cx, W * 0.5, db, W * 0.34, '#c1440e');
        diya(cx, W * 0.185, db + artS * 0.05, W * 0.22, '#a83208');
        diya(cx, W * 0.815, db + artS * 0.05, W * 0.22, '#a83208');
        diya(cx, W * 0.335, db - artS * 0.30, W * 0.15, '#8f2a06');
        diya(cx, W * 0.665, db - artS * 0.30, W * 0.15, '#8f2a06');
        drawTexts(cx, W, yG, yW, yF, { greetSize: W * 0.105, greetWeight: '700', greetFont: SERIF, greetColor: '#ffd76a', gold: true, textColor: '#ffe9c9', wishSize: W * 0.042, fromSize: W * 0.040, textFont: SANS, shadow: true });
      }
      else if (tpl === 'diwali-rangoli') {
        cx.fillStyle = '#1d0b2e'; cx.fillRect(0, 0, W, H);
        var rcx = W / 2, rcy = artY, rr = artS * 0.44, ri;
        var ringCols = ['#ff8c42', '#ffd166', '#ff5d8f', '#4ecdc4'];
        cx.save();
        for (ri = 0; ri < 12; ri++) { var ra = ri / 12 * Math.PI * 2, pc9 = ringCols[ri % 4], px9 = rcx + Math.cos(ra) * rr * 0.82, py9 = rcy + Math.sin(ra) * rr * 0.82;
          var rg9 = cx.createRadialGradient(px9, py9, 1, px9, py9, rr * 0.17);
          rg9.addColorStop(0, lighten(pc9, 0.30)); rg9.addColorStop(1, darken(pc9, 0.18));
          cx.fillStyle = rg9; cx.beginPath(); cx.ellipse(px9, py9, rr * 0.16, rr * 0.075, ra, 0, 7); cx.fill(); }
        cx.strokeStyle = '#ffd166'; cx.shadowColor = 'rgba(255,209,102,.55)'; cx.shadowBlur = 8;
        cx.lineWidth = 3; cx.beginPath(); cx.arc(rcx, rcy, rr * 0.62, 0, 7); cx.stroke();
        cx.lineWidth = 1.6; cx.beginPath(); cx.arc(rcx, rcy, rr * 0.52, 0, 7); cx.stroke();
        cx.shadowBlur = 0;
        for (ri = 0; ri < 16; ri++) { var ra2 = ri / 16 * Math.PI * 2; cx.fillStyle = '#ffd166'; cx.beginPath(); cx.arc(rcx + Math.cos(ra2) * rr * 0.40, rcy + Math.sin(ra2) * rr * 0.40, rr * 0.035, 0, 7); cx.fill(); }
        cx.restore();
        diya(cx, W * 0.5, rcy + rr * 0.10, W * 0.20, '#c1440e');
        diya(cx, W * 0.13, artY + artS * 0.44, W * 0.16, '#a83208');
        diya(cx, W * 0.87, artY + artS * 0.44, W * 0.16, '#a83208');
        for (i = 0; i < 16; i++) { x = R() * W; y = (wall ? H * 0.28 : H * 0.03) + R() * H * 0.45; sparkle(cx, x, y, 3 + R() * 6, '#ffd76a', 0.25 + R() * 0.4); }
        drawTexts(cx, W, yG, yW, yF, { greetSize: W * 0.105, greetWeight: '700', greetFont: SERIF, greetColor: '#ffd76a', gold: true, textColor: '#f3e2ff', wishSize: W * 0.042, fromSize: W * 0.040, textFont: SANS, shadow: true });
      }
      else if (tpl === 'gen-floral') {
        cx.fillStyle = '#fdf8ef'; cx.fillRect(0, 0, W, H);
        cx.strokeStyle = '#c9a227'; cx.lineWidth = 2.5; cx.strokeRect(W * 0.04, H * (tall ? 0.022 : 0.035), W * 0.92, H * (tall ? 0.956 : 0.93));
        corners(cx, W * 0.04 + 9, H * (tall ? 0.022 : 0.035) + 9, W * 0.92 - 18, H * (tall ? 0.956 : 0.93) - 18, W * 0.05, '#c9a227', 2.5);
        var fc = [[0.10, 0.10], [0.90, 0.10], [0.10, 0.90], [0.90, 0.90]];
        var fTop = wall ? 0.30 : 0.10;
        fc.forEach(function (p, ix) {
          var fy2 = (ix < 2 ? fTop : 0.90) * (tall ? H : H);
          flower(cx, W * p[0], fy2, W * 0.045, '#e8a2bf', '#c9a227');
          flower(cx, W * (p[0] + (p[0] < 0.5 ? 0.085 : -0.085)), fy2 + (ix < 2 ? H * 0.035 : -H * 0.035), W * 0.030, '#a8d5a2', '#c9a227');
        });
        flower(cx, W / 2, artY - artS * 0.05, W * 0.075, '#e8a2bf', '#c9a227');
        flower(cx, W * 0.36, artY + artS * 0.16, W * 0.045, '#f6c453', '#b01218');
        flower(cx, W * 0.64, artY + artS * 0.16, W * 0.045, '#a8d5a2', '#1e7a46');
        for (i = 0; i < 12; i++) { x = R() * W; y = H * 0.2 + R() * H * 0.4; sparkle(cx, x, y, 4 + R() * 6, '#c9a227', 0.3 + R() * 0.3); }
        drawTexts(cx, W, yG, yW, yF, { greetSize: W * 0.105, greetWeight: '700', greetFont: SERIF, greetColor: '#7b2d5b', textColor: '#6d5c4d', wishSize: W * 0.042, fromSize: W * 0.040, textFont: SANS, shadow: false });
      }
      else { /* gen-party and any fallback */
        var gg2 = cx.createLinearGradient(0, 0, 0, H); gg2.addColorStop(0, '#3b0764'); gg2.addColorStop(1, '#7e22ce');
        cx.fillStyle = gg2; cx.fillRect(0, 0, W, H);
        glowC(cx, W / 2, artY, W * 0.58, '190,80,255', 0.22);
        confetti(cx, R, W, wall ? H * 0.28 : H * 0.03, H * 0.64, 60, ['#ffd166', '#ff5d8f', '#4ecdc4', '#ffffff', '#ff8c42']);
        balloon(cx, W * 0.14, artY + artS * 0.05, W * 0.075, '#ff5d8f');
        balloon(cx, W * 0.86, artY + artS * 0.05, W * 0.075, '#4ecdc4');
        for (i = 0; i < 18; i++) { x = R() * W; y = (wall ? H * 0.28 : H * 0.03) + R() * H * 0.5; sparkle(cx, x, y, 4 + R() * 7, '#ffe9a8', 0.3 + R() * 0.4); }
        drawTexts(cx, W, yG, yW, yF, { greetSize: W * 0.11, greetWeight: '800', greetFont: SANS, greetColor: '#ffffff', textColor: '#f3e8ff', wishSize: W * 0.042, fromSize: W * 0.040, textFont: SANS, shadow: true });
      }
      finish(cx, W, H, tpl, wall);
      if (state.photoImg) drawPhoto(cx, W, H);
      var vctx = cv.getContext('2d');
      vctx.imageSmoothingEnabled = true; vctx.imageSmoothingQuality = 'high';
      vctx.drawImage(oc, 0, 0, W, H);
    }
    function drawPhoto(cx, W, H) {
      var img = state.photoImg; if (!img) return;
      var wall = state.size === 'wallpaper', tall = H > W;
      var r, cy;
      if (!tall) { r = W * 0.105; cy = H * 0.63; }
      else if (wall) { r = W * 0.125; cy = H * 0.685; }
      else { r = W * 0.125; cy = H * 0.585; }
      var px = W / 2;
      cx.save();
      cx.beginPath(); cx.arc(px, cy + r * 0.05, r + 5, 0, 7); cx.fillStyle = 'rgba(0,0,0,.28)'; cx.fill();
      cx.beginPath(); cx.arc(px, cy, r, 0, 7); cx.clip();
      var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
      var s = Math.max((2 * r) / iw, (2 * r) / ih), dw = iw * s, dh = ih * s;
      cx.drawImage(img, px - dw / 2, cy - dh / 2, dw, dh);
      cx.restore();
      cx.save();
      cx.beginPath(); cx.arc(px, cy, r + 3, 0, 7); cx.strokeStyle = '#e9c883'; cx.lineWidth = Math.max(4, W * 0.007); cx.stroke();
      cx.beginPath(); cx.arc(px, cy, r + 4 + Math.max(5, W * 0.009), 0, 7); cx.strokeStyle = 'rgba(233,200,131,.45)'; cx.lineWidth = 2; cx.stroke();
      cx.restore();
    }
    function roundRect(cx, x, y, w, h2, r) {
      cx.beginPath();
      cx.moveTo(x + r, y); cx.lineTo(x + w - r, y); cx.quadraticCurveTo(x + w, y, x + w, y + r);
      cx.lineTo(x + w, y + h2 - r); cx.quadraticCurveTo(x + w, y + h2, x + w - r, y + h2);
      cx.lineTo(x + r, y + h2); cx.quadraticCurveTo(x, y + h2, x, y + h2 - r);
      cx.lineTo(x, y + r); cx.quadraticCurveTo(x, y, x + r, y); cx.closePath();
    }

    /* ---------- Prompt-led occasion detection ---------- */
    function detectPoster(text) {
      var raw = (text || '').trim();
      var t = ' ' + raw.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ') + ' ';
      function has() { for (var i = 0; i < arguments.length; i++) { if (t.indexOf(arguments[i]) >= 0) return true; } return false; }
      /* clear occasion keywords only — never guess a religion */
      if (has(' christmas ', ' xmas ', ' santa ', ' noel ', ' merry christmas ')) return { fam: 'christmas' };
      if (has(' eid ', ' ramadan ', ' ramzan ', ' iftar ', ' bakrid ', ' milad ', ' eid mubarak ', ' eid al ')) return { fam: 'eid' };
      if (has(' diwali ', ' deepavali ', ' deepawali ', ' festival of lights ')) return { fam: 'diwali' };
      if (has(' new year ', ' newyear ', ' happy new year ')) return { fam: 'newyear' };
      if (has(' birthday ', ' bday ', ' born day ', ' birthday wishes ')) return { fam: 'birthday' };
      if (has(' anniversary ')) return { fam: 'generic', greet: 'Happy Anniversary' };
      if (has(' wedding ', ' marriage ')) return { fam: 'generic', greet: 'Happy Wedding' };
      if (has(' engagement ')) return { fam: 'generic', greet: 'Congratulations' };
      if (has(' pongal ')) return { fam: 'generic', greet: 'Happy Pongal' };
      if (has(' onam ')) return { fam: 'generic', greet: 'Happy Onam' };
      if (has(' congratulations ', ' congrats ', ' well done ', ' good luck ', ' best wishes ', ' thank you ', ' welcome ', ' farewell ', ' get well ')) return { fam: 'generic', greet: 'Congratulations' };
      return null;
    }

    /* ---------- UI ---------- */
    var promptIn = txt({ maxlength: '90', placeholder: 'Christmas wishes for my team · Birthday for my daughter · Eid Mubarak · Happy New Year…' });
    promptIn.style.fontSize = '17px';
    var promptBtn = btn('✨ Create my poster', function () { applyPrompt(true); });
    promptBtn.type = 'button';
    function applyPrompt(loud) {
      var raw = promptIn.value.trim();
      if (!raw) { if (loud) out.textContent = 'Type what your poster is for — for example "Birthday for my daughter" — then tap Create my poster.'; return; }
      var d = detectPoster(raw);
      if (d) {
        state.fam = d.fam;
        state.greet = d.greet || famObj().greet;
        gIn.value = state.greet;
        wIn.placeholder = famObj().wishPh;
        state.tpl = famObj().tpls[0].id;
        buildTplRow(); markFam(); markTpl(); render();
        out.textContent = 'Showing ' + famObj().name + ' designs first, with the greeting set to "' + state.greet + '". Every word below is editable — make it yours.';
      } else {
        state.fam = 'generic';
        state.greet = raw.length > 60 ? raw.slice(0, 60) : raw;
        gIn.value = state.greet;
        wIn.placeholder = famObj().wishPh;
        state.tpl = famObj().tpls[0].id;
        buildTplRow(); markFam(); markTpl(); render();
        out.textContent = 'No set occasion matched, so here are celebration designs with your own words as the greeting. You can also pick any occasion below.';
      }
    }
    promptIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); applyPrompt(true); } });
    promptIn.addEventListener('input', function () {
      var d = detectPoster(promptIn.value);
      if (d && d.fam !== state.fam) applyPrompt(false);
    });

    var famRow = h('div', { 'class': 'row', style: 'flex-wrap:wrap;gap:8px' });
    var famBtns = {};
    FAMS.forEach(function (fm) {
      var b = btn(fm.name, function () {
        state.fam = fm.id; state.tpl = fm.tpls[0].id;
        state.greet = fm.greet; gIn.value = fm.greet; wIn.placeholder = fm.wishPh;
        buildTplRow(); markFam(); markTpl(); render();
      });
      b.type = 'button'; b.style.flex = '1 1 28%';
      famBtns[fm.id] = b; famRow.appendChild(b);
    });
    function markFam() {
      FAMS.forEach(function (fm) {
        var b = famBtns[fm.id], on = state.fam === fm.id;
        b.style.background = on ? 'linear-gradient(180deg,#f7e7bb,#cfa14f)' : '#1a2030';
        b.style.color = on ? '#171106' : '#e8e4da';
        b.style.border = on ? '' : '1px solid #3a4358';
      });
    }
    var tplRow = h('div', { 'class': 'row', style: 'flex-wrap:wrap;gap:8px' });
    var tplBtns = {};
    function buildTplRow() {
      tplRow.innerHTML = ''; tplBtns = {};
      famObj().tpls.forEach(function (tp) {
        var b = btn(tp.name, function () { state.tpl = tp.id; markTpl(); render(); });
        b.type = 'button';
        b.style.flex = '1 1 40%';
        tplBtns[tp.id] = b; tplRow.appendChild(b);
      });
    }
    function markTpl() {
      famObj().tpls.forEach(function (tp) {
        var b = tplBtns[tp.id]; if (!b) return;
        var on = state.tpl === tp.id;
        b.style.background = on ? 'linear-gradient(180deg,#f7e7bb,#cfa14f)' : '#1a2030';
        b.style.color = on ? '#171106' : '#e8e4da';
        b.style.border = on ? '' : '1px solid #3a4358';
      });
    }
    var sizeRow = h('div', { 'class': 'row', style: 'flex-wrap:wrap;gap:8px' });
    var sizeBtns = {};
    [['post', 'Post · 1080×1080'], ['story', 'Story · 1080×1920'], ['wallpaper', 'Story / Wallpaper · 1080×1920']].forEach(function (pr) {
      var b = btn(pr[1], function () { state.size = pr[0]; markSize(); render(); });
      b.type = 'button'; b.style.flex = '1 1 30%';
      sizeBtns[pr[0]] = b; sizeRow.appendChild(b);
    });
    function markSize() {
      Object.keys(sizeBtns).forEach(function (k) {
        var b = sizeBtns[k], on = state.size === k;
        b.style.background = on ? 'linear-gradient(180deg,#f7e7bb,#cfa14f)' : '#1a2030';
        b.style.color = on ? '#171106' : '#e8e4da';
        b.style.border = on ? '' : '1px solid #3a4358';
      });
    }
    var gIn = txt({ value: 'Merry Christmas', maxlength: '60', placeholder: 'Greeting line' });
    var wIn = txt({ maxlength: '110', placeholder: 'Wishing you joy, health and happiness this Christmas' });
    var fIn = txt({ maxlength: '48', placeholder: 'Your name (optional)' });
    [gIn, wIn, fIn].forEach(function (inp, ix) {
      inp.addEventListener('input', function () {
        if (ix === 0) state.greet = inp.value; else if (ix === 1) state.wish = inp.value; else state.from = inp.value;
        render();
      });
    });
    var pIn = h('input', { type: 'file', accept: 'image/*' });
    pIn.style.display = 'none';
    var pBtn = btn('📷 Add your photo', function () { pIn.click(); });
    pBtn.type = 'button';
    var pRm = btn('Remove photo', function () { state.photoImg = null; pIn.value = ''; pRm.style.display = 'none'; pBtn.textContent = '📷 Add your photo'; render(); out.textContent = 'Photo removed — the poster is back to the artwork-only design.'; });
    pRm.type = 'button'; pRm.style.display = 'none';
    pIn.addEventListener('change', function () {
      var f = pIn.files && pIn.files[0]; if (!f) return;
      var url = URL.createObjectURL(f), im = new Image();
      im.onload = function () { state.photoImg = im; pRm.style.display = ''; pBtn.textContent = '📷 Change photo'; render(); out.textContent = 'Photo added — it is placed on the poster right here on your device and is never uploaded.'; };
      im.onerror = function () { URL.revokeObjectURL(url); out.textContent = 'That file could not be read as an image — please pick a JPG or PNG photo.'; };
      im.src = url;
    });
    var pRow = h('div', { 'class': 'row', style: 'flex-wrap:wrap;gap:8px' });
    pRow.appendChild(pBtn); pRow.appendChild(pRm); pRow.appendChild(pIn);
    box.appendChild(h('p', { style: 'margin:2px 0 8px;color:#9aa7ba;font-size:14.5px' }, 'Tell us what your poster is for, pick a design, add your photo if you like, type your words, and download a finished poster. Everything happens in your browser — your photo stays on your device and nothing is uploaded.'));
    box.appendChild(h('h3', { style: 'margin:10px 0 6px' }, 'What is your poster for?'));
    var pr1 = h('div', { 'class': 'row' }); pr1.appendChild(field('Your occasion', promptIn)); box.appendChild(pr1);
    var pr2 = h('div', { 'class': 'row' }); pr2.appendChild(promptBtn); box.appendChild(pr2);
    box.appendChild(h('h3', { style: 'margin:14px 0 6px' }, '1 · Choose an occasion'));
    box.appendChild(famRow);
    box.appendChild(h('h3', { style: 'margin:14px 0 6px' }, '2 · Choose a design'));
    box.appendChild(tplRow);
    box.appendChild(h('h3', { style: 'margin:14px 0 6px' }, '3 · Choose a size'));
    box.appendChild(sizeRow);
    box.appendChild(h('h3', { style: 'margin:14px 0 6px' }, '4 · Add your photo (optional)'));
    box.appendChild(pRow);
    box.appendChild(h('p', { style: 'margin:2px 0 4px;color:#9aa7ba;font-size:14.5px' }, 'Your photo stays on your device — it is placed on the poster in your browser and never uploaded.'));
    box.appendChild(h('h3', { style: 'margin:14px 0 6px' }, '5 · Your words'));
    var r1 = h('div', { 'class': 'row' }); r1.appendChild(field('Greeting', gIn)); box.appendChild(r1);
    var r2 = h('div', { 'class': 'row' }); r2.appendChild(field('Wishes / message (optional)', wIn)); box.appendChild(r2);
    var r3 = h('div', { 'class': 'row' }); r3.appendChild(field('From (optional)', fIn)); box.appendChild(r3);
    box.appendChild(cv);
    box.appendChild(btn('⬇ Download PNG', function () {
      render();
      var dim = SIZES[state.size];
      download(cv.toDataURL('image/png'), 'poster-' + state.tpl + '-' + dim[0] + 'x' + dim[1] + '.png');
      out.textContent = 'Poster saved: ' + dim[0] + ' × ' + dim[1] + ' px PNG. Share it anywhere — WhatsApp, Instagram or as your phone wallpaper.';
    }));
    buildTplRow(); markFam(); markTpl(); markSize(); render();
    out.textContent = 'Start with the prompt: tell us the occasion and the right designs and greeting appear. Your poster updates live as you type.';
  }

  function tPlaceholder(box) {
    var out = res(box);
    var wIn = num({ value: 800, min: 1, max: 4000 }), hIn = num({ value: 450, min: 1, max: 4000 });
    var bg = h('input', { type: 'color', value: '#3a6ea5' }), fg = h('input', { type: 'color', value: '#ffffff' });
    var label = txt({ placeholder: 'Text (leave blank to show the size)' });
    var cv = h('canvas', { style: 'max-width:100%;border-radius:12px;margin-top:10px' });
    function clamp(v) { v = parseInt(v, 10); if (isNaN(v)) v = 100; return Math.max(1, Math.min(4000, v)); }
    function render() {
      var w = clamp(wIn.value), hh = clamp(hIn.value);
      cv.width = w; cv.height = hh;
      var cx = cv.getContext('2d');
      cx.fillStyle = bg.value; cx.fillRect(0, 0, w, hh);
      cx.strokeStyle = fg.value; cx.globalAlpha = 0.35; cx.lineWidth = Math.max(2, Math.min(w, hh) / 60);
      cx.strokeRect(cx.lineWidth, cx.lineWidth, w - 2 * cx.lineWidth, hh - 2 * cx.lineWidth);
      cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(w, hh); cx.moveTo(w, 0); cx.lineTo(0, hh); cx.stroke();
      cx.globalAlpha = 1; cx.fillStyle = fg.value; cx.textAlign = 'center'; cx.textBaseline = 'middle';
      var t = label.value.trim() || (w + ' × ' + hh);
      var fs = Math.max(10, Math.min(w, hh) / 6);
      cx.font = '700 ' + fs + 'px Arial, sans-serif';
      while (cx.measureText(t).width > w * 0.88 && fs > 8) { fs -= 2; cx.font = '700 ' + fs + 'px Arial, sans-serif'; }
      cx.fillText(t, w / 2, hh / 2);
    }
    [wIn, hIn, label].forEach(function (i) { i.addEventListener('input', render); });
    [bg, fg].forEach(function (i) { i.addEventListener('input', render); });
    var row = h('div', { 'class': 'row' }); row.appendChild(field('Width (px)', wIn)); row.appendChild(field('Height (px)', hIn));
    box.appendChild(row);
    var row2 = h('div', { 'class': 'row' }); row2.appendChild(field('Background', bg)); row2.appendChild(field('Text / lines', fg)); row2.appendChild(field('Text', label));
    box.appendChild(row2);
    box.appendChild(cv);
    box.appendChild(btn('Download PNG', function () {
      render();
      download(cv.toDataURL('image/png'), 'placeholder-' + cv.width + 'x' + cv.height + '.png');
      out.textContent = 'Placeholder saved: ' + cv.width + ' × ' + cv.height + ' px PNG.';
    }));
    render();
    out.textContent = 'Design your placeholder, then download it as a PNG at full size.';
  }

  function tImgBase64(box) {
    var out = res(box);
    var file = h('input', { type: 'file', accept: 'image/*' });
    var ta = area(6); ta.readOnly = true; ta.placeholder = 'The data URI appears here…';
    var img = h('img', { style: 'max-width:100%;max-height:200px;border-radius:12px;display:none;margin-top:10px' });
    var lastMime = '';
    file.addEventListener('change', function () {
      var f = file.files[0]; if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        var uri = String(rd.result || '');
        ta.value = uri; lastMime = f.type || '';
        img.src = uri; img.style.display = 'block';
        out.textContent = f.name + ': file ' + TV.fmtBytes(f.size) + ' → data URI ' + TV.fmtBytes(uri.length) + ' (about a third bigger — that is normal for Base64). Paste it into an <img src>, a CSS background, or an email template.';
      };
      rd.readAsDataURL(f);
    });
    box.appendChild(field('Choose an image', file)); box.appendChild(img);
    box.appendChild(field('Data URI (Base64)', ta));
    var brow = h('div');
    brow.appendChild(btn('Copy data URI', function () { if (!ta.value) { out.textContent = 'Choose an image first.'; return; } copyText(ta.value, out, 'Data URI copied — paste it where you need it.'); }));
    brow.appendChild(btn('Download as .txt', function () { if (!ta.value) { out.textContent = 'Choose an image first.'; return; } download(URL.createObjectURL(new Blob([ta.value], { type: 'text/plain' })), 'image-base64.txt'); }));
    box.appendChild(brow);
    out.textContent = 'Your image is converted on your device only — nothing is uploaded.';
  }

  function tDuotone(box) {
    var out = res(box);
    var file = h('input', { type: 'file', accept: 'image/*' });
    var sh = h('input', { type: 'color', value: '#1d3557' }), hi = h('input', { type: 'color', value: '#f4e3b2' });
    var cv = h('canvas', { style: 'max-width:100%;border-radius:12px;margin-top:10px;display:none' });
    var img = new Image(), loaded = false;
    function render() {
      if (!loaded || !img.naturalWidth) return;
      var maxD = 1600, scale = Math.min(1, maxD / Math.max(img.naturalWidth, img.naturalHeight));
      cv.width = Math.max(1, Math.round(img.naturalWidth * scale)); cv.height = Math.max(1, Math.round(img.naturalHeight * scale));
      var cx = cv.getContext('2d');
      cx.drawImage(img, 0, 0, cv.width, cv.height);
      var id;
      try { id = cx.getImageData(0, 0, cv.width, cv.height); } catch (e) { out.textContent = 'That image could not be read.'; return; }
      var d = id.data, s = hexToRgb(sh.value), t2 = hexToRgb(hi.value), i, lum;
      for (i = 0; i < d.length; i += 4) {
        lum = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
        d[i] = s[0] + (t2[0] - s[0]) * lum;
        d[i + 1] = s[1] + (t2[1] - s[1]) * lum;
        d[i + 2] = s[2] + (t2[2] - s[2]) * lum;
      }
      cx.putImageData(id, 0, 0);
      cv.style.display = 'block';
      out.textContent = 'Duotone ready — ' + cv.width + ' × ' + cv.height + ' px. Change the two colours to restyle it, or download the PNG.';
    }
    file.addEventListener('change', function () {
      var f = file.files[0]; if (!f) return;
      if (img.src) URL.revokeObjectURL(img.src);
      loaded = false;
      img.onload = function () { loaded = true; render(); };
      img.src = URL.createObjectURL(f);
    });
    sh.addEventListener('input', render); hi.addEventListener('input', render);
    var row = h('div', { 'class': 'row' }); row.appendChild(field('Shadow colour (dark parts)', sh)); row.appendChild(field('Highlight colour (bright parts)', hi));
    box.appendChild(field('Choose a photo', file)); box.appendChild(row); box.appendChild(cv);
    box.appendChild(btn('Download PNG', function () {
      if (!loaded) { out.textContent = 'Choose a photo first.'; return; }
      render();
      download(cv.toDataURL('image/png'), 'duotone.png');
    }));
    out.textContent = 'Choose a photo — it is restyled on your device only, never uploaded.';
  }

  function tHarmonies(box) {
    var out = res(box);
    var col = h('input', { type: 'color', value: '#d4af37' });
    var hexIn = txt({ value: '#D4AF37' });
    var wrap = h('div');
    function render() {
      var hex = col.value;
      wrap.innerHTML = '';
      var H = TV.harmonies(hex);
      Object.keys(H).forEach(function (name) {
        wrap.appendChild(h('h4', { style: 'margin:14px 0 6px' }, name));
        var row = h('div', { 'class': 'gq-swatches' });
        H[name].forEach(function (hx) {
          var d = swatchEl(hx);
          d.addEventListener('click', function () { copyText(hx.toUpperCase(), out); });
          row.appendChild(d);
        });
        wrap.appendChild(row);
      });
      out.textContent = 'Tap any colour to copy its HEX code.';
    }
    col.addEventListener('input', function () { hexIn.value = col.value.toUpperCase(); render(); });
    hexIn.addEventListener('change', function () {
      var v = hexIn.value.trim().replace(/^#/, '');
      if (/^[0-9a-fA-F]{6}$/.test(v)) { col.value = '#' + v.toLowerCase(); render(); }
    });
    var row = h('div', { 'class': 'row' }); row.appendChild(field('Base colour', col)); row.appendChild(field('HEX', hexIn));
    box.appendChild(row); box.appendChild(wrap);
    render();
  }

  /* ---------- civil engineering tools ---------- */
  function selOf(pairs, def) {
    var s = h('select');
    pairs.forEach(function (o) { s.appendChild(h('option', { value: o[0] }, o[1])); });
    if (def != null) s.value = def;
    return s;
  }
  function tPlaster(box) {
    var out = res(box);
    var L = num({ placeholder: 'Wall length', step: 'any', value: '10' }), H = num({ placeholder: 'Wall height', step: 'any', value: '10' });
    var th = selOf([[10, '10 mm'], [12, '12 mm (walls)'], [15, '15 mm'], [20, '20 mm (rough / ceiling)']], '12');
    var mix = selOf([['1:3', '1 : 3'], ['1:4', '1 : 4'], ['1:5', '1 : 5'], ['1:6', '1 : 6']], '1:4');
    box.appendChild(field('Wall length (ft)', L)); box.appendChild(field('Wall height (ft)', H));
    box.appendChild(field('Plaster thickness', th)); box.appendChild(field('Mortar mix (cement : sand)', mix));
    box.appendChild(btn('Calculate plaster', function () {
      var l = parseFloat(L.value), ht = parseFloat(H.value); if (!(l > 0 && ht > 0)) { out.textContent = 'Please enter wall length and height.'; return; }
      var p = mix.value.split(':').map(Number), r = TV.civil.plaster(l * ht, parseFloat(th.value), p[0], p[1]);
      lines(out, ['Wall area: ' + (l * ht).toFixed(1) + ' ft\u00B2 (' + r.areaM2.toFixed(2) + ' m\u00B2)', 'Wet mortar: ' + r.wetM3.toFixed(3) + ' m\u00B3 \u00B7 Dry mortar: ' + r.dryM3.toFixed(3) + ' m\u00B3 (dry = wet \u00D7 1.30)', 'Cement: ' + r.bags.toFixed(2) + ' bags (' + Math.ceil(r.bags) + ' bags rounded up) \u00B7 ' + r.cementKg.toFixed(0) + ' kg', 'Sand: ' + r.sandM3.toFixed(3) + ' m\u00B3 (' + r.sandFt3.toFixed(1) + ' ft\u00B3)', 'Note: standard estimate for a level wall \u2014 allow extra for very uneven surfaces.']);
    }));
  }
  function tPaint(box) {
    var out = res(box);
    var A = num({ placeholder: 'Total wall & ceiling area', step: 'any', value: '500' });
    var D = num({ placeholder: 'Number of doors', step: '1', value: '2' }), W = num({ placeholder: 'Number of windows', step: '1', value: '2' });
    var coats = selOf([[1, '1 coat'], [2, '2 coats'], [3, '3 coats']], '2');
    var cov = num({ placeholder: 'Paint coverage', step: 'any', value: '120' });
    var prim = selOf([['yes', 'Yes \u2014 one coat of primer'], ['no', 'No primer']], 'yes');
    var pcov = num({ placeholder: 'Primer coverage', step: 'any', value: '100' });
    box.appendChild(field('Total area to paint (ft\u00B2)', A)); box.appendChild(field('Doors (21 ft\u00B2 deducted each)', D)); box.appendChild(field('Windows (12 ft\u00B2 deducted each)', W));
    box.appendChild(field('Paint coats', coats)); box.appendChild(field('Paint coverage (ft\u00B2 per litre, per coat)', cov));
    box.appendChild(field('Primer?', prim)); box.appendChild(field('Primer coverage (ft\u00B2 per litre)', pcov));
    box.appendChild(btn('Calculate paint', function () {
      var a = parseFloat(A.value), cv = parseFloat(cov.value), pc = parseFloat(pcov.value);
      if (!(a > 0 && cv > 0)) { out.textContent = 'Please enter the area and paint coverage.'; return; }
      var r = TV.civil.paint(a, parseInt(D.value) || 0, parseInt(W.value) || 0, parseInt(coats.value), cv, pc > 0 ? pc : 100, prim.value === 'yes');
      var arr = ['Paintable area after doors & windows: ' + r.net.toFixed(0) + ' ft\u00B2', 'Paint needed: ' + r.paintL.toFixed(1) + ' litres for ' + coats.value + ' coat(s)'];
      if (prim.value === 'yes') arr.push('Primer needed: ' + r.primerL.toFixed(1) + ' litres (1 coat)');
      arr.push('Tip: coverage varies by brand and surface \u2014 check the tin and buy 5\u201310% extra.');
      lines(out, arr);
    }));
  }
  function tMortar(box) {
    var out = res(box);
    var V = num({ placeholder: 'Wet mortar volume', step: 'any', value: '1' });
    var unit = selOf([['m3', 'm\u00B3'], ['ft3', 'ft\u00B3']], 'm3');
    var mix = selOf([['1:2', '1 : 2'], ['1:3', '1 : 3'], ['1:4', '1 : 4'], ['1:5', '1 : 5'], ['1:6', '1 : 6']], '1:4');
    box.appendChild(field('Wet mortar volume needed', V)); box.appendChild(field('Volume unit', unit)); box.appendChild(field('Mix (cement : sand)', mix));
    box.appendChild(btn('Calculate mortar materials', function () {
      var v = parseFloat(V.value); if (!(v > 0)) { out.textContent = 'Please enter the mortar volume.'; return; }
      var wet = unit.value === 'ft3' ? v / TV.civil.FT3 : v, p = mix.value.split(':').map(Number), r = TV.civil.mortar(wet, p[0], p[1]);
      lines(out, ['Dry mortar volume: ' + r.dryM3.toFixed(3) + ' m\u00B3 (dry = wet \u00D7 1.30, for voids & shrinkage)', 'Cement: ' + r.bags.toFixed(2) + ' bags (' + Math.ceil(r.bags) + ' bags rounded up) \u00B7 ' + r.cementKg.toFixed(0) + ' kg', 'Sand: ' + r.sandM3.toFixed(3) + ' m\u00B3 (' + r.sandFt3.toFixed(1) + ' ft\u00B3)']);
    }));
  }
  function tSlabEst(box) {
    var out = res(box);
    var L = num({ placeholder: 'Slab length', step: 'any', value: '20' }), W = num({ placeholder: 'Slab width', step: 'any', value: '15' }), T = num({ placeholder: 'Slab thickness', step: 'any', value: '5' });
    var grade = selOf([['1:3:6', 'M10 (1 : 3 : 6)'], ['1:2:4', 'M15 (1 : 2 : 4)'], ['1:1.5:3', 'M20 (1 : 1.5 : 3)'], ['1:1:2', 'M25 (1 : 1 : 2)']], '1:1.5:3');
    var steel = num({ placeholder: 'Steel % of concrete volume', step: 'any', value: '1' });
    box.appendChild(field('Slab length (ft)', L)); box.appendChild(field('Slab width (ft)', W)); box.appendChild(field('Slab thickness (inches)', T));
    box.appendChild(field('Concrete grade', grade)); box.appendChild(field('Steel (% of concrete volume \u2014 slabs are usually 0.8\u20131.2%)', steel));
    box.appendChild(btn('Estimate slab materials', function () {
      var l = parseFloat(L.value), w = parseFloat(W.value), t = parseFloat(T.value), sp = parseFloat(steel.value);
      if (!(l > 0 && w > 0 && t > 0)) { out.textContent = 'Please fill in length, width and thickness.'; return; }
      var p = grade.value.split(':').map(Number), r = TV.civil.slab(l, w, t, p[0], p[1], p[2], sp > 0 ? sp : 0);
      lines(out, ['Wet concrete: ' + r.wetM3.toFixed(2) + ' m\u00B3 (' + (r.wetM3 * TV.civil.FT3).toFixed(1) + ' ft\u00B3) \u00B7 Dry volume: ' + r.dryM3.toFixed(2) + ' m\u00B3 (\u00D7 1.54)', 'Cement: ' + r.bags.toFixed(1) + ' bags (' + Math.ceil(r.bags) + ' bags rounded up)', 'Sand: ' + r.sandM3.toFixed(2) + ' m\u00B3 (' + (r.sandM3 * TV.civil.FT3).toFixed(1) + ' ft\u00B3) \u00B7 Aggregate: ' + r.aggM3.toFixed(2) + ' m\u00B3 (' + (r.aggM3 * TV.civil.FT3).toFixed(1) + ' ft\u00B3)', 'Steel (at ' + (sp > 0 ? sp : 0) + '% of concrete volume): about ' + r.steelKg.toFixed(0) + ' kg (' + (r.steelKg / 1000).toFixed(2) + ' tonnes)', 'Note: estimate only \u2014 your structural engineer\u2019s bar bending schedule is final. M30 and above are design mixes; enter the ratio from your mix design.']);
    }));
  }
  function tFooting(box) {
    var out = res(box);
    var shape = selOf([['rect', 'Rectangular footing'], ['trap', 'Trapezoidal (sloped) footing'], ['column', 'Column']], 'rect');
    var cnt = num({ placeholder: 'How many', step: '1', value: '1' });
    var grade = selOf([[4.44, 'M10'], [6.34, 'M15'], [8.06, 'M20'], [11.09, 'M25']], '8.06');
    var rL = num({ step: 'any', value: '5' }), rW = num({ step: 'any', value: '5' }), rD = num({ step: 'any', value: '1.5' });
    var bL = num({ step: 'any', value: '5' }), bW = num({ step: 'any', value: '5' }), tL = num({ step: 'any', value: '2' }), tW = num({ step: 'any', value: '2' }), baseT = num({ step: 'any', value: '0.5' }), slopeH = num({ step: 'any', value: '1' });
    var cB = num({ step: 'any', value: '12' }), cD = num({ step: 'any', value: '12' }), cH = num({ step: 'any', value: '10' });
    var gRect = [field('Length (ft)', rL), field('Width (ft)', rW), field('Depth (ft)', rD)];
    var gTrap = [field('Bottom length (ft)', bL), field('Bottom width (ft)', bW), field('Top length (ft)', tL), field('Top width (ft)', tW), field('Base slab thickness (ft)', baseT), field('Sloped part height (ft)', slopeH)];
    var gCol = [field('Column width (inches)', cB), field('Column depth (inches)', cD), field('Column height (ft)', cH)];
    function show() {
      var v = shape.value;
      gRect.forEach(function (f) { f.style.display = v === 'rect' ? '' : 'none'; });
      gTrap.forEach(function (f) { f.style.display = v === 'trap' ? '' : 'none'; });
      gCol.forEach(function (f) { f.style.display = v === 'column' ? '' : 'none'; });
    }
    shape.addEventListener('change', show);
    box.appendChild(field('Shape', shape));
    gRect.concat(gTrap, gCol).forEach(function (f) { box.appendChild(f); });
    box.appendChild(field('Number of pieces', cnt)); box.appendChild(field('Concrete grade (for cement bags)', grade));
    show();
    box.appendChild(btn('Calculate concrete', function () {
      var n = parseInt(cnt.value) || 1, one = 0, v = shape.value;
      if (v === 'rect') one = TV.civil.footingRectFt3(parseFloat(rL.value) || 0, parseFloat(rW.value) || 0, parseFloat(rD.value) || 0);
      else if (v === 'trap') one = TV.civil.footingTrapFt3(parseFloat(bL.value) || 0, parseFloat(bW.value) || 0, parseFloat(baseT.value) || 0, parseFloat(tL.value) || 0, parseFloat(tW.value) || 0, parseFloat(slopeH.value) || 0);
      else one = TV.civil.columnFt3(parseFloat(cB.value) || 0, parseFloat(cD.value) || 0, parseFloat(cH.value) || 0);
      if (!(one > 0)) { out.textContent = 'Please fill in the sizes for the chosen shape.'; return; }
      var tot = one * n, m3 = tot / TV.civil.FT3, bags = m3 * parseFloat(grade.value);
      lines(out, ['Concrete per piece: ' + one.toFixed(2) + ' ft\u00B3', 'Total for ' + n + ' piece(s): ' + tot.toFixed(2) + ' ft\u00B3 = ' + m3.toFixed(3) + ' m\u00B3', 'Cement: about ' + bags.toFixed(1) + ' bags (' + Math.ceil(bags) + ' bags rounded up)', 'Tip: add 5\u201310% extra for wastage and uneven excavation.']);
    }));
  }
  function tExcavation(box) {
    var out = res(box);
    var L = num({ placeholder: 'Length', step: 'any', value: '30' }), W = num({ placeholder: 'Width', step: 'any', value: '20' }), D = num({ placeholder: 'Depth', step: 'any', value: '5' });
    var soil = selOf([[1.15, 'Sand (\u00D7 1.15 loose)'], [1.25, 'Ordinary soil (\u00D7 1.25 loose)'], [1.30, 'Clay (\u00D7 1.30 loose)'], [1.50, 'Rock (\u00D7 1.50 loose)']], '1.25');
    var truck = num({ placeholder: 'Truck capacity', step: 'any', value: '10' });
    box.appendChild(field('Pit / trench length (ft)', L)); box.appendChild(field('Width (ft)', W)); box.appendChild(field('Depth (ft)', D));
    box.appendChild(field('Soil type (bulking when dug out)', soil)); box.appendChild(field('Truck capacity (m\u00B3) \u2014 for load count', truck));
    box.appendChild(btn('Calculate excavation', function () {
      var l = parseFloat(L.value), w = parseFloat(W.value), d = parseFloat(D.value);
      if (!(l > 0 && w > 0 && d > 0)) { out.textContent = 'Please fill in length, width and depth.'; return; }
      var r = TV.civil.excavation(l, w, d, parseFloat(soil.value)), tc = parseFloat(truck.value);
      var arr = ['Earth to dig (in ground): ' + r.bankFt3.toFixed(0) + ' ft\u00B3 = ' + r.bankM3.toFixed(2) + ' m\u00B3', 'Loose earth after digging (bulked): ' + r.looseM3.toFixed(2) + ' m\u00B3'];
      if (tc > 0) arr.push('Truck loads to remove it: ' + Math.ceil(r.looseM3 / tc) + ' loads of ' + tc + ' m\u00B3');
      arr.push('Note: dug-out earth always takes more space than it did in the ground \u2014 that is the bulking factor above.');
      lines(out, arr);
    }));
  }
  function tFormwork(box) {
    var out = res(box);
    var el = selOf([['slab', 'Slab'], ['beam', 'Beam'], ['column', 'Column'], ['footing', 'Footing']], 'slab');
    var cnt = num({ placeholder: 'How many', step: '1', value: '1' });
    var sL = num({ step: 'any', value: '20' }), sW = num({ step: 'any', value: '15' }), sT = num({ step: 'any', value: '5' });
    var bLen = num({ step: 'any', value: '20' }), bWid = num({ step: 'any', value: '12' }), bDep = num({ step: 'any', value: '18' });
    var cWid = num({ step: 'any', value: '12' }), cDep = num({ step: 'any', value: '12' }), cH = num({ step: 'any', value: '10' });
    var fL = num({ step: 'any', value: '5' }), fW = num({ step: 'any', value: '5' }), fD = num({ step: 'any', value: '1.5' });
    var gSlab = [field('Slab length (ft)', sL), field('Slab width (ft)', sW), field('Slab thickness (inches)', sT)];
    var gBeam = [field('Beam length (ft)', bLen), field('Beam width (inches)', bWid), field('Beam depth (inches)', bDep)];
    var gCol = [field('Column width (inches)', cWid), field('Column depth (inches)', cDep), field('Column height (ft)', cH)];
    var gFoot = [field('Footing length (ft)', fL), field('Footing width (ft)', fW), field('Footing depth (ft)', fD)];
    function show() {
      var v = el.value;
      gSlab.forEach(function (f) { f.style.display = v === 'slab' ? '' : 'none'; });
      gBeam.forEach(function (f) { f.style.display = v === 'beam' ? '' : 'none'; });
      gCol.forEach(function (f) { f.style.display = v === 'column' ? '' : 'none'; });
      gFoot.forEach(function (f) { f.style.display = v === 'footing' ? '' : 'none'; });
    }
    el.addEventListener('change', show);
    box.appendChild(field('Element', el));
    gSlab.concat(gBeam, gCol, gFoot).forEach(function (f) { box.appendChild(f); });
    box.appendChild(field('Number of pieces', cnt));
    show();
    box.appendChild(btn('Calculate shuttering area', function () {
      var n = parseInt(cnt.value) || 1, v = el.value, one = 0;
      if (v === 'slab') one = TV.civil.formwork('slab', parseFloat(sL.value) || 0, parseFloat(sW.value) || 0, parseFloat(sT.value) || 0);
      else if (v === 'beam') one = TV.civil.formwork('beam', parseFloat(bLen.value) || 0, parseFloat(bWid.value) || 0, parseFloat(bDep.value) || 0);
      else if (v === 'column') one = TV.civil.formwork('column', parseFloat(cWid.value) || 0, parseFloat(cDep.value) || 0, parseFloat(cH.value) || 0);
      else one = TV.civil.formwork('footing', parseFloat(fL.value) || 0, parseFloat(fW.value) || 0, parseFloat(fD.value) || 0);
      if (!(one > 0)) { out.textContent = 'Please fill in the sizes for the chosen element.'; return; }
      var tot = one * n;
      lines(out, ['Shuttering (contact) area per piece: ' + one.toFixed(1) + ' ft\u00B2', 'Total for ' + n + ' piece(s): ' + tot.toFixed(1) + ' ft\u00B2 = ' + (tot * TV.civil.M2).toFixed(2) + ' m\u00B2', 'Plywood sheets (8 \u00D7 4 ft = 32 ft\u00B2): about ' + Math.ceil(tot / 32) + ' sheets if bought new', 'Note: sheets are normally reused several times \u2014 buy for one floor at a time, not the whole building.']);
    }));
  }
  function tTank(box) {
    var out = res(box);
    var shape = selOf([['rect', 'Rectangular tank'], ['cyl', 'Round (cylindrical) tank']], 'rect');
    var unit = selOf([['ft', 'Feet'], ['m', 'Metres']], 'ft');
    var L = num({ step: 'any', value: '6' }), W = num({ step: 'any', value: '4' }), HR = num({ step: 'any', value: '4' }), DIA = num({ step: 'any', value: '4' }), HC = num({ step: 'any', value: '4' });
    var gRect = [field('Length', L), field('Width', W), field('Water depth (height)', HR)];
    var gCyl = [field('Diameter', DIA), field('Water depth (height)', HC)];
    function show() {
      var v = shape.value;
      gRect.forEach(function (f) { f.style.display = v === 'rect' ? '' : 'none'; });
      gCyl.forEach(function (f) { f.style.display = v === 'cyl' ? '' : 'none'; });
    }
    shape.addEventListener('change', show);
    var P = num({ placeholder: 'People (optional)', step: '1' }), PP = num({ placeholder: 'Litres per person per day', step: 'any', value: '135' });
    box.appendChild(field('Tank shape', shape)); box.appendChild(field('Size unit', unit));
    gRect.concat(gCyl).forEach(function (f) { box.appendChild(f); });
    box.appendChild(field('People using it (optional \u2014 for days of storage)', P)); box.appendChild(field('Use per person (litres/day, 135 is the common standard)', PP));
    show();
    box.appendChild(btn('Calculate capacity', function () {
      var lit = shape.value === 'cyl'
        ? TV.civil.tankLitres('cyl', parseFloat(DIA.value) || 0, parseFloat(HC.value) || 0, 0, unit.value)
        : TV.civil.tankLitres('rect', parseFloat(L.value) || 0, parseFloat(W.value) || 0, parseFloat(HR.value) || 0, unit.value);
      if (!(lit > 0)) { out.textContent = 'Please fill in the tank sizes.'; return; }
      var arr = ['Capacity: ' + Math.round(lit).toLocaleString('en-US') + ' litres', 'That is ' + (lit / 3.78541).toFixed(0) + ' US gallons \u00B7 ' + (lit / 4.54609).toFixed(0) + ' UK gallons'];
      var p = parseInt(P.value) || 0, pp = parseFloat(PP.value) || 135;
      if (p > 0) arr.push('For ' + p + ' people at ' + pp + ' L/day: about ' + (lit / (p * pp)).toFixed(1) + ' days of storage');
      arr.push('Tip: measure the inside of the tank, and keep a little freeboard at the top.');
      lines(out, arr);
    }));
  }
  function tStaircase(box) {
    var out = res(box);
    var H = num({ placeholder: 'Floor to floor height', step: 'any', value: '10' });
    var R = num({ placeholder: 'Riser you want', step: 'any', value: '7' }), T = num({ placeholder: 'Tread (going)', step: 'any', value: '10' });
    box.appendChild(field('Total height, floor to floor (ft)', H)); box.appendChild(field('Wanted riser height (inches) \u2014 6 to 7.5 is comfortable', R)); box.appendChild(field('Tread / going (inches) \u2014 10 to 12 is comfortable', T));
    box.appendChild(btn('Calculate staircase', function () {
      var hft = parseFloat(H.value), ri = parseFloat(R.value), tr = parseFloat(T.value);
      if (!(hft > 0 && ri > 0 && tr > 0)) { out.textContent = 'Please fill in all three values.'; return; }
      var r = TV.civil.staircase(hft * 12, ri, tr);
      lines(out, ['Risers needed: ' + r.risers + ' \u00B7 Actual riser: ' + r.actualRiser.toFixed(2) + ' in (' + (r.actualRiser * 25.4).toFixed(0) + ' mm)', 'Treads (steps you stand on): ' + r.treads, 'Total run (going length): ' + r.runIn.toFixed(0) + ' in = ' + (r.runIn / 12).toFixed(2) + ' ft', 'Stair angle: ' + r.angleDeg.toFixed(1) + '\u00B0 (30\u201337\u00B0 is comfortable)', 'Comfort check 2R + T = ' + r.twoRT.toFixed(1) + ' in (' + (r.twoRT * 25.4).toFixed(0) + ' mm) \u2014 between 23.6 and 25.6 in (600\u2013650 mm) feels best', 'Approx. stringer / waist length: ' + (r.stringerIn / 12).toFixed(2) + ' ft', 'Note: one straight flight \u2014 with a landing, split the height into two flights and apply the same numbers to each.']);
    }));
  }
  function tBlocks(box) {
    var out = res(box);
    var L = num({ placeholder: 'Wall length', step: 'any', value: '10' }), H = num({ placeholder: 'Wall height', step: 'any', value: '10' });
    var bs = selOf([
      ['0.6,0.2,0.1', 'AAC block 600 \u00D7 200 \u00D7 100 mm'], ['0.6,0.2,0.15', 'AAC block 600 \u00D7 200 \u00D7 150 mm'], ['0.6,0.2,0.2', 'AAC block 600 \u00D7 200 \u00D7 200 mm'],
      ['0.4,0.2,0.2', 'Concrete block 400 \u00D7 200 \u00D7 200 mm'], ['0.4,0.2,0.1', 'Concrete block 400 \u00D7 200 \u00D7 100 mm'],
      ['0.4064,0.2032,0.2032', 'Concrete block 16 \u00D7 8 \u00D7 8 in'], ['0.4064,0.2032,0.1524', 'Concrete block 16 \u00D7 8 \u00D7 6 in'], ['0.4064,0.2032,0.1016', 'Concrete block 16 \u00D7 8 \u00D7 4 in']
    ], '0.6,0.2,0.1');
    var joint = selOf([['0.01', '10 mm \u2014 cement mortar joint'], ['0.003', '3 mm \u2014 thin-bed adhesive (AAC)']], '0.01');
    var mix = selOf([['1:4', '1 : 4'], ['1:6', '1 : 6']], '1:4');
    var waste = num({ placeholder: 'Wastage %', step: 'any', value: '5' });
    box.appendChild(field('Wall length (ft)', L)); box.appendChild(field('Wall height (ft)', H)); box.appendChild(field('Block size', bs));
    box.appendChild(field('Joint type', joint)); box.appendChild(field('Mortar mix (cement : sand) \u2014 for 10 mm joints', mix)); box.appendChild(field('Extra for wastage & cuts (%)', waste));
    box.appendChild(btn('Calculate blocks', function () {
      var l = parseFloat(L.value), ht = parseFloat(H.value); if (!(l > 0 && ht > 0)) { out.textContent = 'Please enter wall length and height.'; return; }
      var d = bs.value.split(',').map(Number), p = mix.value.split(':').map(Number), j = parseFloat(joint.value);
      var r = TV.civil.blocks(l * ht, d[0], d[1], d[2], j, p[0], p[1], parseFloat(waste.value) || 0);
      var arr = ['Blocks needed: ' + r.blocks.toLocaleString('en-US') + ' (exact count before wastage: ' + Math.ceil(r.raw) + ')'];
      if (j > 0.005) arr.push('Mortar (wet): ' + r.wetMortarM3.toFixed(3) + ' m\u00B3 \u00B7 Cement: ' + r.bags.toFixed(2) + ' bags \u00B7 Sand: ' + r.sandM3.toFixed(3) + ' m\u00B3 (' + r.sandFt3.toFixed(1) + ' ft\u00B3)');
      else arr.push('Thin-bed adhesive: about ' + (r.wetMortarM3 * 1000).toFixed(0) + ' litres \u2248 ' + r.adhesiveKg.toFixed(0) + ' kg of adhesive (follow the bag\u2019s coverage)');
      arr.push('Tip: deduct door and window openings from the wall area before you start.');
      lines(out, arr);
    }));
  }
  function tRebarSlab(box) {
    var out = res(box);
    var L = num({ placeholder: 'Slab length', step: 'any', value: '12' }), W = num({ placeholder: 'Slab width', step: 'any', value: '10' });
    var spM = num({ placeholder: 'Main bar spacing', step: 'any', value: '6' }), spD = num({ placeholder: 'Distribution bar spacing', step: 'any', value: '8' });
    var dias = [[6, '6 mm'], [8, '8 mm'], [10, '10 mm'], [12, '12 mm'], [16, '16 mm'], [20, '20 mm'], [25, '25 mm']];
    var dM = selOf(dias, '10'), dD = selOf(dias, '8');
    var cov = num({ placeholder: 'Concrete cover', step: 'any', value: '1.5' });
    box.appendChild(field('Slab length (ft)', L)); box.appendChild(field('Slab width (ft)', W));
    box.appendChild(field('Main bars \u2014 spacing (inches)', spM)); box.appendChild(field('Main bar diameter', dM));
    box.appendChild(field('Distribution bars \u2014 spacing (inches)', spD)); box.appendChild(field('Distribution bar diameter', dD));
    box.appendChild(field('Edge cover (inches)', cov));
    box.appendChild(btn('Calculate slab steel', function () {
      var l = parseFloat(L.value), w = parseFloat(W.value), sm = parseFloat(spM.value), sd = parseFloat(spD.value), cv = parseFloat(cov.value);
      if (!(l > 0 && w > 0 && sm > 0 && sd > 0)) { out.textContent = 'Please fill in slab size and both spacings.'; return; }
      var r = TV.civil.rebar(l, w, sm, sd, parseFloat(dM.value), parseFloat(dD.value), cv > 0 ? cv : 0);
      lines(out, ['Main bars: ' + r.nMain + ' bars \u00B7 total ' + r.lenMainM.toFixed(1) + ' m \u00B7 ' + r.kgMain.toFixed(1) + ' kg', 'Distribution bars: ' + r.nDist + ' bars \u00B7 total ' + r.lenDistM.toFixed(1) + ' m \u00B7 ' + r.kgDist.toFixed(1) + ' kg', 'Total steel: ' + r.totalKg.toFixed(1) + ' kg (' + (r.totalKg / 1000).toFixed(3) + ' tonnes)', 'Note: straight bars only \u2014 add extra for laps (about 50 \u00D7 bar diameter per lap), hooks and chairs as your drawing shows.']);
    }));
  }
  function tRoofing(box) {
    var out = res(box);
    var L = num({ placeholder: 'Roof length (along the eaves)', step: 'any', value: '40' }), S = num({ placeholder: 'Slope length (ridge to eaves)', step: 'any', value: '16' });
    var cov = selOf([[3.35, 'Profile sheet \u2014 1.02 m cover width'], [2.75, 'Corrugated sheet \u2014 0.84 m cover width'], [3.28, 'Tile-profile sheet \u2014 1.00 m cover width']], '3.35');
    var sl = selOf([[8, '8 ft'], [10, '10 ft'], [12, '12 ft'], [14, '14 ft'], [16, '16 ft']], '10');
    box.appendChild(field('Roof length (ft)', L)); box.appendChild(field('Slope length, ridge to eaves (ft)', S));
    box.appendChild(field('Sheet type', cov)); box.appendChild(field('Sheet length', sl));
    box.appendChild(btn('Calculate sheets', function () {
      var l = parseFloat(L.value), s = parseFloat(S.value); if (!(l > 0 && s > 0)) { out.textContent = 'Please enter roof length and slope length.'; return; }
      var r = TV.civil.roofing(l, s, parseFloat(cov.value), parseFloat(sl.value), 0.5);
      lines(out, ['Sheets across: ' + r.across + ' \u00B7 Rows up the slope: ' + r.rows, 'Total sheets: ' + r.total + ' sheets of ' + sl.value + ' ft', 'Roof slope area: ' + r.areaFt2.toFixed(0) + ' ft\u00B2 (one side \u2014 double it for a two-side gable roof)', 'Note: includes a 6-inch end overlap between rows and standard side laps in the cover width. Add ridge caps equal to the roof length.']);
    }));
  }

  /* ---------- dispatch ---------- */
  /* ---------- everyday life + homemakers tools ---------- */
  function hSel(pairs, val) {
    var s = h('select');
    pairs.forEach(function (p) { s.appendChild(h('option', { value: p[0] }, p[1])); });
    if (val != null) s.value = val;
    return s;
  }
  function hLoad(key, fb) { try { var v = JSON.parse(localStorage.getItem(key)); return v == null ? fb : v; } catch (e) { return fb; } }
  function hSave(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }
  function hToday() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function hCSV(name, rows) {
    var csv = rows.map(function (r) {
      return r.map(function (c) { c = String(c == null ? '' : c); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(',');
    }).join('\n');
    download(URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), name);
  }
  function hCopy(t, b) {
    function done() { var o = b.textContent; b.textContent = 'Copied ✓'; setTimeout(function () { b.textContent = o; }, 1600); }
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(t).then(done, done); return; }
    var ta = area(3); ta.value = t; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    ta.remove(); done();
  }
  function hFmtQ(n) { return (Math.round(n * 100) / 100).toLocaleString('en-US'); }

  function tRecipeScaler(box) {
    var from = num({ value: 4, min: 1, step: 'any' }), to = num({ value: 8, min: 1, step: 'any' });
    var row0 = h('div', { 'class': 'row' });
    row0.appendChild(field('Recipe serves (people)', from)); row0.appendChild(field('I want to serve (people)', to));
    box.appendChild(row0);
    var rowsBox = h('div'); box.appendChild(rowsBox);
    var UNITS = ['cup', 'tbsp', 'tsp', 'g', 'kg', 'ml', 'l', 'piece', 'pinch'];
    function addRow(q, u, n) {
      var r = h('div', { 'class': 'row' });
      var qi = num({ value: q, step: 'any', placeholder: 'Qty', style: 'max-width:110px' });
      var us = hSel(UNITS.map(function (x) { return [x, x]; }), u);
      var ni = txt({ value: n || '', placeholder: 'Ingredient name' });
      var del = btn('✕', function () { r.remove(); upd(); });
      [qi, us, ni].forEach(function (el) { el.addEventListener('input', upd); el.addEventListener('change', upd); });
      r.appendChild(field('Qty', qi)); r.appendChild(field('Unit', us)); r.appendChild(field('Ingredient', ni)); r.appendChild(del);
      rowsBox.appendChild(r);
    }
    addRow(2, 'cup', 'Flour'); addRow(1, 'tsp', 'Baking powder'); addRow(100, 'g', 'Butter');
    box.appendChild(btn('＋ Add ingredient', function () { addRow('', 'g', ''); }));
    var copyBtn = btn('Copy scaled recipe', function () { hCopy(lastText, copyBtn); });
    box.appendChild(copyBtn);
    var r = res(box), lastText = '';
    function upd() {
      var f = parseFloat(from.value), t = parseFloat(to.value);
      r.innerHTML = '';
      if (!(f > 0) || !(t > 0)) { r.textContent = 'Enter how many the recipe serves and how many you want to serve.'; lastText = ''; return; }
      var factor = t / f, out = ['Recipe scaled from ' + f + ' to ' + t + ' servings (×' + hFmtQ(factor) + '):'];
      rowsBox.querySelectorAll('.row').forEach(function (row) {
        var ins = row.querySelectorAll('input,select');
        var q = parseFloat(ins[0].value), name = (ins[2].value || '').trim();
        if (!name && !(q > 0)) return;
        var line = (q > 0 ? hFmtQ(q * factor) + ' ' + ins[1].value + ' ' : '') + name;
        out.push(line);
        r.appendChild(h('p', null, line));
      });
      if (out.length === 1) { r.textContent = 'Add at least one ingredient above.'; lastText = ''; return; }
      lastText = out.join('\n');
    }
    [from, to].forEach(function (el) { el.addEventListener('input', upd); });
    upd();
  }

  function tCookingConverter(box) {
    var ingNames = Object.keys(TV.COOK_G);
    var ing = hSel(ingNames.map(function (n) { return [n, n]; }), ingNames[0]);
    var amt = num({ value: 1, min: 0, step: 'any' });
    var UN = [['cup', 'Cups'], ['tbsp', 'Tablespoons (tbsp)'], ['tsp', 'Teaspoons (tsp)'], ['ml', 'Millilitres (ml)'], ['l', 'Litres (l)'], ['g', 'Grams (g)'], ['kg', 'Kilograms (kg)']];
    var from = hSel(UN, 'cup'), to = hSel(UN, 'g');
    var row = h('div', { 'class': 'row' });
    row.appendChild(field('Ingredient', ing)); row.appendChild(field('Amount', amt));
    var row2 = h('div', { 'class': 'row' });
    row2.appendChild(field('From', from)); row2.appendChild(field('To', to));
    box.appendChild(row); box.appendChild(row2);
    box.appendChild(btn('⇄ Swap units', function () { var v = from.value; from.value = to.value; to.value = v; upd(); }));
    var r = res(box);
    function upd() {
      var v = TV.cookConvert(ing.value, parseFloat(amt.value), from.value, to.value);
      r.innerHTML = '';
      if (v === null) { r.textContent = 'Enter an amount to convert.'; return; }
      var big = h('div', { 'class': 'big' }, hFmtQ(v) + ' ' + to.value); r.appendChild(big);
      r.appendChild(h('p', null, hFmtQ(parseFloat(amt.value) || 0) + ' ' + from.value + ' of ' + ing.value.toLowerCase() + ' ≈ ' + hFmtQ(v) + ' ' + to.value + ' · Reference: 1 cup ' + ing.value.toLowerCase() + ' ≈ ' + TV.COOK_G[ing.value] + ' g. Kitchen measures are standard approximations — close enough for home cooking.'));
    }
    [ing, amt, from, to].forEach(function (el) { el.addEventListener('input', upd); el.addEventListener('change', upd); });
    upd();
  }

  function tBudgetPlanner(box) {
    var inc = num({ placeholder: 'e.g. 60000', min: 0, step: 'any' });
    box.appendChild(field('Monthly household income', inc));
    var CATS = ['Rent / home loan', 'Groceries & kitchen', 'Milk, vegetables & fruits', 'Electricity, water & other bills', 'School & education', 'Transport & fuel', 'Medical', 'Chit fund / savings', 'Clothing & household items', 'Other expenses'];
    var inputs = CATS.map(function (c) {
      var i = num({ placeholder: '0', min: 0, step: 'any' });
      box.appendChild(field(c, i));
      i.addEventListener('input', upd);
      return i;
    });
    var r = res(box);
    function upd() {
      var income = parseFloat(inc.value) || 0;
      var amounts = inputs.map(function (i) { return parseFloat(i.value) || 0; });
      var b = TV.budgetPlan(income, amounts);
      r.innerHTML = '';
      if (!b || income <= 0) { r.textContent = 'Enter the monthly income and your expenses to see the balance.'; return; }
      var big = h('div', { 'class': 'big' }, 'Balance: ' + fmt(b.balance));
      if (b.balance < 0) big.style.color = '#ef4444';
      r.appendChild(big);
      r.appendChild(h('p', null, 'Total expenses: ' + fmt(b.spent) + ' · You keep ' + b.savedPct + '% of the income.'));
      CATS.forEach(function (c, i) {
        if (amounts[i] > 0) r.appendChild(h('p', null, c + ' — ' + fmt(amounts[i]) + ' (' + TV.r2(amounts[i] / income * 100) + '% of income)'));
      });
      if (b.balance < 0) r.appendChild(h('p', null, 'Expenses are more than the income by ' + fmt(-b.balance) + '. The biggest categories above are the first places to trim.'));
    }
    inc.addEventListener('input', upd);
    upd();
  }

  function tDailyExpenses(box) {
    var KEY = 'gearqo-hm-expenses', list = hLoad(KEY, []), seq = list.length;
    var dIn = dateEntry(); dIn.value = hToday();
    var item = txt({ placeholder: 'e.g. Milk 1 litre' });
    var cat = hSel([['Milk', 'Milk'], ['Vegetables', 'Vegetables'], ['Groceries', 'Groceries'], ['Fruits', 'Fruits'], ['Meat & fish', 'Meat & fish'], ['Snacks', 'Snacks'], ['Household', 'Household items'], ['Other', 'Other']], 'Milk');
    var amt = num({ placeholder: 'Amount', min: 0, step: 'any' });
    var row = h('div', { 'class': 'row' });
    row.appendChild(field('Date', dIn)); row.appendChild(field('Item', item)); row.appendChild(field('Category', cat)); row.appendChild(field('Amount', amt));
    box.appendChild(row);
    box.appendChild(btn('＋ Add expense', function () {
      var a = parseFloat(amt.value);
      if (!dIn.value || !(a > 0) || !item.value.trim()) { r.textContent = 'Enter the date, item and amount first.'; return; }
      list.push({ id: Date.now() + '_' + (seq++), d: dIn.value, i: item.value.trim(), c: cat.value, a: a });
      hSave(KEY, list); item.value = ''; amt.value = ''; render();
    }));
    var mon = h('input', { type: 'month', value: hToday().slice(0, 7) });
    box.appendChild(field('View month', mon));
    mon.addEventListener('change', render);
    var listBox = h('div'); box.appendChild(listBox);
    box.appendChild(btn('⬇ Export all as CSV', function () {
      var rows = [['Date', 'Item', 'Category', 'Amount']];
      list.slice().sort(function (a, b) { return a.d < b.d ? -1 : 1; }).forEach(function (e) { rows.push([e.d, e.i, e.c, e.a]); });
      hCSV('household-expenses.csv', rows);
    }));
    var r = res(box);
    function render() {
      var ym = mon.value || hToday().slice(0, 7);
      listBox.innerHTML = '';
      var monthEntries = list.filter(function (e) { return e.d && e.d.slice(0, 7) === ym; })
        .sort(function (a, b) { return a.d < b.d ? 1 : -1; });
      if (!monthEntries.length) listBox.appendChild(h('p', null, 'No expenses recorded for this month yet.'));
      monthEntries.forEach(function (e) {
        var xr = h('div', { 'class': 'xr' });
        xr.appendChild(h('span', { 'class': 'xg' }, e.d.slice(8) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][parseInt(e.d.slice(5, 7), 10) - 1] + ' · ' + e.i + ' · ' + e.c + ' — ' + fmt(e.a)));
        xr.appendChild(btn2('✕', function () { list = list.filter(function (x) { return x.id !== e.id; }); hSave(KEY, list); render(); }));
        listBox.appendChild(xr);
      });
      var t = TV.hmMonthTotal(list, ym);
      r.innerHTML = '';
      r.appendChild(h('div', { 'class': 'big' }, 'Month total: ' + fmt(t.total)));
      r.appendChild(h('p', null, t.n + ' entries this month.'));
      Object.keys(t.byCat).sort(function (a, b) { return t.byCat[b] - t.byCat[a]; }).forEach(function (k) {
        r.appendChild(h('p', null, k + ' — ' + fmt(t.byCat[k])));
      });
    }
    function btn2(label, fn) { var b = h('button', { 'class': 'xdel', type: 'button' }, label); b.addEventListener('click', fn); return b; }
    render();
  }

  function tGroceryList(box) {
    var KEY = 'gearqo-grocery', items = hLoad(KEY, []), seq = items.length;
    var name = txt({ placeholder: 'e.g. Rice' });
    var qty = txt({ placeholder: 'e.g. 5 kg' });
    var price = num({ placeholder: 'Est. price', min: 0, step: 'any' });
    var row = h('div', { 'class': 'row' });
    row.appendChild(field('Item', name)); row.appendChild(field('Quantity', qty)); row.appendChild(field('Estimated price', price));
    box.appendChild(row);
    box.appendChild(btn('＋ Add to list', function () {
      if (!name.value.trim()) { r.textContent = 'Type the item name first.'; return; }
      items.push({ id: Date.now() + '_' + (seq++), n: name.value.trim(), q: qty.value.trim(), p: parseFloat(price.value) || 0, done: false });
      hSave(KEY, items); name.value = ''; qty.value = ''; price.value = ''; render();
    }));
    var listBox = h('div'); box.appendChild(listBox);
    var brow = h('div');
    var copyB = btn('Copy list', function () {
      var t = 'Grocery list:\n' + items.map(function (e) { return (e.done ? '✓ ' : '• ') + e.n + (e.q ? ' — ' + e.q : '') + (e.p ? ' — ' + fmt(e.p) : ''); }).join('\n');
      hCopy(t, copyB);
    });
    brow.appendChild(copyB);
    brow.appendChild(btn('🖨 Print list', function () { window.print(); }));
    brow.appendChild(btn('Clear ticked items', function () { items = items.filter(function (e) { return !e.done; }); hSave(KEY, items); render(); }));
    box.appendChild(brow);
    var r = res(box);
    function render() {
      listBox.innerHTML = '';
      if (!items.length) listBox.appendChild(h('p', null, 'Your list is empty — add the first item above.'));
      items.forEach(function (e) {
        var xr = h('div', { 'class': 'xr' + (e.done ? ' done' : '') });
        var cb = h('input', { type: 'checkbox' }); cb.checked = !!e.done;
        cb.addEventListener('change', function () { e.done = cb.checked; hSave(KEY, items); render(); });
        xr.appendChild(cb);
        xr.appendChild(h('span', { 'class': 'xg' }, e.n + (e.q ? ' — ' + e.q : '') + (e.p ? ' — ' + fmt(e.p) : '')));
        var del = h('button', { 'class': 'xdel', type: 'button' }, '✕');
        del.addEventListener('click', function () { items = items.filter(function (x) { return x.id !== e.id; }); hSave(KEY, items); render(); });
        xr.appendChild(del);
        listBox.appendChild(xr);
      });
      var t = TV.grocTotal(items);
      r.innerHTML = '';
      r.appendChild(h('div', { 'class': 'big' }, 'Estimated total: ' + fmt(t.total)));
      r.appendChild(h('p', null, 'Still to buy: ' + fmt(t.open) + ' · ' + items.length + ' items on the list. Prices are your estimates — the shop bill may differ a little.'));
    }
    render();
  }

  function tElecBill(box) {
    var units = num({ placeholder: 'e.g. 250', min: 0, step: 'any' });
    var fixed = num({ value: 0, min: 0, step: 'any' });
    var row0 = h('div', { 'class': 'row' });
    row0.appendChild(field('Units used (kWh) — from your bill', units)); row0.appendChild(field('Fixed charges (if any)', fixed));
    box.appendChild(row0);
    box.appendChild(h('p', null, 'Tariff slabs — example rates below. Slab rates differ by state and electricity board, so change them to match your own bill.'));
    var slabsBox = h('div'); box.appendChild(slabsBox);
    function addSlab(upTo, rate) {
      var r = h('div', { 'class': 'row' });
      var u = num({ value: upTo, placeholder: 'Up to units (blank = rest)', min: 0, step: 'any' });
      var rt = num({ value: rate, placeholder: 'Rate per unit', min: 0, step: 'any' });
      var del = btn('✕', function () { r.remove(); upd(); });
      [u, rt].forEach(function (el) { el.addEventListener('input', upd); });
      r.appendChild(field('Slab up to', u)); r.appendChild(field('Rate per unit', rt)); r.appendChild(del);
      slabsBox.appendChild(r);
    }
    addSlab(100, 3); addSlab(300, 5); addSlab('', 7);
    box.appendChild(btn('＋ Add slab', function () { addSlab('', ''); }));
    var r = res(box);
    function upd() {
      var slabs = [];
      slabsBox.querySelectorAll('.row').forEach(function (row) {
        var ins = row.querySelectorAll('input');
        var rate = parseFloat(ins[1].value);
        if (!(rate >= 0)) return;
        slabs.push({ upTo: ins[0].value === '' ? 0 : parseFloat(ins[0].value), rate: rate });
      });
      slabs.sort(function (a, b) { return (a.upTo || Infinity) - (b.upTo || Infinity); });
      var b = TV.elecBill(parseFloat(units.value), slabs, parseFloat(fixed.value) || 0);
      r.innerHTML = '';
      if (!b) { r.textContent = 'Enter the units used and at least one slab rate.'; return; }
      var prev = 0;
      b.parts.forEach(function (p, i) {
        var label = slabs[i].upTo > 0 ? ('Units ' + (prev + 1) + '–' + slabs[i].upTo) : ('Units above ' + prev);
        if (p.units > 0) r.appendChild(h('p', null, label + ': ' + hFmtQ(p.units) + ' × ' + p.rate + ' = ' + fmt(p.cost)));
        prev = slabs[i].upTo > 0 ? slabs[i].upTo : prev;
      });
      if (b.fixed > 0) r.appendChild(h('p', null, 'Fixed charges: ' + fmt(b.fixed)));
      r.appendChild(h('div', { 'class': 'big' }, 'Bill estimate: ' + fmt(b.total)));
      r.appendChild(h('p', null, 'Estimate only — duty, surcharge and subsidies on a real bill can change the final amount.'));
    }
    [units, fixed].forEach(function (el) { el.addEventListener('input', upd); });
    upd();
  }

  function tChitFund(box) {
    var val = num({ value: 100000, min: 0, step: 'any' }), months = num({ value: 20, min: 1, step: '1' });
    var comm = num({ value: 5, min: 0, step: 'any' }), div = num({ value: 0, min: 0, step: 'any' }), disc = num({ value: 0, min: 0, step: 'any' });
    var row = h('div', { 'class': 'row' }); row.appendChild(field('Total chit value', val)); row.appendChild(field('Months (= members)', months)); box.appendChild(row);
    var row2 = h('div', { 'class': 'row' }); row2.appendChild(field('Organiser commission % (usually 5)', comm)); row2.appendChild(field('Average monthly dividend you expect (optional)', div)); box.appendChild(row2);
    box.appendChild(field('Expected discount % in the month you take the prize (optional)', disc));
    var r = res(box);
    function upd() {
      var c = TV.chit(parseFloat(val.value), parseFloat(months.value), parseFloat(comm.value), parseFloat(div.value), parseFloat(disc.value));
      r.innerHTML = '';
      if (!c) { r.textContent = 'Enter the chit value and the number of months.'; return; }
      r.appendChild(h('div', { 'class': 'big' }, 'Monthly payment: ' + fmt(c.monthly)));
      r.appendChild(h('p', null, 'Total you pay over the full term: ' + fmt(c.totalPaid)));
      r.appendChild(h('p', null, 'Organiser commission (estimate): ' + fmt(c.commission)));
      if (c.estDividends > 0) r.appendChild(h('p', null, 'Estimated total dividends over the term: ' + fmt(c.estDividends) + ' — dividends change with every auction, so treat this as a rough guide.'));
      if (parseFloat(disc.value) > 0) r.appendChild(h('p', null, 'If you take the prize at that discount, you receive about ' + fmt(c.prizeEst) + ' (estimate).'));
      r.appendChild(h('p', null, 'All figures are estimates. In a real chit fund the monthly dividend and the prize discount depend on each month\u2019s auction. Join only registered chit funds.'));
    }
    [val, months, comm, div, disc].forEach(function (el) { el.addEventListener('input', upd); });
    upd();
  }

  function tMoiRecord(box) {
    var KEY = 'gearqo-moi', list = hLoad(KEY, []), seq = list.length;
    var dIn = dateEntry(); dIn.value = hToday();
    var ev = txt({ placeholder: 'e.g. Housewarming, Wedding' });
    var person = txt({ placeholder: 'e.g. Kumar uncle' });
    var type = hSel([['r', 'Received'], ['g', 'Given']], 'r');
    var amt = num({ placeholder: 'Amount (if cash)', min: 0, step: 'any' });
    var gift = txt({ placeholder: 'Gift (if not cash) — e.g. Silk saree' });
    var row = h('div', { 'class': 'row' }); row.appendChild(field('Date', dIn)); row.appendChild(field('Function / event', ev)); row.appendChild(field('Person', person)); box.appendChild(row);
    var row2 = h('div', { 'class': 'row' }); row2.appendChild(field('Received or given?', type)); row2.appendChild(field('Amount', amt)); row2.appendChild(field('Gift item', gift)); box.appendChild(row2);
    box.appendChild(btn('＋ Add record', function () {
      if (!person.value.trim()) { r.textContent = 'Enter the person\u2019s name first.'; return; }
      list.push({ id: Date.now() + '_' + (seq++), d: dIn.value || hToday(), e: ev.value.trim(), p: person.value.trim(), t: type.value, a: parseFloat(amt.value) || 0, g: gift.value.trim() });
      hSave(KEY, list); person.value = ''; amt.value = ''; gift.value = ''; render();
    }));
    var search = txt({ placeholder: 'Search by name or function…' });
    box.appendChild(field('Search records', search));
    search.addEventListener('input', render);
    var listBox = h('div'); box.appendChild(listBox);
    var r = res(box);
    function render() {
      var q = (search.value || '').trim().toLowerCase();
      listBox.innerHTML = '';
      var shown = list.filter(function (e) { return !q || e.p.toLowerCase().indexOf(q) > -1 || (e.e || '').toLowerCase().indexOf(q) > -1; })
        .sort(function (a, b) { return a.d < b.d ? 1 : -1; });
      if (!shown.length) listBox.appendChild(h('p', null, list.length ? 'No records match your search.' : 'No records yet — add the first one above.'));
      shown.forEach(function (e) {
        var xr = h('div', { 'class': 'xr' });
        var when = e.d ? new Date(e.d + 'T00:00:00').toLocaleDateString('en-GB') : '';
        xr.appendChild(h('span', { 'class': 'xg' }, when + ' · ' + e.p + (e.e ? ' · ' + e.e : '') + ' · ' + (e.t === 'g' ? 'Given' : 'Received') + (e.a ? ' · ' + fmt(e.a) : '') + (e.g ? ' · ' + e.g : '')));
        var del = h('button', { 'class': 'xdel', type: 'button' }, '✕');
        del.addEventListener('click', function () { list = list.filter(function (x) { return x.id !== e.id; }); hSave(KEY, list); render(); });
        xr.appendChild(del);
        listBox.appendChild(xr);
      });
      var t = TV.moiTotals(list);
      r.innerHTML = '';
      r.appendChild(h('div', { 'class': 'big' }, 'Received: ' + fmt(t.received) + ' · Given: ' + fmt(t.given)));
      r.appendChild(h('p', null, 'Net: ' + fmt(t.net) + ' · ' + list.length + ' records saved in this browser only — nothing leaves your phone.'));
    }
    render();
  }

  function tSchoolFees(box) {
    var KEY = 'gearqo-fees', list = hLoad(KEY, []), seq = list.length;
    var title = txt({ placeholder: 'e.g. Term 2 fees — Divya' });
    var amt = num({ placeholder: 'Amount', min: 0, step: 'any' });
    var due = dateEntry();
    var row = h('div', { 'class': 'row' }); row.appendChild(field('What is due', title)); row.appendChild(field('Amount', amt)); row.appendChild(field('Due date', due)); box.appendChild(row);
    box.appendChild(btn('＋ Add reminder', function () {
      if (!title.value.trim() || !due.value) { r.textContent = 'Enter what is due and its date first.'; return; }
      list.push({ id: Date.now() + '_' + (seq++), t: title.value.trim(), a: parseFloat(amt.value) || 0, d: due.value, paid: false });
      hSave(KEY, list); title.value = ''; amt.value = ''; render();
    }));
    var listBox = h('div'); box.appendChild(listBox);
    var r = res(box);
    function render() {
      listBox.innerHTML = '';
      var today = hToday();
      var sorted = list.slice().sort(function (a, b) { return (a.paid - b.paid) || (a.d < b.d ? -1 : 1); });
      if (!sorted.length) listBox.appendChild(h('p', null, 'No reminders yet — add school fees or any bill due date above.'));
      var dueTotal = 0, dueCount = 0;
      sorted.forEach(function (e) {
        if (!e.paid) { dueTotal += e.a; dueCount++; }
        var dl = TV.daysLeft(e.d, today);
        var badge = e.paid ? 'Paid ✓' : dl < 0 ? 'Overdue by ' + (-dl) + 'd' : dl === 0 ? 'Due today' : 'Due in ' + dl + 'd';
        var cls = e.paid ? 'badge ok' : dl < 0 ? 'badge bad' : dl <= 7 ? 'badge warn' : 'badge ok';
        var xr = h('div', { 'class': 'xr' + (e.paid ? ' done' : '') });
        var cb = h('input', { type: 'checkbox' }); cb.checked = !!e.paid;
        cb.addEventListener('change', function () { e.paid = cb.checked; hSave(KEY, list); render(); });
        xr.appendChild(cb);
        xr.appendChild(h('span', { 'class': 'xg' }, e.t + (e.a ? ' — ' + fmt(e.a) : '') + ' · due ' + new Date(e.d + 'T00:00:00').toLocaleDateString('en-GB')));
        xr.appendChild(h('span', { 'class': cls }, badge));
        var del = h('button', { 'class': 'xdel', type: 'button' }, '✕');
        del.addEventListener('click', function () { list = list.filter(function (x) { return x.id !== e.id; }); hSave(KEY, list); render(); });
        xr.appendChild(del);
        listBox.appendChild(xr);
      });
      r.innerHTML = '';
      r.appendChild(h('div', { 'class': 'big' }, 'Still to pay: ' + fmt(dueTotal)));
      r.appendChild(h('p', null, dueCount + ' unpaid item(s). Reminders are saved in this browser only.'));
    }
    render();
  }

  function tLpgTracker(box) {
    var price = num({ value: 950, min: 0, step: 'any' });
    var lastDays = num({ value: 45, min: 1, step: '1' });
    var booked = dateEntry(); booked.value = hToday();
    var row = h('div', { 'class': 'row' }); row.appendChild(field('Cylinder price', price)); row.appendChild(field('Last cylinder lasted (days)', lastDays)); row.appendChild(field('This cylinder booked on', booked)); box.appendChild(row);
    var r = res(box);
    function upd() {
      var daysRunning = booked.value ? TV.daysLeft(hToday(), booked.value) : null;
      var l = TV.lpg(parseFloat(price.value), parseFloat(lastDays.value), Math.max(0, daysRunning || 0));
      r.innerHTML = '';
      if (!l || daysRunning === null || daysRunning < 0) { r.textContent = 'Enter the price, how long the last cylinder lasted, and the booking date.'; return; }
      var finish = new Date(booked.value + 'T00:00:00'); finish.setDate(finish.getDate() + (parseFloat(lastDays.value) || 0));
      r.appendChild(h('div', { 'class': 'big' }, 'Cost per day: ' + fmt(l.perDay)));
      r.appendChild(h('p', null, 'This cylinder has been running ' + daysRunning + ' day(s) — about ' + fmt(l.spent) + ' worth used so far.'));
      r.appendChild(h('p', null, 'If it lasts like the last one, expect to rebook around ' + finish.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) + '.'));
    }
    [price, lastDays, booked].forEach(function (el) { el.addEventListener('input', upd); el.addEventListener('change', upd); });
    upd();
  }

  function tBillSplitter(box) {
    var total = num({ placeholder: 'e.g. 1200', min: 0, step: 'any' });
    var tip = num({ value: 10, min: 0, step: 'any' });
    var people = num({ value: 4, min: 1, step: '1' });
    var row = h('div', { 'class': 'row' });
    row.appendChild(field('Total bill', total)); row.appendChild(field('Tip %', tip)); row.appendChild(field('People sharing', people));
    box.appendChild(row);
    var r = res(box);
    function upd() {
      var b = TV.billSplit(parseFloat(total.value), parseFloat(tip.value), parseInt(people.value, 10));
      r.innerHTML = '';
      if (!b) { r.textContent = 'Enter the bill total and how many people are sharing.'; return; }
      r.appendChild(h('div', { 'class': 'big' }, 'Each pays: ' + fmt(b.per)));
      r.appendChild(h('p', null, 'Bill ' + fmt(parseFloat(total.value) || 0) + ' + tip ' + fmt(b.tip) + ' = ' + fmt(b.grand) + ' split between ' + people.value + ' people.'));
    }
    [total, tip, people].forEach(function (el) { el.addEventListener('input', upd); });
    upd();
  }

  function tFuelCost(box) {
    var sys = hSel([['km', 'Kilometres — mileage in km per litre'], ['mi', 'Miles — mileage in miles per gallon']], 'km');
    var dist = num({ placeholder: 'e.g. 300', min: 0, step: 'any' });
    var eff = num({ placeholder: 'e.g. 15', min: 0, step: 'any' });
    var price = num({ placeholder: 'e.g. 100', min: 0, step: 'any' });
    box.appendChild(field('Units', sys));
    var row = h('div', { 'class': 'row' });
    row.appendChild(field('Trip distance', dist)); row.appendChild(field('Vehicle mileage (distance per fuel unit)', eff)); row.appendChild(field('Fuel price (per litre / gallon)', price));
    box.appendChild(row);
    var r = res(box);
    function upd() {
      var f = TV.fuelTrip(parseFloat(dist.value), parseFloat(eff.value), parseFloat(price.value));
      r.innerHTML = '';
      if (!f) { r.textContent = 'Enter the distance, your vehicle\u2019s mileage and the fuel price.'; return; }
      var fu = sys.value === 'km' ? 'litres' : 'gallons', du = sys.value === 'km' ? 'km' : 'mile';
      r.appendChild(h('div', { 'class': 'big' }, 'Trip cost: ' + fmt(f.cost)));
      r.appendChild(h('p', null, 'Fuel needed: ' + hFmtQ(f.fuel) + ' ' + fu + ' · Running cost: ' + hFmtQ(f.perDist) + ' per ' + du + '.'));
    }
    [sys, dist, eff, price].forEach(function (el) { el.addEventListener('input', upd); el.addEventListener('change', upd); });
    upd();
  }

  function tLandConverter(box) {
    var val = num({ value: 1, min: 0, step: 'any' });
    var unit = hSel([['sqft', 'Square feet'], ['sqm', 'Square metres'], ['sqyd', 'Square yards'], ['cent', 'Cent'], ['gunta', 'Gunta'], ['acre', 'Acre'], ['hectare', 'Hectare']], 'acre');
    var row = h('div', { 'class': 'row' }); row.appendChild(field('Area', val)); row.appendChild(field('Unit', unit)); box.appendChild(row);
    var r = res(box);
    var NAMES = { sqft: 'Square feet', sqm: 'Square metres', sqyd: 'Square yards', cent: 'Cents', gunta: 'Guntas', acre: 'Acres', hectare: 'Hectares' };
    function upd() {
      var o = TV.landConvert(parseFloat(val.value), unit.value);
      r.innerHTML = '';
      if (!o) { r.textContent = 'Enter the area to convert.'; return; }
      Object.keys(NAMES).forEach(function (k) {
        r.appendChild(h('p', null, NAMES[k] + ': ' + (Math.round(o[k] * 10000) / 10000).toLocaleString('en-US')));
      });
      r.appendChild(h('p', null, '1 acre = 100 cents = 43,560 sq ft · 1 cent = 435.6 sq ft · 1 gunta = 1,089 sq ft. Land records can use local variations — verify important deals with official documents.'));
    }
    [val, unit].forEach(function (el) { el.addEventListener('input', upd); el.addEventListener('change', upd); });
    upd();
  }

  function tRentAffordability(box) {
    var inc = num({ placeholder: 'e.g. 50000', min: 0, step: 'any' });
    var rent = num({ placeholder: 'Optional — the rent you are considering', min: 0, step: 'any' });
    box.appendChild(field('Monthly income (after tax)', inc));
    box.appendChild(field('Rent you pay / are considering (optional)', rent));
    var r = res(box);
    function upd() {
      var g = TV.rentGuide(parseFloat(inc.value));
      r.innerHTML = '';
      if (!g) { r.textContent = 'Enter your monthly income.'; return; }
      r.appendChild(h('div', { 'class': 'big' }, 'Comfortable rent: up to ' + fmt(g.p30)));
      r.appendChild(h('p', null, 'Careful budget (25% of income): ' + fmt(g.p25) + ' · Common guideline (30%): ' + fmt(g.p30) + ' · Stretch limit (40%): ' + fmt(g.p40)));
      var rv = parseFloat(rent.value);
      if (rv > 0) {
        var pct = TV.r2(rv / parseFloat(inc.value) * 100);
        var verdict = pct <= 30 ? 'That rent sits inside the comfortable 30% guideline.' : pct <= 40 ? 'That rent is a stretch — possible, but savings will be tight.' : 'That rent is over 40% of income — most budgets find this hard to sustain.';
        r.appendChild(h('p', null, 'Your rent is ' + pct + '% of your income. ' + verdict));
      }
      r.appendChild(h('p', null, 'The 30% figure is a common budgeting guideline, not financial advice — your other costs matter too.'));
    }
    [inc, rent].forEach(function (el) { el.addEventListener('input', upd); });
    upd();
  }

  function tElecCost(box) {
    var APPL = [['1500', 'Air conditioner (about 1.5 ton)'], ['2000', 'Water heater / geyser'], ['1200', 'Microwave oven'], ['1000', 'Iron'], ['500', 'Washing machine'], ['150', 'Refrigerator'], ['100', 'Television'], ['75', 'Ceiling fan'], ['9', 'LED bulb'], ['0', 'Custom — type the watts myself']];
    var appl = hSel(APPL, '1500');
    var watts = num({ value: 1500, min: 0, step: 'any' });
    var hours = num({ value: 8, min: 0, step: 'any' });
    var days = num({ value: 30, min: 0, step: 'any' });
    var rate = num({ value: 6, min: 0, step: 'any' });
    box.appendChild(field('Appliance', appl));
    appl.addEventListener('change', function () { if (appl.value !== '0') { watts.value = appl.value; upd(); } });
    var row = h('div', { 'class': 'row' }); row.appendChild(field('Power (watts)', watts)); row.appendChild(field('Hours used per day', hours)); box.appendChild(row);
    var row2 = h('div', { 'class': 'row' }); row2.appendChild(field('Days per month', days)); row2.appendChild(field('Electricity rate (per unit / kWh)', rate)); box.appendChild(row2);
    var r = res(box);
    function upd() {
      var c = TV.applianceCost(parseFloat(watts.value), parseFloat(hours.value), parseFloat(days.value), parseFloat(rate.value));
      r.innerHTML = '';
      if (!c) { r.textContent = 'Enter the watts, hours and rate.'; return; }
      r.appendChild(h('div', { 'class': 'big' }, 'Cost: ' + fmt(c.cost) + ' / month'));
      r.appendChild(h('p', null, 'Uses ' + hFmtQ(c.units) + ' units (kWh) in ' + days.value + ' days — about ' + fmt(c.perDay) + ' per day. Check the watt rating on the appliance label for a closer figure.'));
    }
    [watts, hours, days, rate].forEach(function (el) { el.addEventListener('input', upd); });
    upd();
  }

  function tMarks(box) {
    var rowsBox = h('div'); box.appendChild(rowsBox);
    function addRow(name, obt, max) {
      var r = h('div', { 'class': 'row' });
      var ni = txt({ value: name || '', placeholder: 'Subject' });
      var oi = num({ value: obt, placeholder: 'Got', min: 0, step: 'any', style: 'max-width:110px' });
      var mi = num({ value: max, placeholder: 'Out of', min: 0, step: 'any', style: 'max-width:110px' });
      var del = btn('✕', function () { r.remove(); upd(); });
      [ni, oi, mi].forEach(function (el) { el.addEventListener('input', upd); });
      r.appendChild(field('Subject', ni)); r.appendChild(field('Marks got', oi)); r.appendChild(field('Out of', mi)); r.appendChild(del);
      rowsBox.appendChild(r);
    }
    addRow('', '', 100); addRow('', '', 100); addRow('', '', 100);
    box.appendChild(btn('＋ Add subject', function () { addRow('', '', 100); }));
    var r = res(box);
    function upd() {
      var obt = 0, tot = 0, n = 0;
      rowsBox.querySelectorAll('.row').forEach(function (row) {
        var ins = row.querySelectorAll('input');
        var o = parseFloat(ins[1].value), m = parseFloat(ins[2].value);
        if (m > 0) { tot += m; obt += Math.min(Math.max(o || 0, 0), m); n++; }
      });
      var mk = TV.marks(obt, tot);
      r.innerHTML = '';
      if (!mk || n === 0) { r.textContent = 'Enter marks for at least one subject.'; return; }
      r.appendChild(h('div', { 'class': 'big' }, hFmtQ(mk.pct) + '%'));
      r.appendChild(h('p', null, 'Total: ' + hFmtQ(obt) + ' out of ' + hFmtQ(tot) + ' across ' + n + ' subject(s) · Grade on the common scale: ' + mk.grade + ' (A+ ≥ 90, A ≥ 80, B+ ≥ 70, B ≥ 60, C ≥ 50, D ≥ 40 — schools and boards vary).'));
    }
    upd();
  }

  function tAttendance(box) {
    var att = num({ placeholder: 'e.g. 45', min: 0, step: '1' });
    var tot = num({ placeholder: 'e.g. 50', min: 0, step: '1' });
    var target = num({ value: 75, min: 1, step: 'any' });
    var row = h('div', { 'class': 'row' }); row.appendChild(field('Classes attended', att)); row.appendChild(field('Classes held so far', tot)); row.appendChild(field('Target %', target)); box.appendChild(row);
    var r = res(box);
    function upd() {
      var a = TV.attendance(parseFloat(att.value), parseFloat(tot.value), parseFloat(target.value));
      r.innerHTML = '';
      if (!a) { r.textContent = 'Enter classes attended and held (attended cannot be more than held).'; return; }
      r.appendChild(h('div', { 'class': 'big' }, 'Attendance: ' + hFmtQ(a.pct) + '%'));
      if (a.need > 0) r.appendChild(h('p', null, 'To reach ' + target.value + '% you must attend the next ' + a.need + ' class(es) without missing any.'));
      else r.appendChild(h('p', null, 'You are at or above ' + target.value + '%. You can miss up to ' + a.canMiss + ' more class(es) and stay at or above the target.'));
    }
    [att, tot, target].forEach(function (el) { el.addEventListener('input', upd); });
    upd();
  }

  function tFreelanceRate(box) {
    var target = num({ placeholder: 'e.g. 80000', min: 0, step: 'any' });
    var days = num({ value: 20, min: 1, step: 'any' });
    var buffer = num({ value: 20, min: 0, step: 'any' });
    box.appendChild(field('Monthly income you want to take home', target));
    var row = h('div', { 'class': 'row' }); row.appendChild(field('Billable days per month', days)); row.appendChild(field('Add % for tax, holidays & gaps', buffer)); box.appendChild(row);
    var r = res(box);
    function upd() {
      var d = TV.dayRate(parseFloat(target.value), parseFloat(days.value), parseFloat(buffer.value));
      r.innerHTML = '';
      if (!d) { r.textContent = 'Enter your target monthly income and billable days.'; return; }
      r.appendChild(h('div', { 'class': 'big' }, 'Day rate: ' + fmt(d.day)));
      r.appendChild(h('p', null, 'Hourly rate (8-hour day): ' + fmt(d.hour) + ' · Weekly rate (5 days): ' + fmt(d.week)));
      r.appendChild(h('p', null, 'You need to bill ' + fmt(d.need) + ' a month (target + buffer) across ' + days.value + ' billable days.'));
    }
    [target, days, buffer].forEach(function (el) { el.addEventListener('input', upd); });
    upd();
  }

  /* ---------- office tools: tax maths + spreadsheet engine (2026-12-24) ---------- */
  TV.taxCalc = function (amount, ratePct, mode, split) {
    if (!(amount > 0) || !(ratePct >= 0)) return null;
    var base, tax, total;
    if (mode === 'remove') { total = amount; base = amount / (1 + ratePct / 100); tax = total - base; }
    else { base = amount; tax = amount * ratePct / 100; total = base + tax; }
    var parts = null;
    if (split === 'intra') { var half = tax / 2; parts = [['CGST', ratePct / 2, half], ['SGST', ratePct / 2, half]]; }
    else if (split === 'inter') { parts = [['IGST', ratePct, tax]]; }
    return { base: TV.r2(base), tax: TV.r2(tax), total: TV.r2(total), parts: parts ? parts.map(function (p) { return [p[0], p[1], TV.r2(p[2])]; }) : null };
  };

  /* Spreadsheet formula engine: numbers, strings, cell refs, ranges, + - * / ^ %,
     comparisons (= <> < > <= >=) and SUM / AVERAGE / MIN / MAX / COUNT / COUNTA / IF / ROUND / ABS. */
  TV.sheetCompute = function (cells) {
    function colNum(col) { var n = 0; for (var i = 0; i < col.length; i++) n = n * 26 + (col.charCodeAt(i) - 64); return n; }
    function colName(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
    function tokenize(src) {
      var toks = [], i = 0, c;
      while (i < src.length) {
        c = src.charAt(i);
        if (c === ' ' || c === '\t') { i++; continue; }
        if (c === '"') { var j = src.indexOf('"', i + 1); if (j < 0) throw { e: '#VALUE!' }; toks.push({ t: 'str', v: src.slice(i + 1, j) }); i = j + 1; continue; }
        if (/[0-9.]/.test(c)) { var m = /^[0-9]*\.?[0-9]+/.exec(src.slice(i)); toks.push({ t: 'num', v: parseFloat(m[0]) }); i += m[0].length; continue; }
        if (/[A-Za-z]/.test(c)) { var m2 = /^[A-Za-z]+[0-9]*/.exec(src.slice(i)); toks.push({ t: 'id', v: m2[0].toUpperCase() }); i += m2[0].length; continue; }
        var two = src.substr(i, 2);
        if (two === '<=' || two === '>=' || two === '<>') { toks.push({ t: 'op', v: two }); i += 2; continue; }
        if ('+-*/^%(),:=<>'.indexOf(c) >= 0) { toks.push({ t: 'op', v: c }); i++; continue; }
        throw { e: '#VALUE!' };
      }
      return toks;
    }
    function parse(src) {
      var toks = tokenize(src), pos = 0;
      function peek() { return toks[pos]; }
      function next() { return toks[pos++]; }
      function expect(op) { var t = next(); if (!t || t.v !== op) throw { e: '#VALUE!' }; }
      function parseExpr() { return parseCmp(); }
      function parseCmp() {
        var l = parseAdd();
        var t = peek();
        if (t && t.t === 'op' && ['=', '<>', '<', '>', '<=', '>='].indexOf(t.v) >= 0) { next(); var r = parseAdd(); return { k: 'cmp', op: t.v, l: l, r: r }; }
        return l;
      }
      function parseAdd() { var l = parseMul(); while (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) { var op = next().v; l = { k: 'bin', op: op, l: l, r: parseMul() }; } return l; }
      function parseMul() { var l = parsePow(); while (peek() && peek().t === 'op' && (peek().v === '*' || peek().v === '/' || peek().v === '%')) { var op = next().v; l = { k: 'bin', op: op, l: l, r: parsePow() }; } return l; }
      function parsePow() { var l = parseUnary(); if (peek() && peek().t === 'op' && peek().v === '^') { next(); return { k: 'bin', op: '^', l: l, r: parsePow() }; } return l; }
      function parseUnary() { var t = peek(); if (t && t.t === 'op' && (t.v === '-' || t.v === '+')) { next(); return { k: 'un', op: t.v, x: parseUnary() }; } return parsePrim(); }
      function parsePrim() {
        var t = next(); if (!t) throw { e: '#VALUE!' };
        if (t.t === 'num') return { k: 'num', v: t.v };
        if (t.t === 'str') return { k: 'str', v: t.v };
        if (t.t === 'op' && t.v === '(') { var e = parseExpr(); expect(')'); return e; }
        if (t.t === 'id') {
          var nt = peek();
          if (nt && nt.t === 'op' && nt.v === '(') {
            next(); var args = [];
            if (!(peek() && peek().t === 'op' && peek().v === ')')) { args.push(parseExpr()); while (peek() && peek().t === 'op' && peek().v === ',') { next(); args.push(parseExpr()); } }
            expect(')');
            return { k: 'call', name: t.v, args: args };
          }
          if (!/^[A-Z]+[0-9]+$/.test(t.v)) throw { e: '#NAME?' };
          if (nt && nt.t === 'op' && nt.v === ':') {
            next(); var t2 = next();
            if (!t2 || t2.t !== 'id' || !/^[A-Z]+[0-9]+$/.test(t2.v)) throw { e: '#REF!' };
            return { k: 'range', a: t.v, b: t2.v };
          }
          return { k: 'ref', ref: t.v };
        }
        throw { e: '#VALUE!' };
      }
      var ast = parseExpr();
      if (pos < toks.length) throw { e: '#VALUE!' };
      return ast;
    }
    var cache = {}, visiting = {};
    function numOf(v) {
      if (typeof v === 'number') return v;
      if (v === '' || v == null) return 0;
      var n = Number(v); if (isNaN(n)) throw { e: '#VALUE!' }; return n;
    }
    function rangeRefs(a, b) {
      var ma = /^([A-Z]+)([0-9]+)$/.exec(a), mb = /^([A-Z]+)([0-9]+)$/.exec(b);
      var c1 = colNum(ma[1]), r1 = +ma[2], c2 = colNum(mb[1]), r2 = +mb[2];
      var refs = [], c, r;
      for (c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) for (r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) refs.push(colName(c) + r);
      return refs;
    }
    function getCell(ref) {
      if (Object.prototype.hasOwnProperty.call(cache, ref)) return cache[ref];
      if (visiting[ref]) throw { e: '#CYCLE!' };
      var raw = cells[ref], v;
      if (raw == null || raw === '') { v = ''; }
      else if (typeof raw === 'string' && raw.charAt(0) === '=') {
        visiting[ref] = 1;
        try { v = evalNode(parse(raw.slice(1))); } catch (err) { v = (err && err.e) || '#VALUE!'; }
        delete visiting[ref];
      } else if (typeof raw === 'number') { v = raw; }
      else { var n = Number(raw); v = (String(raw).trim() !== '' && !isNaN(n)) ? n : raw; }
      cache[ref] = v; return v;
    }
    function evalNode(node) {
      var i, v;
      if (node.k === 'num') return node.v;
      if (node.k === 'str') return node.v;
      if (node.k === 'ref') return getCell(node.ref);
      if (node.k === 'range') throw { e: '#VALUE!' };
      if (node.k === 'un') { v = numOf(evalNode(node.x)); return node.op === '-' ? -v : v; }
      if (node.k === 'bin') {
        var l = numOf(evalNode(node.l)), r = numOf(evalNode(node.r));
        if (node.op === '+') return l + r;
        if (node.op === '-') return l - r;
        if (node.op === '*') return l * r;
        if (node.op === '/') { if (r === 0) throw { e: '#DIV/0!' }; return l / r; }
        if (node.op === '%') { if (r === 0) throw { e: '#DIV/0!' }; return l % r; }
        if (node.op === '^') return Math.pow(l, r);
      }
      if (node.k === 'cmp') {
        var a = evalNode(node.l), b = evalNode(node.r);
        if (typeof a === 'string' && typeof b === 'string') { a = a.toLowerCase(); b = b.toLowerCase(); }
        else { a = (a === '' ? 0 : a); b = (b === '' ? 0 : b); if (typeof a !== 'number') a = Number(a); if (typeof b !== 'number') b = Number(b); }
        var res = node.op === '=' ? a === b : node.op === '<>' ? a !== b : node.op === '<' ? a < b : node.op === '>' ? a > b : node.op === '<=' ? a <= b : a >= b;
        return res ? 1 : 0;
      }
      if (node.k === 'call') {
        var name = node.name;
        if (name === 'IF') {
          var cond = evalNode(node.args[0]);
          var truth = (typeof cond === 'number') ? cond !== 0 : (typeof cond === 'string' ? cond !== '' : !!cond);
          if (truth) return node.args.length > 1 ? evalNode(node.args[1]) : 1;
          return node.args.length > 2 ? evalNode(node.args[2]) : 0;
        }
        if (name === 'ROUND') { var x = numOf(evalNode(node.args[0])), d = node.args.length > 1 ? numOf(evalNode(node.args[1])) : 0; var f = Math.pow(10, d); return Math.round(x * f) / f; }
        if (name === 'ABS') return Math.abs(numOf(evalNode(node.args[0])));
        var vals = [], nums = [];
        node.args.forEach(function (arg) {
          if (arg.k === 'range') { rangeRefs(arg.a, arg.b).forEach(function (ref) { vals.push(getCell(ref)); }); }
          else vals.push(evalNode(arg));
        });
        vals.forEach(function (val) { if (typeof val === 'number') nums.push(val); });
        if (name === 'SUM') { var s = 0; nums.forEach(function (n) { s += n; }); return s; }
        if (name === 'COUNT') return nums.length;
        if (name === 'COUNTA') { var c2 = 0; vals.forEach(function (val) { if (val !== '' && val != null) c2++; }); return c2; }
        if (name === 'AVERAGE') { if (!nums.length) throw { e: '#DIV/0!' }; var s2 = 0; nums.forEach(function (n) { s2 += n; }); return s2 / nums.length; }
        if (name === 'MIN') return nums.length ? Math.min.apply(null, nums) : 0;
        if (name === 'MAX') return nums.length ? Math.max.apply(null, nums) : 0;
        throw { e: '#NAME?' };
      }
      throw { e: '#VALUE!' };
    }
    var out = {}, key;
    for (key in cells) { try { out[key] = getCell(key); } catch (err) { out[key] = (err && err.e) || '#VALUE!'; } }
    return out;
  };

  /* ---------- PDF Toolkit (pdf-lib + PDF.js, both loaded by the tool page) ---------- */
  function tPdfToolkit(box) {
    var out = res(box);
    var op = h('select');
    [['merge', 'Merge PDFs — join several PDFs into one'], ['split', 'Split / Extract pages — keep only the pages you choose'], ['rotate', 'Rotate pages'], ['img2pdf', 'Images to PDF'], ['pdf2img', 'PDF to Images'], ['numbers', 'Add page numbers'], ['watermark', 'Add a text watermark']].forEach(function (o) { op.appendChild(h('option', { value: o[0] }, o[1])); });
    box.appendChild(field('What do you want to do?', op));
    var panel = h('div');
    box.appendChild(panel);
    function libFail(name) { out.textContent = 'The ' + name + ' library could not be loaded. Please check your internet connection and reload this page, then try again.'; }
    function saveBytes(bytes, name) {
      var url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      download(url, name); setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    }
    function parseRanges(text, max) {
      var keep = [], seen = {};
      text.split(',').forEach(function (part) {
        part = part.trim(); if (!part) return;
        var m = /^(\d+)\s*-\s*(\d+)$/.exec(part), a, b, i;
        if (m) { a = +m[1]; b = +m[2]; } else if (/^\d+$/.test(part)) { a = b = +part; } else throw new Error('bad');
        if (a < 1 || b < a || b > max) throw new Error('range');
        for (i = a; i <= b; i++) if (!seen[i]) { seen[i] = 1; keep.push(i - 1); }
      });
      return keep;
    }
    function fileInput(accept, multiple) { var f = h('input', { type: 'file', accept: accept }); if (multiple) f.setAttribute('multiple', 'multiple'); return f; }
    function build() {
      panel.innerHTML = ''; out.innerHTML = '';
      var v = op.value;
      if (v === 'merge') {
        var f = fileInput('application/pdf,.pdf', true);
        var note = h('p', null, 'Files are joined in the order you select them.');
        f.addEventListener('change', function () { note.textContent = f.files.length ? f.files.length + ' PDF(s) selected.' : 'No files selected yet.'; });
        panel.appendChild(field('Choose 2 or more PDF files', f)); panel.appendChild(note);
        panel.appendChild(btn('Merge PDFs', function () {
          if (!window.PDFLib) { libFail('PDF'); return; }
          if (f.files.length < 2) { out.textContent = 'Please choose at least two PDF files to merge.'; return; }
          out.textContent = 'Merging…';
          var merged; var chain = window.PDFLib.PDFDocument.create();
          chain.then(function (doc) {
            merged = doc;
            var seq = Promise.resolve();
            Array.prototype.forEach.call(f.files, function (file) {
              seq = seq.then(function () {
                return file.arrayBuffer().then(function (buf) { return window.PDFLib.PDFDocument.load(buf); }).then(function (src) {
                  return merged.copyPages(src, src.getPageIndices()).then(function (pages) { pages.forEach(function (p) { merged.addPage(p); }); });
                });
              });
            });
            return seq;
          }).then(function () { return merged.save(); }).then(function (bytes) {
            saveBytes(bytes, 'gearqo-merged.pdf');
            out.textContent = 'Done — merged ' + f.files.length + ' files into one PDF with ' + merged.getPageCount() + ' pages.';
          }).catch(function () { out.textContent = 'Sorry — one of those files could not be read as a PDF.'; });
        }));
      }
      if (v === 'split') {
        var f2 = fileInput('application/pdf,.pdf', false);
        var pages = txt({ placeholder: 'e.g. 1-3, 5, 8-10' });
        panel.appendChild(field('Choose a PDF file', f2));
        panel.appendChild(field('Pages to keep (ranges like 1-3, 5, 8-10)', pages));
        panel.appendChild(btn('Extract pages', function () {
          if (!window.PDFLib) { libFail('PDF'); return; }
          if (!f2.files.length) { out.textContent = 'Please choose a PDF file first.'; return; }
          out.textContent = 'Working…';
          f2.files[0].arrayBuffer().then(function (buf) { return window.PDFLib.PDFDocument.load(buf); }).then(function (src) {
            var idx;
            try { idx = parseRanges(pages.value, src.getPageCount()); } catch (e) { out.textContent = 'Those page numbers do not fit this PDF (it has ' + src.getPageCount() + ' pages). Use ranges like 1-3, 5, 8-10.'; return null; }
            if (!idx.length) { out.textContent = 'Please type the pages to keep, like 1-3, 5.'; return null; }
            return window.PDFLib.PDFDocument.create().then(function (doc) {
              return doc.copyPages(src, idx).then(function (ps) { ps.forEach(function (p) { doc.addPage(p); }); return doc.save(); }).then(function (bytes) {
                saveBytes(bytes, 'gearqo-pages.pdf');
                out.textContent = 'Done — extracted ' + idx.length + ' page(s) into a new PDF.';
              });
            });
          }).catch(function () { out.textContent = 'Sorry — that PDF could not be read.'; });
        }));
      }
      if (v === 'rotate') {
        var f3 = fileInput('application/pdf,.pdf', false);
        var ang = h('select'); [['90', '90° clockwise'], ['180', '180°'], ['270', '90° anti-clockwise']].forEach(function (o) { ang.appendChild(h('option', { value: o[0] }, o[1])); });
        var pg = txt({ placeholder: 'Leave empty for all pages, or e.g. 1-2, 4' });
        panel.appendChild(field('Choose a PDF file', f3));
        panel.appendChild(field('Rotation', ang));
        panel.appendChild(field('Pages to rotate', pg));
        panel.appendChild(btn('Rotate pages', function () {
          if (!window.PDFLib) { libFail('PDF'); return; }
          if (!f3.files.length) { out.textContent = 'Please choose a PDF file first.'; return; }
          out.textContent = 'Working…';
          f3.files[0].arrayBuffer().then(function (buf) { return window.PDFLib.PDFDocument.load(buf); }).then(function (doc) {
            var idx;
            if (pg.value.trim()) { try { idx = parseRanges(pg.value, doc.getPageCount()); } catch (e) { out.textContent = 'Those page numbers do not fit this PDF (it has ' + doc.getPageCount() + ' pages).'; return; } }
            else idx = doc.getPageIndices();
            var delta = parseInt(ang.value, 10);
            idx.forEach(function (i) { var page = doc.getPage(i); page.setRotation(window.PDFLib.degrees((page.getRotation().angle + delta) % 360)); });
            doc.save().then(function (bytes) { saveBytes(bytes, 'gearqo-rotated.pdf'); out.textContent = 'Done — rotated ' + idx.length + ' page(s) by ' + delta + '°.'; });
          }).catch(function () { out.textContent = 'Sorry — that PDF could not be read.'; });
        }));
      }
      if (v === 'img2pdf') {
        var f4 = fileInput('image/*', true);
        var size = h('select'); [['fit', 'Page fits each image'], ['a4', 'A4 pages (image fitted inside)']].forEach(function (o) { size.appendChild(h('option', { value: o[0] }, o[1])); });
        panel.appendChild(field('Choose images (JPG / PNG / WEBP…)', f4));
        panel.appendChild(field('Page size', size));
        panel.appendChild(btn('Make PDF', function () {
          if (!window.PDFLib) { libFail('PDF'); return; }
          if (!f4.files.length) { out.textContent = 'Please choose at least one image.'; return; }
          out.textContent = 'Building your PDF…';
          var PDFD = window.PDFLib.PDFDocument, doc;
          PDFD.create().then(function (d) {
            doc = d;
            var seq = Promise.resolve();
            Array.prototype.forEach.call(f4.files, function (file) {
              seq = seq.then(function () {
                return file.arrayBuffer().then(function (buf) {
                  var t = (file.type || '').toLowerCase();
                  if (t.indexOf('png') > -1) return doc.embedPng(buf);
                  if (t.indexOf('jpeg') > -1 || t.indexOf('jpg') > -1) return doc.embedJpg(buf);
                  return new Promise(function (resolve, reject) {
                    var url = URL.createObjectURL(file), img = new Image();
                    img.onload = function () {
                      var cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
                      cv.getContext('2d').drawImage(img, 0, 0);
                      cv.toBlob(function (b) { URL.revokeObjectURL(url); if (!b) { reject(new Error('img')); return; } b.arrayBuffer().then(function (pb) { resolve(doc.embedPng(pb)); }, reject); }, 'image/png');
                    };
                    img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('img')); };
                    img.src = url;
                  });
                }).then(function (emb) {
                  if (size.value === 'a4') {
                    var page = doc.addPage([595.28, 841.89]);
                    var sc = Math.min((595.28 - 72) / emb.width, (841.89 - 72) / emb.height);
                    var w = emb.width * sc, hh = emb.height * sc;
                    page.drawImage(emb, { x: (595.28 - w) / 2, y: (841.89 - hh) / 2, width: w, height: hh });
                  } else {
                    var page2 = doc.addPage([emb.width, emb.height]);
                    page2.drawImage(emb, { x: 0, y: 0, width: emb.width, height: emb.height });
                  }
                });
              });
            });
            return seq;
          }).then(function () { return doc.save(); }).then(function (bytes) {
            saveBytes(bytes, 'gearqo-images.pdf');
            out.textContent = 'Done — your PDF (' + doc.getPageCount() + ' page(s)) has downloaded.';
          }).catch(function () { out.textContent = 'Sorry — one of those images could not be added.'; });
        }));
      }
      if (v === 'pdf2img') {
        var f5 = fileInput('application/pdf,.pdf', false);
        var fmt = h('select'); fmt.appendChild(h('option', { value: 'image/png' }, 'PNG')); fmt.appendChild(h('option', { value: 'image/jpeg' }, 'JPG'));
        panel.appendChild(field('Choose a PDF file', f5));
        panel.appendChild(field('Image format', fmt));
        panel.appendChild(btn('Convert pages to images', function () {
          if (!window.pdfjsLib) { libFail('PDF viewer'); return; }
          if (!f5.files.length) { out.textContent = 'Please choose a PDF file first.'; return; }
          out.textContent = 'Reading your PDF…';
          f5.files[0].arrayBuffer().then(function (buf) { return window.pdfjsLib.getDocument({ data: buf }).promise; }).then(function (pdf) {
            out.innerHTML = '';
            var total = Math.min(pdf.numPages, 50);
            var chain = Promise.resolve();
            function mkPage(p) {
              chain = chain.then(function () {
                return pdf.getPage(p).then(function (page) {
                  var vp = page.getViewport({ scale: 2 });
                  var cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
                  return page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise.then(function () {
                    var type = fmt.value, ext = type === 'image/png' ? 'png' : 'jpg';
                    var url = cv.toDataURL(type, 0.92);
                    var wrap = h('div');
                    wrap.appendChild(h('img', { src: url, style: 'max-width:100%;border:1px solid #333;border-radius:8px' }));
                    var pp = h('p'); pp.appendChild(h('a', { href: url, download: 'page-' + p + '.' + ext, 'class': 'btn' }, 'Download page ' + p)); wrap.appendChild(pp);
                    out.appendChild(wrap);
                  });
                });
              });
            }
            for (var p = 1; p <= total; p++) mkPage(p);
            chain.then(function () {
              var msg = 'Done — ' + total + ' page(s) converted.' + (pdf.numPages > 50 ? ' (Only the first 50 pages were converted.)' : '');
              out.insertBefore(h('p', null, msg), out.firstChild);
            });
          }).catch(function () { out.textContent = 'Sorry — that PDF could not be read.'; });
        }));
      }
      if (v === 'numbers') {
        var f6 = fileInput('application/pdf,.pdf', false);
        var pos = h('select'); [['bc', 'Bottom centre'], ['bl', 'Bottom left'], ['br', 'Bottom right'], ['tc', 'Top centre']].forEach(function (o) { pos.appendChild(h('option', { value: o[0] }, o[1])); });
        var start = num({ value: '1', min: '0', step: '1' });
        panel.appendChild(field('Choose a PDF file', f6));
        panel.appendChild(field('Position', pos));
        panel.appendChild(field('Start numbering from', start));
        panel.appendChild(btn('Add page numbers', function () {
          if (!window.PDFLib) { libFail('PDF'); return; }
          if (!f6.files.length) { out.textContent = 'Please choose a PDF file first.'; return; }
          out.textContent = 'Working…';
          f6.files[0].arrayBuffer().then(function (buf) { return window.PDFLib.PDFDocument.load(buf); }).then(function (doc) {
            return doc.embedFont(window.PDFLib.StandardFonts.Helvetica).then(function (font) {
              var first = parseInt(start.value, 10); if (isNaN(first)) first = 1;
              doc.getPages().forEach(function (page, i) {
                var label = String(first + i), size = 10;
                var w = page.getWidth(), tw = font.widthOfTextAtSize(label, size);
                var x = pos.value === 'bl' ? 36 : pos.value === 'br' ? w - 36 - tw : (w - tw) / 2;
                var y = pos.value === 'tc' ? page.getHeight() - 28 : 22;
                page.drawText(label, { x: x, y: y, size: size, font: font, color: window.PDFLib.rgb(0.35, 0.35, 0.35) });
              });
              return doc.save();
            }).then(function (bytes) { saveBytes(bytes, 'gearqo-numbered.pdf'); out.textContent = 'Done — page numbers added to ' + doc.getPageCount() + ' page(s).'; });
          }).catch(function () { out.textContent = 'Sorry — that PDF could not be read.'; });
        }));
      }
      if (v === 'watermark') {
        var f7 = fileInput('application/pdf,.pdf', false);
        var wm = txt({ value: 'CONFIDENTIAL', placeholder: 'Watermark text' });
        var opa = h('input', { type: 'range', min: '0.05', max: '0.6', step: '0.05', value: '0.18' });
        panel.appendChild(field('Choose a PDF file', f7));
        panel.appendChild(field('Watermark text', wm));
        panel.appendChild(field('How faint? (move right for stronger)', opa));
        panel.appendChild(btn('Add watermark', function () {
          if (!window.PDFLib) { libFail('PDF'); return; }
          if (!f7.files.length) { out.textContent = 'Please choose a PDF file first.'; return; }
          var text = wm.value.trim(); if (!text) { out.textContent = 'Please type the watermark text.'; return; }
          out.textContent = 'Working…';
          f7.files[0].arrayBuffer().then(function (buf) { return window.PDFLib.PDFDocument.load(buf); }).then(function (doc) {
            return doc.embedFont(window.PDFLib.StandardFonts.HelveticaBold).then(function (font) {
              var size = 42, o = parseFloat(opa.value);
              doc.getPages().forEach(function (page) {
                var w = page.getWidth(), hh = page.getHeight();
                var tw = font.widthOfTextAtSize(text, size);
                page.drawText(text, { x: (w - tw) / 2, y: hh / 2, size: size, font: font, color: window.PDFLib.rgb(0.55, 0.1, 0.1), opacity: o, rotate: window.PDFLib.degrees(35) });
              });
              return doc.save();
            }).then(function (bytes) { saveBytes(bytes, 'gearqo-watermarked.pdf'); out.textContent = 'Done — watermark added to ' + doc.getPageCount() + ' page(s).'; });
          }).catch(function () { out.textContent = 'Sorry — that PDF could not be read (or the text uses characters the standard font cannot draw).'; });
        }));
      }
    }
    op.addEventListener('change', build);
    build();
  }

  /* ---------- Spreadsheet (own grid + formula engine, SheetJS for xlsx) ---------- */
  function tSpreadsheet(box) {
    var out = res(box);
    var NC = 14, NR = 40;
    function colName(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
    var raw = {}, inputs = {}, sel = 'A1', computed = {};
    var tpl = h('select');
    [['blank', 'Blank sheet'], ['uae', 'UAE VAT Record template'], ['india', 'India GST Record template'], ['tax', 'Tax Record template (generic)']].forEach(function (o) { tpl.appendChild(h('option', { value: o[0] }, o[1])); });
    var openF = h('input', { type: 'file', accept: '.xlsx,.csv,.xls' });
    var toolbar = h('div', { 'class': 'row' });
    toolbar.appendChild(field('Start from', tpl));
    toolbar.appendChild(field('Open a file (.xlsx / .csv)', openF));
    box.appendChild(toolbar);
    var btnRow = h('div');
    btnRow.appendChild(btn('Export CSV', function () { doExport('csv'); }));
    btnRow.appendChild(btn('Export Excel (.xlsx)', function () { doExport('xlsx'); }));
    btnRow.appendChild(btn('Clear sheet', function () { if (window.confirm('Clear the whole sheet?')) { raw = {}; refreshAll(); out.textContent = 'Sheet cleared.'; } }));
    box.appendChild(btnRow);
    var addr = h('span', { 'class': 'addr' }, 'A1');
    var bar = h('input', { type: 'text', 'class': 'fbarin', placeholder: 'Type a value or a formula like =SUM(A1:A5)' });
    var fbar = h('div', { 'class': 'fbar' }); fbar.appendChild(addr); fbar.appendChild(bar);
    box.appendChild(fbar);
    var wrap = h('div', { 'class': 'sheetwrap' });
    var table = h('table', { 'class': 'sheet' });
    var thead = h('thead'), htr = h('tr'); htr.appendChild(h('th', null, ''));
    var c, r;
    for (c = 1; c <= NC; c++) htr.appendChild(h('th', null, colName(c)));
    thead.appendChild(htr); table.appendChild(thead);
    var tbody = h('tbody');
    for (r = 1; r <= NR; r++) {
      var tr = h('tr'); tr.appendChild(h('th', null, String(r)));
      for (c = 1; c <= NC; c++) {
        (function (ref) {
          var td = h('td');
          var inp = h('input', { 'class': 'scell', 'data-ref': ref });
          inp.addEventListener('focus', function () { sel = ref; addr.textContent = ref; inp.value = raw[ref] != null ? String(raw[ref]) : ''; bar.value = inp.value; });
          inp.addEventListener('input', function () { bar.value = inp.value; });
          inp.addEventListener('change', function () { commit(ref, inp.value); });
          inp.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') {
              e.preventDefault(); commit(ref, inp.value);
              var mm = /^([A-Z]+)([0-9]+)$/.exec(ref), below = mm[1] + Math.min(NR, (+mm[2]) + 1);
              if (below !== ref && inputs[below]) inputs[below].focus(); else inp.blur();
            }
          });
          inp.addEventListener('blur', function () { commit(ref, inp.value); showComputed(ref); });
          inputs[ref] = inp; td.appendChild(inp); tr.appendChild(td);
        })(colName(c) + r);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody); wrap.appendChild(table); box.appendChild(wrap);
    function commit(ref, val) {
      if (val === '' || val == null) { delete raw[ref]; } else { raw[ref] = val; }
      recompute();
    }
    function disp(v) {
      if (v === '' || v == null) return '';
      if (typeof v === 'number') return v.toLocaleString('en-US', { maximumFractionDigits: 2 });
      return String(v);
    }
    function showComputed(ref) { if (document.activeElement !== inputs[ref]) inputs[ref].value = disp(computed[ref]); }
    function recompute() {
      computed = TV.sheetCompute(raw);
      Object.keys(inputs).forEach(function (ref) { if (ref !== sel || document.activeElement !== inputs[ref]) inputs[ref].value = disp(computed[ref]); });
    }
    function refreshAll() { recompute(); Object.keys(inputs).forEach(function (ref) { inputs[ref].value = disp(computed[ref]); }); addr.textContent = 'A1'; bar.value = ''; }
    bar.addEventListener('change', function () { commit(sel, bar.value); inputs[sel].value = disp(computed[sel]); });
    function aoa() {
      var rows = [], rr, cc, lastR = 0, lastC = 0;
      Object.keys(raw).forEach(function (ref) { var m = /^([A-Z]+)([0-9]+)$/.exec(ref); var cn = 0; for (var i = 0; i < m[1].length; i++) cn = cn * 26 + (m[1].charCodeAt(i) - 64); lastR = Math.max(lastR, +m[2]); lastC = Math.max(lastC, cn); });
      for (rr = 1; rr <= lastR; rr++) { var row = []; for (cc = 1; cc <= lastC; cc++) { var v = computed[colName(cc) + rr]; row.push(v === '' || v == null ? null : v); } rows.push(row); }
      return rows;
    }
    function doExport(kind) {
      var data = aoa();
      if (!data.length) { out.textContent = 'The sheet is empty — type something first.'; return; }
      if (kind === 'csv') {
        var csv = data.map(function (row) {
          return row.map(function (v) { if (v == null) return ''; var s = String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',');
        }).join('\r\n');
        var url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
        download(url, 'gearqo-sheet.csv'); setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        out.textContent = 'CSV downloaded.';
      } else {
        if (!window.XLSX) { out.textContent = 'The Excel library could not be loaded. Please check your internet connection and reload this page, then try again.'; return; }
        var ws = window.XLSX.utils.aoa_to_sheet(data);
        var wb = window.XLSX.utils.book_new();
        window.XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
        window.XLSX.writeFile(wb, 'gearqo-sheet.xlsx');
        out.textContent = 'Excel file downloaded.';
      }
    }
    openF.addEventListener('change', function () {
      if (!openF.files.length) return;
      if (!window.XLSX) { out.textContent = 'The Excel library could not be loaded. Please check your internet connection and reload this page, then try again.'; return; }
      var file = openF.files[0];
      file.arrayBuffer().then(function (buf) {
        var wb = window.XLSX.read(buf);
        var ws = wb.Sheets[wb.SheetNames[0]];
        var rows = window.XLSX.utils.sheet_to_json(ws, { header: 1, raw: true });
        raw = {};
        rows.slice(0, NR).forEach(function (row, ri) {
          (row || []).slice(0, NC).forEach(function (v, ci) { if (v != null && v !== '') raw[colName(ci + 1) + (ri + 1)] = (v instanceof Date) ? v.toISOString().slice(0, 10) : String(v); });
        });
        refreshAll();
        out.textContent = 'Opened ' + file.name + ' — values were imported (formulas from Excel arrive as their last calculated values).';
      }).catch(function () { out.textContent = 'Sorry — that file could not be opened.'; });
    });
    function loadTemplate(name) {
      raw = {};
      function set(ref, v) { raw[ref] = v; }
      var i, rr;
      if (name === 'uae') {
        ['Date', 'Invoice No', 'Description', 'Amount (AED)', 'VAT 5%', 'Total (AED)'].forEach(function (t, ci) { set(colName(ci + 1) + '1', t); });
        set('A2', '2026-01-05'); set('B2', 'INV-001'); set('C2', 'Office supplies'); set('D2', '1000');
        set('A3', '2026-01-12'); set('B3', 'INV-002'); set('C3', 'Delivery service'); set('D3', '2500');
        for (rr = 2; rr <= 8; rr++) { set('E' + rr, '=IF(D' + rr + '="","",ROUND(D' + rr + '*0.05,2))'); set('F' + rr, '=IF(D' + rr + '="","",D' + rr + '+E' + rr + ')'); }
        set('C9', 'TOTALS'); set('D9', '=SUM(D2:D8)'); set('E9', '=SUM(E2:E8)'); set('F9', '=SUM(F2:F8)');
        out.textContent = 'UAE VAT Record loaded. Type an amount in column D and the 5% VAT and total fill themselves. The TOTALS row shows your output VAT (the E column total) for your VAT return.';
      }
      if (name === 'india') {
        ['Date', 'Invoice No', 'Description', 'Taxable Value', 'GST Rate %', 'Supply', 'CGST', 'SGST', 'IGST', 'Total'].forEach(function (t, ci) { set(colName(ci + 1) + '1', t); });
        set('A2', '2026-01-05'); set('B2', 'INV-001'); set('C2', 'Product sale (same state)'); set('D2', '10000'); set('E2', '18'); set('F2', 'Intra');
        set('A3', '2026-01-09'); set('B3', 'INV-002'); set('C3', 'Service (other state)'); set('D3', '5000'); set('E3', '28'); set('F3', 'Inter');
        for (i = 2; i <= 8; i++) {
          set('G' + i, '=IF(D' + i + '="","",IF(F' + i + '="Intra",ROUND(D' + i + '*E' + i + '/200,2),0))');
          set('H' + i, '=IF(D' + i + '="","",IF(F' + i + '="Intra",ROUND(D' + i + '*E' + i + '/200,2),0))');
          set('I' + i, '=IF(D' + i + '="","",IF(F' + i + '="Inter",ROUND(D' + i + '*E' + i + '/100,2),0))');
          set('J' + i, '=IF(D' + i + '="","",D' + i + '+G' + i + '+H' + i + '+I' + i + ')');
          if (i >= 4) { set('E' + i, '18'); set('F' + i, 'Intra'); }
        }
        set('C9', 'TOTALS'); set('D9', '=SUM(D2:D8)'); set('G9', '=SUM(G2:G8)'); set('H9', '=SUM(H2:H8)'); set('I9', '=SUM(I2:I8)'); set('J9', '=SUM(J2:J8)');
        out.textContent = 'India GST Record loaded. For each sale: taxable value in D, GST slab (5, 12, 18 or 28) in E, and Intra (same state → CGST + SGST) or Inter (other state → IGST) in F. Totals for CGST, SGST and IGST are in row 9.';
      }
      if (name === 'tax') {
        ['Date', 'Invoice No', 'Description', 'Amount', 'Tax %', 'Tax', 'Total'].forEach(function (t, ci) { set(colName(ci + 1) + '1', t); });
        set('A2', '2026-01-05'); set('B2', 'INV-001'); set('C2', 'Sample sale'); set('D2', '1000'); set('E2', '10');
        for (i = 2; i <= 8; i++) { set('F' + i, '=IF(D' + i + '="","",ROUND(D' + i + '*E' + i + '/100,2))'); set('G' + i, '=IF(D' + i + '="","",D' + i + '+F' + i + ')'); if (i >= 3) set('E' + i, '10'); }
        set('C9', 'TOTALS'); set('D9', '=SUM(D2:D8)'); set('F9', '=SUM(F2:F8)'); set('G9', '=SUM(G2:G8)');
        out.textContent = 'Generic Tax Record loaded — set any tax rate per row in column E.';
      }
      refreshAll();
    }
    tpl.addEventListener('change', function () { loadTemplate(tpl.value); });
    refreshAll();
    out.textContent = 'Type in any cell. Start with = for a formula: =SUM(A1:A5), =A1*B1, =IF(A1>100,"High","Low"). Nothing is uploaded — the sheet lives in this page.';
  }

  /* ---------- Document Writer (rich text → print/PDF or Word .doc) ---------- */
  function tDocWriter(box) {
    var out = res(box);
    var fname = txt({ value: 'document', placeholder: 'File name' });
    box.appendChild(field('File name (for downloads)', fname));
    var bar = h('div', { 'class': 'tbar' });
    function cmdBtn(label, cmd, val) {
      var b = h('button', { 'class': 'btn', type: 'button' }, label);
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('click', function () { document.execCommand(cmd, false, val || null); editor.focus(); updCount(); });
      bar.appendChild(b); return b;
    }
    cmdBtn('B', 'bold'); cmdBtn('I', 'italic'); cmdBtn('U', 'underline');
    cmdBtn('H1', 'formatBlock', 'H1'); cmdBtn('H2', 'formatBlock', 'H2'); cmdBtn('Text', 'formatBlock', 'P');
    cmdBtn('• List', 'insertUnorderedList'); cmdBtn('1. List', 'insertOrderedList');
    cmdBtn('Left', 'justifyLeft'); cmdBtn('Centre', 'justifyCenter'); cmdBtn('Right', 'justifyRight');
    cmdBtn('Clear style', 'removeFormat');
    box.appendChild(bar);
    var editor = h('div', { 'class': 'docpaper', contenteditable: 'true' });
    editor.innerHTML = '<h1>Untitled document</h1><p>Start writing here. Use the buttons above to style your text, then print it or save it as a Word file.</p>';
    box.appendChild(editor);
    var count = h('p', null, '');
    box.appendChild(count);
    function updCount() {
      var t = editor.textContent || '';
      count.textContent = 'Words: ' + (t.match(/\S+/g) || []).length + ' · Characters: ' + t.length;
    }
    editor.addEventListener('input', updCount); updCount();
    var row = h('div');
    row.appendChild(btn('Print / Save as PDF', function () {
      var ifr = h('iframe', { style: 'position:fixed;right:0;bottom:0;width:0;height:0;border:0' });
      document.body.appendChild(ifr);
      var d = ifr.contentWindow.document;
      d.open();
      d.write('<!doctype html><html><head><title>' + (fname.value || 'document') + '</title><style>body{font-family:Georgia,serif;color:#000;padding:28px;line-height:1.6}h1{font-size:24px}h2{font-size:19px}</style></head><body>' + editor.innerHTML + '</body></html>');
      d.close();
      setTimeout(function () { try { ifr.contentWindow.focus(); ifr.contentWindow.print(); } catch (e) { out.textContent = 'Printing was blocked — copy your text into a document app to print it.'; } setTimeout(function () { ifr.remove(); }, 1500); }, 250);
      out.textContent = 'In the print window, choose "Save as PDF" to save a PDF, or pick your printer.';
    }));
    row.appendChild(btn('Download Word (.doc)', function () {
      var name = (fname.value || 'document').replace(/[\\/:*?"<>|]/g, '') || 'document';
      var html = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>' + name + '</title></head><body>' + editor.innerHTML + '</body></html>';
      var url = URL.createObjectURL(new Blob(['\ufeff', html], { type: 'application/msword' }));
      download(url, name + '.doc'); setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      out.textContent = 'Word file downloaded — it opens in Microsoft Word, LibreOffice and Google Docs.';
    }));
    row.appendChild(btn('Clear page', function () { if (window.confirm('Clear the whole page?')) { editor.innerHTML = '<p></p>'; updCount(); editor.focus(); } }));
    box.appendChild(row);
  }

  /* SEO Checker (2026-12-26): reads a public page through the gearqo-seo
     helper Worker (browsers cannot fetch other sites directly), then runs
     every check locally on the returned HTML. Nothing is stored. */
  function tSeoChecker(box) {
    var out = res(box);
    var WORKER = 'https://gearqo-seo.webtechqo.workers.dev/';
    var input = txt({ placeholder: 'example.com or https://your-website.com/', 'aria-label': 'Website address to check', autocomplete: 'off', spellcheck: 'false', inputmode: 'url' });
    var goBtn = btn('Check SEO', run);
    box.appendChild(field('Website address', input));
    box.appendChild(goBtn);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); run(); } });
    lines(out, ['Enter any website address above and tap "Check SEO". You will get a score out of 100 and a plain-English list of what to fix first.']);

    function workerFetch(target, max) {
      var q = WORKER + '?url=' + encodeURIComponent(target) + (max ? '&max=' + max : '');
      return fetch(q).then(function (r) { return r.json(); });
    }
    function say(msg) { out.innerHTML = ''; out.appendChild(h('p', null, msg)); }

    function run() {
      var raw = (input.value || '').trim();
      if (!raw) { say('Please type a website address first.'); return; }
      var addr = raw;
      if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(addr)) addr = 'https://' + addr.replace(/^\/+/, '');
      var u;
      try { u = new URL(addr); } catch (e) { say('That does not look like a web address. Try something like example.com or https://example.com/'); return; }
      if (u.protocol !== 'http:' && u.protocol !== 'https:') { say('Only http:// and https:// pages can be checked.'); return; }
      goBtn.disabled = true; goBtn.textContent = 'Checking…';
      say('Reading ' + u.href + ' — one moment…');
      workerFetch(u.href).then(function (page) {
        if (!page || !page.ok) {
          say('Sorry — ' + ((page && page.error) || 'that page could not be fetched.'));
          return null;
        }
        if (page.status !== 200) {
          say('That address answered with an error (HTTP ' + page.status + '). Check the address and try again.');
          return null;
        }
        if ((page.contentType || '').indexOf('html') === -1) {
          say('That address did not return a web page — it returned "' + (page.contentType || 'unknown type') + '".');
          return null;
        }
        var origin;
        try { origin = new URL(page.finalUrl).origin; } catch (e) { origin = u.origin; }
        return Promise.all([
          workerFetch(origin + '/robots.txt', 30000).catch(function () { return null; }),
          workerFetch(origin + '/sitemap.xml', 30000).catch(function () { return null; })
        ]).then(function (extra) {
          report(page, extra[0], extra[1]);
        });
      }).catch(function () {
        say('Sorry — the check could not be completed. Please try again in a moment.');
      }).then(function () {
        goBtn.disabled = false; goBtn.textContent = 'Check SEO';
      });
    }

    function report(page, robotsRes, sitemapRes) {
      var doc = new DOMParser().parseFromString(page.body || '', 'text/html');
      function meta(sel) { var el = doc.querySelector(sel); return el ? (el.getAttribute('content') || '').trim() : ''; }
      function metaAny(names, attr) {
        for (var i = 0; i < names.length; i++) {
          var el = doc.querySelector('meta[' + attr + '="' + names[i] + '"]');
          if (el && (el.getAttribute('content') || '').trim()) return (el.getAttribute('content') || '').trim();
        }
        return '';
      }
      var items = [];
      function add(group, pts, max, name, note) { items.push({ group: group, pts: pts, max: max, name: name, note: note }); }

      /* Title — 12 */
      var title = (doc.title || '').trim();
      if (!title) add('bad', 0, 12, 'Page title', 'No title found. The title is the big blue link people see in Google results — every page needs one.');
      else if (title.length < 30) add('warn', 6, 12, 'Page title', 'Title found ("' + title + '") but it is short (' + title.length + ' characters). Aim for about 30–60 characters so it describes the page fully.');
      else if (title.length > 60) add('warn', 6, 12, 'Page title', 'Title found but it is long (' + title.length + ' characters). Google usually cuts titles after about 60 characters — shorten it a little.');
      else add('good', 12, 12, 'Page title', '"' + title + '" — a good length (' + title.length + ' characters).');

      /* Meta description — 12 */
      var desc = meta('meta[name="description"]');
      if (!desc) add('bad', 0, 12, 'Meta description', 'No meta description found. This is the short text under your link in Google results — without it, Google guesses.');
      else if (desc.length < 70) add('warn', 6, 12, 'Meta description', 'Description found but it is short (' + desc.length + ' characters). Aim for about 70–160 characters that make people want to click.');
      else if (desc.length > 160) add('warn', 6, 12, 'Meta description', 'Description found but it is long (' + desc.length + ' characters). Google usually shows about 160 — the end may be cut off.');
      else add('good', 12, 12, 'Meta description', 'Present and a good length (' + desc.length + ' characters).');

      /* One H1 — 10 */
      var h1s = doc.querySelectorAll('h1');
      if (h1s.length === 0) add('bad', 0, 10, 'Main heading (H1)', 'No H1 heading found. A page should have one clear main heading that says what the page is about.');
      else if (h1s.length > 1) add('warn', 5, 10, 'Main heading (H1)', h1s.length + ' H1 headings found. One clear main heading is best — keep one H1 and use H2/H3 for the rest.');
      else add('good', 10, 10, 'Main heading (H1)', 'Exactly one H1: "' + (h1s[0].textContent || '').trim().slice(0, 80) + '".');

      /* Image alt text — 10 */
      var imgs = doc.querySelectorAll('img');
      var noAlt = 0;
      imgs.forEach(function (im) { if (!im.hasAttribute('alt')) noAlt++; });
      if (imgs.length === 0) add('good', 10, 10, 'Image alt text', 'No images on this page, so nothing to check here.');
      else if (noAlt === 0) add('good', 10, 10, 'Image alt text', 'All ' + imgs.length + ' images have alt text. Search engines and screen readers can understand them.');
      else if (noAlt * 2 <= imgs.length) add('warn', 5, 10, 'Image alt text', noAlt + ' of ' + imgs.length + ' images have no alt text. Add a short description to each so Google and screen readers know what the picture shows.');
      else add('bad', 0, 10, 'Image alt text', noAlt + ' of ' + imgs.length + ' images have no alt text — most pictures on the page are invisible to Google. Add a short description to each.');

      /* Canonical — 8 */
      var canon = doc.querySelector('link[rel="canonical"]');
      if (canon && canon.getAttribute('href')) add('good', 8, 8, 'Canonical link', 'Present. It tells Google which address is the main one for this page.');
      else add('warn', 4, 8, 'Canonical link', 'No canonical link found. Adding one tells Google the main address of this page and prevents duplicate-page confusion.');

      /* Open Graph — 10 */
      var ogT = metaAny(['og:title'], 'property'), ogD = metaAny(['og:description'], 'property'), ogI = metaAny(['og:image'], 'property');
      var ogCount = (ogT ? 1 : 0) + (ogD ? 1 : 0) + (ogI ? 1 : 0);
      if (ogCount === 3 && /\.svg($|\?)/i.test(ogI)) add('warn', 5, 10, 'Social sharing (Open Graph)', 'Sharing tags are present, but the share image is an SVG file. Many apps will not preview an SVG — use a PNG image, about 1200×630 pixels.');
      else if (ogCount === 3) add('good', 10, 10, 'Social sharing (Open Graph)', 'Title, description and image tags are all present, so links shared on WhatsApp, Facebook and X look proper.');
      else if (ogCount === 0) add('bad', 0, 10, 'Social sharing (Open Graph)', 'No Open Graph tags found. Without them, links shared on WhatsApp, Facebook and X show no proper title, text or picture.');
      else add('warn', 5, 10, 'Social sharing (Open Graph)', 'Some sharing tags are missing (title: ' + (ogT ? 'yes' : 'no') + ', description: ' + (ogD ? 'yes' : 'no') + ', image: ' + (ogI ? 'yes' : 'no') + '). Add all three so shared links look complete.');

      /* Heading order — 6 */
      var heads = doc.querySelectorAll('h1,h2,h3,h4,h5,h6');
      var prev = 0, skip = '';
      heads.forEach(function (el) {
        var lvl = +el.tagName.charAt(1);
        if (prev && lvl > prev + 1 && !skip) skip = 'an H' + prev + ' is followed directly by an H' + lvl;
        prev = lvl;
      });
      if (!heads.length) add('warn', 3, 6, 'Heading order', 'No headings found at all. Headings break the page into clear sections for readers and Google.');
      else if (skip) add('warn', 3, 6, 'Heading order', 'Headings jump levels (' + skip + '). Keep the order tidy: H1, then H2, then H3.');
      else add('good', 6, 6, 'Heading order', heads.length + ' headings in a tidy order.');

      /* JSON-LD — 6 */
      if (doc.querySelector('script[type="application/ld+json"]')) add('good', 6, 6, 'Structured data (JSON-LD)', 'Present. This extra information helps Google understand the page and can earn richer results.');
      else add('warn', 3, 6, 'Structured data (JSON-LD)', 'No structured data found. Adding JSON-LD helps Google understand the page — it is a bonus, not a must.');

      /* Meta robots — 6 */
      var robotsMeta = meta('meta[name="robots"]').toLowerCase();
      if (robotsMeta.indexOf('noindex') !== -1) add('bad', 0, 6, 'Search engine permission', 'This page has a "noindex" tag — it is telling Google NOT to show it in search results. Remove it if you want the page found.');
      else add('good', 6, 6, 'Search engine permission', 'Nothing on the page blocks Google from showing it in search results.');

      /* Viewport — 6 */
      if (doc.querySelector('meta[name="viewport"]')) add('good', 6, 6, 'Mobile-friendly tag', 'The viewport tag is present, so the page can adapt to phone screens.');
      else add('bad', 0, 6, 'Mobile-friendly tag', 'No viewport tag found. Without it the page will not adapt properly to phones — and most visitors use phones.');

      /* Twitter card — 4 */
      if (metaAny(['twitter:card'], 'name')) add('good', 4, 4, 'X (Twitter) card tags', 'Present, so links shared on X can show a proper preview.');
      else add('warn', 2, 4, 'X (Twitter) card tags', 'No twitter:card tag found. Adding one makes links shared on X show a proper preview.');

      /* Lang — 3 */
      var lang = (doc.documentElement.getAttribute('lang') || '').trim();
      if (lang) add('good', 3, 3, 'Page language', 'The page declares its language ("' + lang + '"), which helps Google and screen readers.');
      else add('warn', 0, 3, 'Page language', 'The page does not declare its language. Add a lang attribute to the html tag, e.g. lang="en".');

      /* Page size — 3 */
      var kb = Math.round((page.bytes || 0) / 1024);
      if (page.bytes <= 300 * 1024) add('good', 3, 3, 'Page size', 'The page code is about ' + kb + ' KB — a healthy size that loads fast.');
      else if (page.bytes <= 800 * 1024) add('warn', 1.5, 3, 'Page size', 'The page code is about ' + kb + ' KB — a little heavy. Smaller pages load faster, especially on phones.');
      else add('bad', 0, 3, 'Page size', 'The page code is about ' + kb + ' KB — heavy. Heavy pages load slowly and can push visitors away.');

      /* robots.txt — 2 */
      if (robotsRes && robotsRes.ok && robotsRes.status === 200) add('good', 2, 2, 'robots.txt file', 'Found. This file guides search engines around the site.');
      else add('warn', 0, 2, 'robots.txt file', 'No robots.txt found at the site root. Adding one helps guide search engines around the site.');

      /* sitemap — 2 */
      if (sitemapRes && sitemapRes.ok && sitemapRes.status === 200) add('good', 2, 2, 'Sitemap file', 'Found. A sitemap lists the site\'s pages so Google can find them all.');
      else add('warn', 0, 2, 'Sitemap file', 'No sitemap.xml found at the site root. A sitemap lists your pages so Google can find them all.');

      var total = 0, maxTotal = 0;
      items.forEach(function (it) { total += it.pts; maxTotal += it.max; });
      var score = Math.round(100 * total / maxTotal);

      out.innerHTML = '';
      out.appendChild(h('p', null, 'SEO score for ' + page.finalUrl));
      var big = h('div', { 'class': 'big' }, score + ' / 100');
      out.appendChild(big);
      out.appendChild(h('p', null, 'How the score works: the checks that matter most — the title, the description, one clear main heading and image alt text — carry the most points. Fix the red items first.'));
      var groups = [['bad', '🔴 Fix first'], ['warn', '🟡 Warnings'], ['good', '🟢 Good']];
      groups.forEach(function (g) {
        var list = items.filter(function (it) { return it.group === g[0]; });
        if (!list.length) return;
        out.appendChild(h('h3', null, g[1]));
        list.forEach(function (it) {
          var p = h('p', null);
          p.appendChild(h('b', null, it.name + ' — '));
          p.appendChild(document.createTextNode(it.note));
          out.appendChild(p);
        });
      });
      out.appendChild(h('p', null, 'Checked just now, live. Nothing about this check is stored.'));
    }
  }


  /* Social SEO Checker (2026-12-26): paste a YouTube, Instagram or Facebook
     link; the gearqo-seo Worker's /social endpoint fetches the public page
     (browsers cannot fetch other sites directly) and every check runs
     locally on what actually came back. Nothing is stored. Instagram and
     Facebook expose only Open Graph data publicly — when they answer with
     a login wall there is nothing honest to score, and the tool says so. */
  function tSocialSeoChecker(box) {
    var out = res(box);
    var WORKER = 'https://gearqo-seo.webtechqo.workers.dev/';
    var PLATFORMS = [
      { id: 'youtube', label: 'YouTube', ph: 'https://www.youtube.com/watch?v=… or a Shorts link' },
      { id: 'instagram', label: 'Instagram', ph: 'https://www.instagram.com/reel/…' },
      { id: 'facebook', label: 'Facebook', ph: 'https://www.facebook.com/…' }
    ];
    var current = 'youtube';
    var tabRow = h('div', { 'class': 'social-tabs', role: 'tablist', 'aria-label': 'Choose a platform' });
    tabRow.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px';
    var tabBtns = {};
    PLATFORMS.forEach(function (pl) {
      var b = btn(pl.label, function () { setPlatform(pl.id, true); });
      b.setAttribute('role', 'tab');
      tabBtns[pl.id] = b;
      tabRow.appendChild(b);
    });
    box.appendChild(tabRow);
    var input = txt({ placeholder: PLATFORMS[0].ph, 'aria-label': 'Video or post link to check', autocomplete: 'off', spellcheck: 'false', inputmode: 'url' });
    var goBtn = btn('Check SEO', run);
    box.appendChild(field('Video or post link', input));
    box.appendChild(goBtn);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); run(); } });
    function setPlatform(id, focusInput) {
      current = id;
      PLATFORMS.forEach(function (pl) {
        var b = tabBtns[pl.id], on = pl.id === id;
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        b.style.cssText = on ? 'background:linear-gradient(180deg,#f7e7bb,#cfa14f);color:#171106;border-color:#cfa14f;font-weight:700' : '';
        if (on) input.placeholder = pl.ph;
      });
      if (focusInput) input.focus();
    }
    setPlatform('youtube', false);
    lines(out, ['Choose a platform, paste a link above and tap "Check SEO". You will get a score out of 100 and a plain-English list of what to fix first. Checks use only public data from the link — no login needed.']);

    function say(msg) { out.innerHTML = ''; out.appendChild(h('p', null, msg)); }
    function detect(u) {
      var host = (u.hostname || '').toLowerCase();
      if (host === 'youtu.be' || host === 'youtube.com' || host === 'www.youtube.com' || host === 'm.youtube.com') return 'youtube';
      if (host === 'instagram.com' || host === 'www.instagram.com') return 'instagram';
      if (host === 'facebook.com' || host === 'www.facebook.com' || host === 'fb.watch' || host === 'fb.com') return 'facebook';
      return '';
    }
    function run() {
      var raw = (input.value || '').trim();
      if (!raw) { say('Please paste a YouTube, Instagram or Facebook link first.'); return; }
      var addr = raw;
      if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(addr)) addr = 'https://' + addr.replace(/^\/+/, '');
      var u;
      try { u = new URL(addr); } catch (e) { say('That does not look like a link. Try something like https://www.youtube.com/watch?v=…'); return; }
      var platform = detect(u);
      if (!platform) { say('That link is not from YouTube, Instagram or Facebook. This checker only scores those three — for a normal website, use the SEO Checker tool instead.'); return; }
      var note = '';
      if (platform !== current) { setPlatform(platform, false); var PLABEL = { youtube: 'YouTube', instagram: 'Instagram', facebook: 'Facebook' }; note = 'That is a ' + PLABEL[platform] + ' link, so we ran the ' + PLABEL[platform] + ' checks for you.'; }
      goBtn.disabled = true; goBtn.textContent = 'Checking…';
      say('Reading ' + u.href + ' — one moment…');
      fetch(WORKER + 'social?url=' + encodeURIComponent(u.href)).then(function (r) { return r.json(); }).then(function (page) {
        if (!page || !page.ok) { say('Sorry — ' + ((page && page.error) || 'that link could not be fetched.')); return; }
        if (platform === 'youtube') reportYouTube(page, u, note);
        else reportSocial(page, platform, note);
      }).catch(function () {
        say('Sorry — the check could not be completed. Please try again in a moment.');
      }).then(function () {
        goBtn.disabled = false; goBtn.textContent = 'Check SEO';
      });
    }

    function renderScore(page, platformLabel, items, note) {
      var total = 0, maxTotal = 0;
      items.forEach(function (it) { total += it.pts; maxTotal += it.max; });
      var score = maxTotal ? Math.round(100 * total / maxTotal) : 0;
      out.innerHTML = '';
      out.appendChild(h('p', null, platformLabel + ' SEO score for ' + page.finalUrl));
      if (note) out.appendChild(h('p', null, note));
      var C = 2 * Math.PI * 52;
      var col = score >= 80 ? '#8bc34a' : (score >= 50 ? '#e9c883' : '#e57373');
      var ring = h('div');
      ring.style.cssText = 'display:flex;justify-content:center;margin:10px 0 4px';
      ring.innerHTML = '<svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label="Score ' + score + ' out of 100">'
        + '<circle cx="70" cy="70" r="52" fill="none" stroke="#2a3040" stroke-width="11"/>'
        + '<circle cx="70" cy="70" r="52" fill="none" stroke="' + col + '" stroke-width="11" stroke-linecap="round" stroke-dasharray="' + (score / 100 * C).toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(-90 70 70)"/>'
        + '<text x="70" y="70" text-anchor="middle" dominant-baseline="central" font-size="34" font-weight="800" fill="#fff">' + score + '</text>'
        + '<text x="70" y="94" text-anchor="middle" font-size="12" fill="#9aa7ba">out of 100</text></svg>';
      out.appendChild(ring);
      out.appendChild(h('p', null, 'How the score works: the checks that matter most for search and sharing carry the most points. Fix the red items first.'));
      var groups = [['bad', '🔴 Fix first'], ['warn', '🟡 Warnings'], ['good', '🟢 Good']];
      groups.forEach(function (g) {
        var list = items.filter(function (it) { return it.group === g[0]; });
        if (!list.length) return;
        out.appendChild(h('h3', null, g[1]));
        list.forEach(function (it) {
          var p = h('p', null);
          p.appendChild(h('b', null, it.name + ' — '));
          p.appendChild(document.createTextNode(it.note));
          out.appendChild(p);
        });
      });
      out.appendChild(h('p', null, 'Checked just now, live, from public data only. Nothing about this check is stored.'));
    }

    function extractPlayer(html) {
      var key = 'ytInitialPlayerResponse';
      var i = html.indexOf(key);
      if (i < 0) return null;
      i = html.indexOf('{', i);
      if (i < 0) return null;
      var depth = 0, inStr = false, esc = false;
      for (var j = i; j < html.length; j++) {
        var c = html.charAt(j);
        if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; }
        else if (c === '"') inStr = true;
        else if (c === '{') depth++;
        else if (c === '}') { depth--; if (depth === 0) { try { return JSON.parse(html.slice(i, j + 1)); } catch (e) { return null; } } }
      }
      return null;
    }
    function metaOf(doc, sel) { var el = doc.querySelector(sel); return el ? (el.getAttribute('content') || '').trim() : ''; }
    function hashtagsIn(text) {
      var m = String(text || '').match(/#[\p{L}\p{N}_]+/gu);
      return m || [];
    }

    function reportYouTube(page, u, note) {
      if (page.status !== 200) { say('YouTube answered with an error (HTTP ' + page.status + '). Check the link and try again.'); return; }
      var html = page.body || '';
      var pr = extractPlayer(html);
      var doc = new DOMParser().parseFromString(html, 'text/html');
      var vd = (pr && pr.videoDetails) || {};
      var mf = (pr && pr.microformat && pr.microformat.playerMicroformatRenderer) || {};
      var title = (vd.title || metaOf(doc, 'meta[property="og:title"]') || '').trim();
      var desc = (vd.shortDescription || '').trim();
      if (!title && !desc && !pr) { say('YouTube did not give us this video\u2019s details this time — it sometimes hides them from automated readers. Please try again in a moment.'); return; }
      var keywords = vd.keywords || [];
      var items = [];
      function add(group, pts, max, name, note2) { items.push({ group: group, pts: pts, max: max, name: name, note: note2 }); }

      /* Title — 20 */
      if (!title) add('bad', 0, 20, 'Video title', 'No title could be read. The title is the biggest factor in whether people find and click a video — every video needs a clear one.');
      else if (title.length >= 30 && title.length <= 60) add('good', 20, 20, 'Video title', '"' + title + '" — a good length (' + title.length + ' characters).');
      else if (title.length < 30) add('warn', 12, 20, 'Video title', 'Title found ("' + title + '") but it is short (' + title.length + ' characters). Aim for about 30–60 characters with the words people actually search for.');
      else if (title.length <= 80) add('warn', 12, 20, 'Video title', 'Title found but it is long (' + title.length + ' characters). YouTube and Google cut titles off — aim for about 30–60 characters.');
      else add('warn', 8, 20, 'Video title', 'Title is very long (' + title.length + ' characters). Most of it will be cut off in search results — shorten it to about 30–60 characters.');

      /* Description — 20 */
      if (!desc) add('bad', 0, 20, 'Description', 'No description could be read. The first lines of the description help YouTube and Google understand the video — write at least a few sentences.');
      else if (desc.length >= 200) add('good', 20, 20, 'Description', 'A full description (' + desc.length + ' characters). YouTube and Google can understand what the video is about.');
      else if (desc.length >= 100) add('warn', 12, 20, 'Description', 'Description found but it is short (' + desc.length + ' characters). 200+ characters with your key words and links works better.');
      else add('warn', 6, 20, 'Description', 'Description is very short (' + desc.length + ' characters). Add a few sentences about the video — aim for 200+ characters.');

      /* Tags — 20 */
      var tagChars = keywords.join(',').length;
      if (!keywords.length) add('bad', 0, 20, 'Tags', 'No tags found. Tags help YouTube understand the topic — add 5–15 tags people would search for.');
      else if (keywords.length >= 5 && keywords.length <= 15 && tagChars <= 500) add('good', 20, 20, 'Tags', keywords.length + ' tags (' + tagChars + ' characters) — a healthy set.');
      else if (keywords.length < 5) add('warn', 10, 20, 'Tags', 'Only ' + keywords.length + ' tag(s) found. Add a few more — 5–15 focused tags is the sweet spot.');
      else if (tagChars > 500) add('warn', 10, 20, 'Tags', keywords.length + ' tags using ' + tagChars + ' characters — YouTube\u2019s tag limit is 500 characters, so some may be ignored. Trim the weakest ones.');
      else add('warn', 14, 20, 'Tags', keywords.length + ' tags found — that is a lot. 5–15 focused tags usually beat a long list.');

      /* Links in description — 10 */
      var linkCount = (desc.match(/https?:\/\//g) || []).length;
      if (linkCount > 0) add('good', 10, 10, 'Links in description', linkCount + ' link(s) in the description — good for sending viewers to your site, channel or socials.');
      else add('warn', 4, 10, 'Links in description', 'No links in the description. Adding a useful link (your website, channel or another video) gives viewers somewhere to go next.');

      /* Hashtags — 10 */
      var tags3 = hashtagsIn(title).concat(hashtagsIn(desc));
      if (tags3.length >= 1 && tags3.length <= 3) add('good', 10, 10, 'Hashtags', tags3.length + ' hashtag(s) (' + tags3.slice(0, 3).join(' ') + ') — the right amount; YouTube shows up to 3 above the title.');
      else if (tags3.length === 0) add('warn', 4, 10, 'Hashtags', 'No hashtags in the title or description. Adding 1–3 (like #shorts or your topic) helps YouTube group the video with similar ones.');
      else add('warn', 6, 10, 'Hashtags', tags3.length + ' hashtags found. YouTube only shows the first 3 and may ignore hashtags entirely if there are too many — keep it to 1–3.');

      /* Captions — 10 */
      var tracks = pr && pr.captions && pr.captions.playerCaptionsTracklistRenderer && pr.captions.playerCaptionsTracklistRenderer.captionTracks;
      if (tracks && tracks.length) add('good', 10, 10, 'Captions / subtitles', 'Captions are available (' + tracks.length + ' track(s)). Captions help viewers who watch on mute and help YouTube understand the words in the video.');
      else add('warn', 4, 10, 'Captions / subtitles', 'No captions found on this video. Add captions/subtitles — many people watch on mute, and captions help YouTube understand your content.');

      /* Channel — 5 */
      var author = (vd.author || mf.ownerChannelName || '').trim();
      if (author) add('good', 5, 5, 'Channel name', 'Posted by "' + author + '". A clear channel name builds trust and helps viewers remember you.');
      else add('warn', 0, 5, 'Channel name', 'The channel name could not be read from the public page.');

      /* Upload date — 5 */
      var upDate = mf.uploadDate || mf.publishDate || '';
      if (upDate) add('good', 5, 5, 'Upload date', 'Public upload date found (' + String(upDate).slice(0, 10) + ').');
      else add('warn', 0, 5, 'Upload date', 'The upload date could not be read from the public page.');

      /* Info items (not scored) */
      var isShort = (u.pathname || '').indexOf('/shorts/') !== -1;
      add('good', 0, 0, 'Video format', isShort ? 'This is a Short (vertical, under 3 minutes). Shorts are discovered mainly through the Shorts feed — a strong first 2 seconds and a loop-friendly ending matter most.' : 'This is a regular (long-form) video. Long-form is discovered through search and suggested videos — title, thumbnail and watch time matter most.');
      if (vd.viewCount) add('good', 0, 0, 'View count', 'This video shows ' + Number(vd.viewCount).toLocaleString('en-US') + ' public views. Views are a result, not a setting — the fixes above are what you control.');

      renderScore(page, 'YouTube', items, note);
    }

    function reportSocial(page, platform, note) {
      var label = platform === 'instagram' ? 'Instagram' : 'Facebook';
      var doc = new DOMParser().parseFromString(page.body || '', 'text/html');
      var ogT = metaOf(doc, 'meta[property="og:title"]');
      var ogD = metaOf(doc, 'meta[property="og:description"]');
      var ogI = metaOf(doc, 'meta[property="og:image"]');
      var loginWall = /\/login|\/accounts\/login/.test(page.finalUrl || '');
      var generic = platform === 'instagram' && (ogT === 'Instagram' || ogT === 'Instagram • Photos and videos');
      if (page.status !== 200 || loginWall || !ogT || generic) {
        out.innerHTML = '';
        out.appendChild(h('p', null, label + ' is hiding this post\u2019s public data right now.'));
        out.appendChild(h('p', null, label + ' answered our reader with a login page instead of the post, so there is nothing honest to score — and we will not invent a score. This happens with many ' + label + ' links, especially from phones. The post itself may be fine; ' + label + ' simply does not show its details to anyone who is not logged in.'));
        out.appendChild(h('p', null, 'What you can do: check the caption and hashtags inside the ' + label + ' app itself, or try this checker with a YouTube link, where the public data is open.'));
        return;
      }
      var items = [];
      function add(group, pts, max, name, note2) { items.push({ group: group, pts: pts, max: max, name: name, note: note2 }); }
      add('good', 0, 0, 'Public data', label + ' shared this post\u2019s public title, text and image, so the checks below are based on real data. Note: ' + label + ' only exposes this summary publicly — private analytics like reach cannot be checked by any tool.');
      if (platform === 'instagram') {
        /* og:title — 25 */
        add('good', 25, 25, 'Post title (from public data)', '"' + ogT.slice(0, 90) + '" — ' + label + ' shows this when the post is shared or found in Google.');
        /* og:description / caption — 35 */
        if (!ogD) add('bad', 0, 35, 'Caption', 'No caption text is shared publicly. A caption with your key words in the first two lines helps the post appear in search.');
        else if (ogD.length >= 100) add('good', 35, 35, 'Caption', 'Caption text is shared publicly (' + ogD.length + ' characters). Google and link previews can read what the post is about.');
        else if (ogD.length >= 40) add('warn', 20, 35, 'Caption', 'Caption is short (' + ogD.length + ' characters in the public summary). Longer captions with your key words in the first two lines are easier to find in search.');
        else add('warn', 10, 35, 'Caption', 'Caption is very short (' + ogD.length + ' characters in the public summary). Add a few lines about the post, with the words people search for.');
        /* og:image — 20 */
        if (ogI) add('good', 20, 20, 'Share image', 'A share image is set, so this post shows a proper picture when its link is shared on WhatsApp or other apps.');
        else add('warn', 6, 20, 'Share image', 'No share image is exposed publicly, so links to this post may preview without a picture.');
        /* Hashtags — 20 */
        var ht = hashtagsIn(ogD);
        if (ht.length >= 1 && ht.length <= 30) add('good', 20, 20, 'Hashtags', ht.length + ' hashtag(s) in the caption — a healthy amount for discovery.');
        else if (ht.length === 0) add('warn', 8, 20, 'Hashtags', 'No hashtags found in the public caption text. Adding a few relevant hashtags helps new people discover the post.');
        else add('warn', 12, 20, 'Hashtags', ht.length + ' hashtags found — that is a lot. A focused set of relevant hashtags usually works better than a wall of them.');
      } else {
        /* og:title — 30 */
        add('good', 30, 30, 'Page / post title (from public data)', '"' + ogT.slice(0, 90) + '" — this is what people see when the link is shared or found in Google.');
        /* og:description — 40 */
        if (!ogD) add('bad', 0, 40, 'Description', 'No description is shared publicly. Without one, shared links and Google results show nothing that makes people click.');
        else if (ogD.length >= 70) add('good', 40, 40, 'Description', 'Description is shared publicly (' + ogD.length + ' characters) — shared links and Google results have something inviting to show.');
        else if (ogD.length >= 30) add('warn', 22, 40, 'Description', 'Description is short (' + ogD.length + ' characters). Aim for a full inviting sentence or two — about 70+ characters.');
        else add('warn', 10, 40, 'Description', 'Description is very short (' + ogD.length + ' characters). Add a full sentence about the page or post.');
        /* og:image — 30 */
        if (ogI) add('good', 30, 30, 'Share image', 'A share image is set, so this link shows a proper picture when shared on WhatsApp, Messenger or other apps.');
        else add('warn', 8, 30, 'Share image', 'No share image is exposed publicly, so shared links may preview without a picture.');
      }
      renderScore(page, label, items, note);
    }
  }

  var BUILDERS = {
    'word-counter': tWordCounter, 'character-counter': tCharCounter, 'text-case-converter': tCase,
    'text-reverser': tReverse, 'remove-duplicate-lines': tDedupe, 'lorem-ipsum-generator': tLorem,
    'base64-encoder-decoder': tBase64, 'url-encoder-decoder': tUrl, 'json-formatter': tJson,
    'html-minifier': tHtmlMin, 'age-calculator': tAge, 'bmi-calculator': tBmi, 'loan-calculator': tLoan,
    'percentage-calculator': tPct, 'discount-calculator': tDiscount, 'unit-converter': tUnit,
    'color-code-converter': tColor, 'random-number-generator': tRandomNum, 'random-password-generator': tPassword,
    'image-preview-tool': tImgPreview, 'image-resizer': tImgResize, 'image-compressor': tImgCompress,
    'image-background-color-changer': tImgBg, 'image-cropper': tImgCrop,
    'jpg-to-png-converter': function (b) { tImgConvert(b, 'image/png', 'PNG', false); },
    'png-to-jpg-converter': function (b) { tImgConvert(b, 'image/jpeg', 'JPG', true); },
    'image-to-webp-converter': function (b) { tImgConvert(b, 'image/webp', 'WEBP', false); },
    'qr-code-generator': tQr, 'scientific-calculator': tSciCalc, 'stopwatch-timer': tStopwatch,
    'image-to-pdf': tImgToPdf, 'pdf-to-image': tPdfToImg,
    'calendar': tCalendar, 'translator': tTranslator, 'currency-converter': tCurrency, 'country-capital-finder': tCapital,
    'concrete-mix-calculator': tConcreteMix, 'brick-calculator': tBrick, 'concrete-volume-calculator': tConcreteVol, 'steel-weight-calculator': tSteelWeight, 'tile-calculator': tTiles, 'ohms-law-calculator': tOhmsLaw, 'voltage-drop-calculator': tVoltageDrop, 'power-converter': tPowerConvert, 'torque-converter': tTorque, 'plaster-calculator': tPlaster, 'paint-calculator': tPaint, 'mortar-calculator': tMortar, 'rcc-slab-calculator': tSlabEst, 'footing-calculator': tFooting, 'excavation-calculator': tExcavation, 'formwork-calculator': tFormwork, 'water-tank-calculator': tTank, 'staircase-calculator': tStaircase, 'block-calculator': tBlocks, 'rebar-calculator': tRebarSlab, 'roofing-sheet-calculator': tRoofing,
    'color-palette-generator': tPalette, 'gradient-generator': tGradient, 'contrast-checker': tContrast, 'aspect-ratio-calculator': tAspect, 'image-color-picker': tImgColorPicker, 'lorem-ipsum-generator': tLorem, 'px-to-rem-converter': tPxRem, 'box-shadow-generator': tShadow, 'file-transfer': tFileTransfer, 'photo-palette': tPhotoPalette, 'svg-optimizer': tSvgOptimizer, 'favicon-generator': tFavicon, 'pattern-generator': tPattern, 'type-scale-calculator': tTypeScale, 'tints-and-shades': tTintsShades, 'border-radius-generator': tRadius, 'svg-to-png': tSvgToPng, 'cmyk-converter': tCmyk, 'paper-sizes': tPaper, 'placeholder-image': tPlaceholder, 'image-to-base64': tImgBase64, 'duotone-maker': tDuotone, 'color-harmonies': tHarmonies, 'christmas-poster': tChristmasPoster,
    'uuid-generator': tUuid, 'timestamp-converter': tTimestamp, 'resume-builder': tResume, 'cover-letter-generator': tCoverLetter, 'salary-converter': tSalary, 'date-calculator': tDateCalc,
    'attendance-register': tAttendanceRegister, 'payslip-generator': tPayslip, 'offer-letter-generator': tOfferLetter, 'working-days-calculator': tWorkingDays, 'notice-period-calculator': tNoticePeriod, 'leave-balance-calculator': tLeaveBalance, 'leave-days-planner': tLeavePlanner, 'overtime-calculator': tOvertime, 'shift-hours-calculator': tShiftHours, 'salary-breakdown': tSalaryBreakdown,
    'gpa-calculator': tGpa, 'study-timer': tStudyTimer, 'quadratic-solver': tQuadratic, 'roman-numeral-converter': tRoman, 'gst-vat-calculator': tGst, 'profit-margin-calculator': tMargin, 'break-even-calculator': tBreakeven, 'invoice-generator': tInvoice, 'quotation-maker': tQuotation, 'receipt-maker': tReceipt, 'business-loan-calculator': tBizLoan, 'uae-gratuity-calculator': tGratuity, 'late-payment-calculator': tLatePay, 'expense-tracker': tExpenses, 'discount-tax-calculator': tDiscountTax, 'roi-calculator': tRoi, 'day-rate-calculator': tDayRate, 'seo-checker': tSeoChecker, 'social-seo-checker': tSocialSeoChecker, 'golden-hour-calculator': tGoldenHour, 'depth-of-field-calculator': tDof, 'print-size-calculator': tPrintSize, 'rule-500-calculator': t500Rule,
    'youtube-money-calculator': tYtMoney, 'hashtag-generator': tHashtags, 'video-file-size-calculator': tVideoSize, 'upload-time-calculator': tUploadTime, 'slow-motion-calculator': tSlowMo, 'film-storage-calculator': tFilmStorage, 'call-sheet-generator': tCallSheet, 'shot-list-generator': tShotList,
    'document-scanner': tScanner, 'notes': tNotes, 'code-snippets': tSnippets, 'document-redaction': tRedact,
    'vocal-remover': tVocalRemover, 'audio-trimmer': tAudioTrimmer, 'audio-speed-changer': tSpeedChanger, 'audio-enhancer': tAudioEnhancer, 'mp3-noise-cleaner': tMp3NoiseCleaner, 'metronome': tMetronome,
    'image-upscaler': tImageUpscaler, 'video-enhancer': tVideoEnhancer, 'status-photo-maker': tStatusMaker,
    'recipe-scaler': tRecipeScaler, 'cooking-converter': tCookingConverter, 'household-budget-planner': tBudgetPlanner, 'daily-expense-tracker': tDailyExpenses, 'grocery-list-maker': tGroceryList, 'electricity-bill-estimator': tElecBill, 'chit-fund-calculator': tChitFund, 'moi-gift-record': tMoiRecord, 'school-fee-reminder': tSchoolFees, 'lpg-tracker': tLpgTracker,
    'bill-splitter': tBillSplitter, 'fuel-cost-calculator': tFuelCost, 'land-area-converter': tLandConverter, 'rent-affordability-calculator': tRentAffordability, 'electricity-cost-calculator': tElecCost, 'marks-percentage-calculator': tMarks, 'attendance-calculator': tAttendance, 'freelance-rate-calculator': tFreelanceRate,
    'pdf-toolkit': tPdfToolkit, 'spreadsheet': tSpreadsheet, 'document-writer': tDocWriter
  };
  function init() {
    var box = document.getElementById('tool');
    if (!box) return;
    var fn = BUILDERS[box.getAttribute('data-t')];
    if (fn) {
      box.innerHTML = ''; fn(box);
      /* results always sit BELOW the inputs (owner's rule) */
      box.querySelectorAll('.res').forEach(function (r) { box.appendChild(r); });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
/* ext-newtab (2026-12-25, owner rule): any link that leaves this site opens in a
   new tab (target=_blank, rel="noopener noreferrer"); on-site links stay same-tab.
   "This site" = same origin AND same top-level path segment (/gearqo/ or
   /toolverse/), so our other sites (hub, Gold, Scanqo, Worldqo) count as external.
   Download/blob anchors and non-http(s) links are never touched. */
(function () {
  function seg(p) { var s = String(p || '').split('/'); for (var i = 0; i < s.length; i++) { if (s[i]) return s[i]; } return ''; }
  function upgrade(a) {
    if (!a || a.tagName !== 'A' || a.hasAttribute('download')) return;
    var href = a.getAttribute('href');
    if (!href) return;
    var u;
    try { u = new URL(href, window.location.href); } catch (e) { return; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
    var external = u.origin !== window.location.origin || seg(u.pathname) !== seg(window.location.pathname);
    if (!external) return;
    if (a.target !== '_blank') a.target = '_blank';
    var parts = (a.getAttribute('rel') || '').split(/\s+/), out = [], i;
    for (i = 0; i < parts.length; i++) { if (parts[i] && out.indexOf(parts[i]) === -1) out.push(parts[i]); }
    if (out.indexOf('noopener') === -1) out.push('noopener');
    if (out.indexOf('noreferrer') === -1) out.push('noreferrer');
    a.setAttribute('rel', out.join(' '));
  }
  function scan(root) {
    if (!root || !root.querySelectorAll) return;
    var list = root.querySelectorAll('a[href]');
    for (var i = 0; i < list.length; i++) upgrade(list[i]);
  }
  function start() {
    scan(document);
    if (!window.MutationObserver || !document.documentElement) return;
    var mo = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var m = muts[i], j, n;
        if (m.type === 'attributes') { upgrade(m.target); continue; }
        for (j = 0; j < m.addedNodes.length; j++) {
          n = m.addedNodes[j];
          if (n.nodeType !== 1) continue;
          if (n.tagName === 'A') upgrade(n);
          scan(n);
        }
      }
    });
    mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

/* pwa-track: GA4 PWA install/launch events */
(function(){function t(n){if(window.gtag){try{gtag('event',n);}catch(e){}}}window.addEventListener('appinstalled',function(){t('pwa_install');try{var _qb=JSON.stringify({s:'gearqo'});if(navigator.sendBeacon){navigator.sendBeacon('https://qo-stats.webtechqo.workers.dev/i',_qb);}else if(window.fetch){fetch('https://qo-stats.webtechqo.workers.dev/i',{method:'POST',body:_qb,headers:{'Content-Type':'text/plain'},keepalive:true}).catch(function(){});}}catch(e){}});try{var s=(window.matchMedia&&window.matchMedia('(display-mode: standalone)').matches)||window.navigator.standalone===true;if(s&&!sessionStorage.getItem('pwa_launch')){sessionStorage.setItem('pwa_launch','1');t('pwa_launch');}}catch(e){}})();
