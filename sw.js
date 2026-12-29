// Offline support. Every page and script is stored on the first visit, so the app keeps
// working with no internet. When online, the newest version always loads first.
const VERSION = 'bn-45';
const FILES = [
  "./",
  "about.html",
  "analog-bench.html",
  "analog.html",
  "assets/apple-touch-icon.png",
  "assets/favicon.svg",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "assets/icon-maskable.png",
  "bench.html",
  "breadboard.html",
  "css/analog-lab.css",
  "css/analog.css",
  "css/base.css",
  "css/guide.css",
  "css/hardware.css",
  "css/kmap.css",
  "css/lab.css",
  "css/netlist.css",
  "css/trainer.css",
  "digital.html",
  "hardware.html",
  "index.html",
  "js/analog-lab.js",
  "js/analog/abench.js",
  "js/analog/aboard.js",
  "js/analog/aexperiments.js",
  "js/analog/atrainer.js",
  "js/analog/engine.js",
  "js/analog/presets.js",
  "js/analog/schematic.js",
  "js/analog/meters.js",
  "js/analog/liveschem.js",
  "js/analog/analyse.js",
  "js/analog/plot.js",
  "js/analog/scope.js",
  "js/analog/tour.js",
  "js/breadboard.js",
  "js/digital-lab.js",
  "js/digital/autobuild.js",
  "js/digital/autofix.js",
  "js/digital/bench.js",
  "js/digital/board.js",
  "js/digital/chips.js",
  "js/digital/experiments.js",
  "js/digital/model.js",
  "js/digital/pinout.js",
  "js/hardware.js",
  "js/hardware/anatomy.js",
  "js/hardware/common.js",
  "js/hardware/dc.js",
  "js/hardware/registry.js",
  "js/hardware/transformer.js",
  "js/hardware/wiring.js",
  "js/kmap.js",
  "js/netlist.js",
  "js/netlist/build.js",
  "js/netlist/devices.js",
  "js/netlist/examples.js",
  "js/netlist/expr.js",
  "js/netlist/library.js",
  "js/netlist/parse.js",
  "js/netlist/run.js",
  "js/netlist/traces.js",
  "js/netlist/worker.js",
  "js/sandbox.js",
  "js/shared/boolean.js",
  "js/shared/lab-side.js",
  "js/shared/pinch.js",
  "js/shared/share.js",
  "js/shared/touchgate.js",
  "js/shared/wide.js",
  "js/shared/viewlock.js",
  "js/shared/site.js",
  "js/shared/projects.js",
  "js/shared/help.js",
  "js/shared/features.js",
  "js/shared/icons.js",
  "js/theory.js",
  "js/theory/bias.js",
  "js/theory/fsm.js",
  "js/theory/junction.js",
  "js/theory/kit.js",
  "js/theory/logic.js",
  "js/theory/mosfet.js",
  "js/theory/pla.js",
  "js/theory/response.js",
  "js/theory/convert.js",
  "js/theory/diode.js",
  "js/theory/topic-bias.js",
  "js/theory/topic-convert.js",
  "js/theory/timing.js",
  "js/theory/topic-diode.js",
  "js/theory/topic-fsm.js",
  "js/theory/topic-junction.js",
  "js/theory/topic-logic.js",
  "js/theory/topic-mosfet.js",
  "js/theory/topic-pla.js",
  "js/theory/topic-response.js",
  "js/theory/topic-timing.js",
  "js/theory/topic-convolve.js",
  "js/theory/topic-crystal.js",
  "js/theory/topic-damping.js",
  "js/theory/topic-delay.js",
  "js/theory/topic-drude.js",
  "js/theory/topic-field.js",
  "js/theory/topic-fourier.js",
  "js/theory/topic-heat.js",
  "js/theory/topic-heatcap.js",
  "js/theory/topic-load.js",
  "js/theory/topic-model.js",
  "js/theory/topic-phasor.js",
  "js/theory/topic-pushpull.js",
  "js/theory/topic-special.js",
  "js/theory/topic-step.js",
  "js/theory/topic-three.js",
  "js/theory/topic-uart.js",
  "js/theory/topic-zone.js",
  "js/toolkit.js",
  "kmap.html",
  "logic-bench.html",
  "netlist.html",
  "practice.html",
  "revision.html",
  "theory.html",
  "sandbox.html",
  "toolkit.html",
  "manifest.webmanifest",
  "css/fpga.css",
  "fpga.html",
  "js/fpga.js",
  "js/fpga/bench.js",
  "js/fpga/board.js",
  "js/fpga/compile.js",
  "js/fpga/design.js",
  "js/fpga/examples.js",
  "js/fpga/exercises.js",
  "js/fpga/flow.js",
  "js/fpga/lcd.js",
  "js/fpga/lex.js",
  "js/fpga/monitor.js",
  "js/fpga/parse.js",
  "js/fpga/pins.js",
  "js/fpga/serial.js",
  "js/fpga/sim.js",
  "js/fpga/terminal.js",
  "js/fpga/value.js",
  "js/fpga/waves.js",
  "js/fpga/worker.js"
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Cloudflare sends /theory.html to /theory. The stored copy then counts as redirected, and a browser
// refuses that for opening a page, so hand over a clean copy; and look /theory up under its file name.
async function find(c, req) {
  const hit = await c.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' && await c.match(new URL(req.url).pathname + '.html'));
  return hit?.redirected ? new Response(hit.body, hit) : hit;
}

const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // fonts: keep the stored copy, download once
  if (FONT_HOSTS.includes(url.hostname)) {
    e.respondWith(caches.open(VERSION).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }));
    return;
  }
  if (url.origin !== location.origin) return;

  // our own files: network first so updates show at once, stored copy when offline
  e.respondWith((async () => {
    const c = await caches.open(VERSION);
    const stored = await find(c, req);
    const net = fetch(req, { cache: 'no-cache' }).then((res) => { if (res.ok) c.put(req, res.clone()); return res; });
    net.catch(() => {});
    try {
      // on a very slow connection, fall back to the stored copy after 4 s
      if (!stored) return await net;
      return await Promise.race([net, new Promise((_, no) => setTimeout(() => no(new Error('slow')), 4000))]);
    } catch {
      const hit = stored || await find(c, req);
      if (hit) return hit;
      if (req.mode === 'navigate') return (await find(c, 'index.html')) || Response.error();
      return Response.error();
    }
  })());
});
