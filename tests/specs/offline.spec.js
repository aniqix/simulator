// After one visit every page opens with no network, on a plain host and on one that,
// like Cloudflare, sends /theory.html to /theory.
const http = require('http'), fs = require('fs'), path = require('path');
const { test, expect } = require('@playwright/test');

const ROOT = path.resolve(__dirname, '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
function host(shortAddresses) {
  return new Promise((ok) => {
    const s = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://x'); let p = u.pathname;
      if (shortAddresses && p.endsWith('.html')) return res.writeHead(307, { Location: p.replace(/(index)?\.html$/, '') + u.search }).end();
      if (p.endsWith('/')) p += 'index.html'; else if (shortAddresses && !path.extname(p)) p += '.html';
      fs.readFile(path.join(ROOT, p), (err, buf) => (err ? res.writeHead(404).end() : res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' }).end(buf)));
    }).listen(0, () => ok(s));
  });
}

for (const short of [false, true]) {
  test(`every page opens offline, ${short ? 'short' : 'plain'} addresses`, async ({ browser }) => {
    const s = await host(short), base = `http://localhost:${s.address().port}/`;
    const ctx = await browser.newContext({ serviceWorkers: 'allow' }), page = await ctx.newPage();
    await page.goto(base);
    await page.evaluate(async () => { await navigator.serviceWorker.ready; if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true })); });
    s.closeAllConnections(); await new Promise((r) => s.close(r));
    for (const [u, h] of [['', 'What do you want to simulate?'], ['index.html', 'What do you want to simulate?'], ['bench.html', 'Breadboard'], ['digital.html', 'Digital breadboard'], ['fpga.html', 'FPGA board'], ['kmap.html', 'K-map solver'], ['netlist.html', 'PSpice netlist'], ['theory.html', 'Theory'], ['about.html', 'About Simulator'],
      ['bench.html?exp=bridge&view=reference', 'Full-wave bridge rectifier'], ...(short ? [['theory', 'Theory'], ['digital?exp=decade-7seg&view=reference', 'Decade counter on a display (7490 + 7447)']] : [])]) {
      await page.goto(base + u);
      await expect(page.locator('h1').first(), u).toHaveText(h);
      if (u === 'fpga.html') { await expect(page.locator('#speed'), 'the board runs with no network').toHaveText(/MHz$/, { timeout: 15000 }); await page.locator('#example').selectOption('testbench'); await page.locator('#simulate').click(); await expect(page.locator('#ran'), 'so does a testbench').toHaveText(/^Finished/, { timeout: 15000 }); }
    }
    await ctx.close();
  });
}
