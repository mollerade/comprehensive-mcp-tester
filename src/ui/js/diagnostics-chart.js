/* ── Diagnostics latency chart: pure geometry and SVG builders ── */

function niceStep(rawStep) {
  var mag = Math.pow(10, Math.floor(Math.log(rawStep) / Math.LN10));
  var norm = rawStep / mag;
  var mult = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  return mult * mag;
}

function chartDataMax(probes, slowMs, hintMax) {
  var dataMax = hintMax != null ? hintMax : 0;
  for (var k = 0; k < probes.length; k++) {
    if (probes[k].ok && probes[k].ms != null && probes[k].ms > dataMax) dataMax = probes[k].ms;
  }
  if (slowMs > dataMax) dataMax = slowMs;
  return dataMax > 0 ? dataMax : 1;
}

function chartScale(probes, w, h, opts) {
  var padL = 44, padR = 10, padT = 12, padB = 20;
  var slowMs = (opts && opts.slowMs != null) ? opts.slowMs : diag.slowMs;
  var dataMax = chartDataMax(probes, slowMs, opts && opts.maxMs);
  var step = niceStep((dataMax * 1.05) / 3);
  var tickCount = Math.max(1, Math.ceil((dataMax * 1.05) / step));
  var maxV = step * tickCount, n = probes.length;
  var plotW = w - padL - padR, plotH = h - padT - padB;
  return {
    w: w, h: h, padL: padL, padR: padR, padT: padT, padB: padB, baseY: padT + plotH,
    step: step, tickCount: tickCount, maxV: maxV, slowMs: slowMs,
    xOf: function(i) { return padL + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW); },
    yOf: function(v) { return padT + plotH - (v / maxV) * plotH; }
  };
}

function flushRun(cur, dots, segments) {
  if (cur.length === 1) dots.push(cur[0]);
  else if (cur.length > 1) segments.push(cur);
}

function splitChartSeries(probes, scale) {
  var segments = [], dots = [], failures = [], cur = [];
  for (var i = 0; i < probes.length; i++) {
    var p = probes[i];
    if (p.ok && p.ms != null) cur.push({ i: i, x: scale.xOf(i), y: scale.yOf(p.ms), ms: p.ms });
    else {
      flushRun(cur, dots, segments);
      cur = [];
      if (!p.ok) failures.push({ i: i, x: scale.xOf(i) });
    }
  }
  flushRun(cur, dots, segments);
  return { segments: segments, dots: dots, failures: failures };
}

function chartGeometry(probes, w, h, opts) {
  var scale = chartScale(probes, w, h, opts);
  var series = splitChartSeries(probes, scale);
  return Object.assign(scale, series);
}

function svgAxes(g, probes) {
  var svg = '';
  for (var i = 0; i <= g.tickCount; i++) {
    var val = g.step * i, y = g.yOf(val);
    svg += '<line x1="' + g.padL + '" y1="' + y.toFixed(1) + '" x2="' + (g.w - g.padR) + '" y2="' + y.toFixed(1) + '" stroke="var(--viz-grid)" stroke-width="1"/>';
    svg += '<text x="' + (g.padL - 6) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end" font-size="9" fill="var(--viz-muted)" font-family="ui-monospace,monospace">' + fmtMs(val) + '</text>';
  }
  if (g.slowMs < g.maxV) {
    var ty = g.yOf(g.slowMs);
    svg += '<line x1="' + g.padL + '" y1="' + ty.toFixed(1) + '" x2="' + (g.w - g.padR) + '" y2="' + ty.toFixed(1) + '" stroke="var(--st-slow)" stroke-width="1.5" stroke-dasharray="4 3"/>';
    svg += '<text x="' + (g.w - g.padR) + '" y="' + (ty - 4).toFixed(1) + '" text-anchor="end" font-size="9" fill="var(--st-slow)" font-family="ui-monospace,monospace">slow threshold</text>';
  }
  svg += '<line x1="' + g.padL + '" y1="' + g.baseY + '" x2="' + (g.w - g.padR) + '" y2="' + g.baseY + '" stroke="var(--viz-axis)" stroke-width="1"/>';
  svg += '<text x="' + g.padL + '" y="' + (g.h - 6) + '" font-size="9" fill="var(--viz-muted)" font-family="ui-monospace,monospace">' + fmtClock(probes[0].t) + '</text>';
  if (probes.length > 1) {
    svg += '<text x="' + (g.w - g.padR) + '" y="' + (g.h - 6) + '" text-anchor="end" font-size="9" fill="var(--viz-muted)" font-family="ui-monospace,monospace">' + fmtClock(probes[probes.length - 1].t) + '</text>';
  }
  return svg;
}

function svgPath(g) {
  var svg = '';
  for (var d = 0; d < g.dots.length; d++) {
    svg += '<circle cx="' + g.dots[d].x.toFixed(1) + '" cy="' + g.dots[d].y.toFixed(1) + '" r="2.5" fill="var(--viz-line)"/>';
  }
  for (var s = 0; s < g.segments.length; s++) {
    var seg = g.segments[s], path = '';
    for (var q = 0; q < seg.length; q++) {
      path += (q ? 'L' : 'M') + seg[q].x.toFixed(1) + ' ' + seg[q].y.toFixed(1) + ' ';
    }
    var last = seg[seg.length - 1];
    svg += '<path d="' + path.trim() + '" fill="none" stroke="var(--viz-line)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';
    svg += '<circle cx="' + last.x.toFixed(1) + '" cy="' + last.y.toFixed(1) + '" r="2" fill="var(--viz-line)"/>';
  }
  for (var f = 0; f < g.failures.length; f++) {
    svg += '<rect x="' + (g.failures[f].x - 1.5).toFixed(1) + '" y="' + (g.baseY - 9) + '" width="3" height="9" rx="1.5" fill="var(--st-fail)"/>';
  }
  return svg;
}
