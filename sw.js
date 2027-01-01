/* Monster (the locked site): its service worker.
 *
 * The site's own pages and scripts are in bundle.bin, locked (AES-GCM). The key is on the player's phone only,
 * once the secret code was typed on the locked page (index.html, which keeps it in IndexedDB "monster-lock").
 * With the key, this worker opens the bundle and runs the site's service worker from it (sw.js of the bundle,
 * see the end of that file); without it, the locked page is all there is. Ren'Py's engines are not locked.
 */
'use strict';

const VERSION = '107e4612e843';
// (what belongs to this version: bundle.bin's and rest.bin's SHA-256, and the lock's own number for it)
const BUNDLE = '99XUhyE4DDhYVTEORpd32YWY1zvcQ660BfXP96nW5Ic=', IV = 'xFPfy7Ftoc0nTmEE', REST = '8gNa0qwly49KezT9WhvQO2xmdHxC0cMovClLOuWgy5o=';
const PLAIN = 'monster-plain-' + VERSION;
const PLAIN_FILES = ['./', 'lock.json', 'bundle.bin', 'rest.bin', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
const SCOPE = new URL(self.registration.scope);
// the page up to its mark: the lock screen (nothing of the games, nothing to hide)
const FIRST = "<!doctype html>\n<html lang=\"ar\" dir=\"rtl\">\n<head>\n  <meta charset=\"utf-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1, viewport-fit=cover\">\n  <meta name=\"apple-mobile-web-app-capable\" content=\"yes\">\n  <meta name=\"mobile-web-app-capable\" content=\"yes\">\n  <meta name=\"apple-mobile-web-app-status-bar-style\" content=\"black-translucent\">\n  <meta name=\"apple-mobile-web-app-title\" content=\"Monster\">\n  <meta name=\"theme-color\" content=\"#0d0919\">\n  <link rel=\"manifest\" href=\"manifest.webmanifest\">\n  <link rel=\"apple-touch-icon\" href=\"icon-180.png\">\n  <link rel=\"icon\" href=\"icon-192.png\">\n  <meta name=\"color-scheme\" content=\"dark\">\n  <!-- what the iPhone shows while it starts Monster: the sign (lock/start.py draws them) -->\n  <link rel=\"apple-touch-startup-image\" media=\"(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)\" href=\"start-1290x2796.png\">\n  <link rel=\"apple-touch-startup-image\" media=\"(device-width: 440px) and (device-height: 956px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)\" href=\"start-1320x2868.png\">\n  <link rel=\"apple-touch-startup-image\" media=\"(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)\" href=\"start-1179x2556.png\">\n  <link rel=\"apple-touch-startup-image\" media=\"(device-width: 402px) and (device-height: 874px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)\" href=\"start-1206x2622.png\">\n  <link rel=\"apple-touch-startup-image\" media=\"(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)\" href=\"start-1170x2532.png\">\n  <link rel=\"apple-touch-startup-image\" media=\"(device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)\" href=\"start-1284x2778.png\">\n  <style>\n:root {\n  --bg: #0d0919;\n  --card: rgba(255, 255, 255, .075);\n  --card-high: rgba(255, 255, 255, .13);\n  --line: rgba(255, 255, 255, .09);\n  --dim: rgba(255, 255, 255, .58);\n  --pink: #f559b8;\n  --violet: #bd73ff;\n  --indigo: #7b5cff;\n  --deep: #1a1428;\n  --art1: #a97bff;\n  --art2: #8c63f5;\n  --ink: var(--violet);\n  color-scheme: dark;\n}\nhtml[data-theme=\"black\"] { --bg: #000; --pink: #9a9ab0; --violet: #6e6e85; --indigo: #3d3d4d; --deep: #151519; --art1: #5c5c6e; --art2: #2f2f3b; --ink: #b9b9cc; }\nhtml[data-theme=\"red\"] { --bg: #120609; --pink: #ff8a5c; --violet: #ff4766; --indigo: #c8123c; --deep: #241015; --art1: #ff6b6b; --art2: #c8123c; --ink: #ff6b83; }\nhtml[data-theme=\"blue\"] { --bg: #060c19; --pink: #3fc8f5; --violet: #4b8cff; --indigo: #3f55f0; --deep: #111a2e; --art1: #5aa2ff; --art2: #3a55e8; --ink: #6aa4ff; }\nhtml[data-theme=\"green\"] { --bg: #05110c; --pink: #5fcf6a; --violet: #17a673; --indigo: #0b7a5e; --deep: #0f211a; --art1: #3ccf8e; --art2: #0e8c68; --ink: #3fd69a; }\nhtml[data-theme=\"gold\"] { --bg: #110c04; --pink: #f0a323; --violet: #d9780f; --indigo: #b0450c; --deep: #231a0b; --art1: #f5b13d; --art2: #d0700f; --ink: #f5b13d; }\n* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }\nhtml, body { margin: 0; background: var(--bg); color: #fff; font: 16px/1.5 -apple-system, \"SF Arabic\", \"Geeza Pro\", system-ui, sans-serif; }\n.tabs {\n  position: fixed; z-index: 4; left: 50%; bottom: max(14px, calc(env(safe-area-inset-bottom) - 12px)); transform: translateX(-50%);\n  width: min(360px, calc(100vw - 48px)); height: 64px; padding: 4px; display: flex; border-radius: 32px; isolation: isolate; touch-action: none;\n  background: linear-gradient(180deg, rgba(255, 255, 255, .13), rgba(255, 255, 255, .05)), color-mix(in srgb, var(--deep) 42%, transparent);\n  -webkit-backdrop-filter: blur(22px) saturate(190%); backdrop-filter: blur(22px) saturate(190%);\n  box-shadow: inset 0 0 0 .5px rgba(255, 255, 255, .22), inset 0 1.5px 1px -.5px rgba(255, 255, 255, .5), inset 0 -1.5px 1px -.5px rgba(255, 255, 255, .2), 0 12px 34px rgba(0, 0, 0, .42);\n}\nsvg { display: block; }\nbutton { font: inherit; color: #fff; border: 0; border-radius: 14px; padding: 12px 14px; background: var(--card-high); cursor: pointer; touch-action: manipulation; }\n.gp-glow { position: absolute; top: -40px; left: 50%; width: 420px; height: 360px; transform: translateX(-50%); background-size: cover; background-position: center; filter: blur(70px) saturate(1.4); opacity: .45; pointer-events: none; }\n.hero .face { position: absolute; top: 22%; left: 50%; width: 30%; aspect-ratio: 1; transform: translate(-50%, -50%); border-radius: 22%; overflow: hidden; box-shadow: 0 10px 30px rgba(0, 0, 0, .45); background: linear-gradient(135deg, var(--art1), var(--art2)); display: flex; align-items: center; justify-content: center; }\n.con-lay .big { position: absolute; left: 50%; top: 43%; width: min(46vw, 210px, 34vh); aspect-ratio: 1; transform: translate(-50%, -50%); border-radius: 24%; overflow: hidden; box-shadow: 0 20px 50px rgba(0, 0, 0, .5); background: linear-gradient(135deg, var(--art1), var(--art2)); display: flex; align-items: center; justify-content: center; }\n#phone, #slate, .ph-home, html:not(.phone) #slateRow { display: none; }\nhtml.phone body:not(.has-wall)::before, .slate-pic { background: radial-gradient(90% 55% at 100% 0, var(--pink), transparent 70%), radial-gradient(90% 50% at 0 45%, var(--indigo), transparent 72%), radial-gradient(110% 60% at 80% 100%, var(--violet), transparent 75%), var(--bg); }\n.web-out { position: absolute; z-index: 1; left: 50%; bottom: calc(var(--wb) + 70px); transform: translateX(-50%); min-height: 44px; padding: 0 20px; border-radius: 22px; background: #2f7bff; font-size: 15px; font-weight: 700; white-space: nowrap; box-shadow: 0 6px 20px rgba(0, 0, 0, .35); }\nhtml.phone.slated #slate { display: flex; flex-direction: column; position: fixed; inset: 0; z-index: 41; overflow: hidden; touch-action: none; padding: calc(env(safe-area-inset-top) + 10px) 16px calc(env(safe-area-inset-bottom) + 14px); background: var(--bg); -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }\n#slate.mv { transition: transform .42s cubic-bezier(.25, .9, .3, 1); }\n#slate.up { transform: translateY(-103%); }\n.slate-pic { position: absolute; inset: 0; background-position: center; background-size: cover; }\n#slateBare { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }\nhtml.phone.bare #slate, html.bare { background: #000; }\n.slate-pic { transition: opacity .3s ease; }\nhtml.bare .slate-pic { opacity: 0; }\n.slate-pic img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }\n.slate-pic::after { content: \"\"; position: absolute; inset: 0; background: linear-gradient(rgba(0, 0, 0, .34), transparent 45%, rgba(0, 0, 0, .36)); }\n#slate .net, .slate-clock, #slateOpen { position: relative; }\n.slate-clock { margin-top: 20px; text-align: center; color: var(--ck, #fff); font-size: 21px; font-weight: 700; line-height: 1.35; text-shadow: 0 1px 10px rgba(0, 0, 0, .35); }\n.slate-clock strong { display: block; font: 700 min(112px, 28vw)/1.02 -apple-system, \"SF Pro Display\", system-ui, sans-serif; letter-spacing: -.035em; font-variant-numeric: tabular-nums; }\n#slateOpen { margin: auto auto min(11vh, 96px); min-width: 220px; min-height: 48px; background: none; color: #fff; font-size: 15px; font-weight: 600; text-shadow: 0 1px 5px rgba(0, 0, 0, .8); animation: slateHint 2.2s ease-in-out infinite; }\n#slateOpen svg { display: block; width: 26px; margin: 0 auto 6px; }\n@keyframes slateHint { 50% { transform: translateY(-7px); } }\n@media (max-height: 560px) {\n  .slate-clock { margin-top: 4px; }\n  .slate-clock strong { font-size: min(96px, 30vh); }\n  html.phone #phone { flex-basis: 220px; }\n  .ph-pages { min-height: 96px; margin-top: 6px; }\n  .ph-page { row-gap: 10px; }\n  .ph-dots { margin: 0 0 6px; padding: 5px 10px; }\n  .ph-dock { height: 76px; }\n  html.phone #phone { padding-bottom: calc(max(env(safe-area-inset-bottom) - 12px, 8px) + 78px); }\n  .ph-ic { width: 58px; height: 58px; }\n}\n@media (prefers-reduced-motion: reduce) { #slate.mv { transition: none; } #slateOpen, #phone.in *, html.phone .gp, html.phone .pane.come .pane-in { animation-duration: .01s !important; animation-delay: 0s !important; } }\n.slate-clock strong { font-family: var(--cf, -apple-system, system-ui, sans-serif); font-weight: var(--cw, 700); }\n#slate.turn-1 .slate-clock, #slate.turn-1 .slate-wid { animation: slTurn1 .38s cubic-bezier(.2, .9, .3, 1); }\n#slate.turn--1 .slate-clock, #slate.turn--1 .slate-wid { animation: slTurn2 .38s cubic-bezier(.2, .9, .3, 1); }\n#slate.turn-1 .slate-pic, #slate.turn--1 .slate-pic { animation: slPic .4s ease; }\n#slate.drop { animation: slDrop .42s cubic-bezier(.25, .9, .3, 1); }\n.slate-wid { position: relative; align-self: stretch; max-width: 430px; width: 100%; margin: 14px auto 0; display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }\n.slate-mode { position: relative; align-self: center; margin-top: 14px; display: inline-flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 700; color: #fff; text-shadow: 0 1px 5px rgba(0, 0, 0, .7); }\n.slate-mode[hidden] { display: none; }\n.slate-mode svg { width: 18px; }\n.slate-dots { position: absolute; left: 0; right: 0; bottom: calc(env(safe-area-inset-bottom) + 22px); display: flex; justify-content: center; gap: 8px; pointer-events: none; }\n.slate-dots i { width: 7px; height: 7px; border-radius: 50%; background: rgba(255, 255, 255, .4); }\n.slate-dots .on { background: #fff; }\n#slate .net:not(.off) { display: none; }\n#cc.bye .cc-in { transform: translateY(-40px); transition: transform .19s ease-in; }\nhtml.phone.floats:not(.slated):not(.is-locked) #float { display: flex; }\n@media (max-height: 520px) { .slate-wid { display: none; } .cc-in { max-width: 420px; } }\n@media (prefers-reduced-motion: reduce) { #slate *, #slate.drop, #cc, .cc-in, #floatBox { animation-duration: .01s !important; } }\n#slate.tiny:not(.stand) .slate-clock { display: flex; justify-content: center; align-items: baseline; gap: 10px; margin-top: 8px; }\n#slate.tiny:not(.stand) .slate-clock strong { font-size: 23px; letter-spacing: 0; line-height: 1.35; }\nhtml.phone.slated #slate.stand { justify-content: center; padding-top: 0; padding-bottom: 0; }\n#slate.stand .slate-clock { margin: 0; font-size: 24px; }\n#slate.stand .slate-clock strong { font-size: min(64vh, 34vw); line-height: .95; }\n#slate.stand .net, #slate.stand .slate-mode, #slate.stand #slateOpen { display: none; }\n#slate.night .slate-pic { display: none; }\n#slate.night { background: #000 !important; --ck: #e0322b !important; }\n#slate.night .slate-clock { text-shadow: none; color: #e0322b; }\n#aiSay { position: fixed; z-index: 2147483300; left: 50%; top: calc(env(safe-area-inset-top) + 48px); transform: translateX(-50%); max-width: 80%; padding: 8px 16px; border-radius: 18px; background: rgba(24, 24, 30, .95); color: #fff; text-align: center; font-size: 14px; opacity: 0; transition: opacity .3s; pointer-events: none; }\n</style>\n  <script>\n    // a new Monster came since this page began to open (app.js opens it again when nothing is being done on it); and if the\n    // page's own script did not get to its end, the page opens again by itself, once\n    (function () {\n      var sw = navigator.serviceWorker;\n      window.monsterStale = false;\n      if (sw && sw.controller) sw.addEventListener('controllerchange', function () { window.monsterStale = true; });\n      window.addEventListener('load', function () {\n        setTimeout(function () {\n          try {\n            if (window.monsterUp || Date.now() - (+sessionStorage.getItem('monster-again') || 0) < 60000) return;\n            sessionStorage.setItem('monster-again', String(Date.now()));\n            sessionStorage.removeItem('monster-opened');\n            location.reload();\n          } catch (e) { /* as it is */ }\n        }, 1200);\n      });\n    })();\n    // the colours chosen (the settings: «ألوان التطبيق»), and Monster's sign once each time it is opened (app.css «the opening»)\n    // What is kept (localStorage) can take the iPhone more than a second to give just after Monster starts, and nothing is\n    // drawn meanwhile. So when Monster was just opened, its lock screen is drawn first with what needs nothing kept (the time,\n    // on black: «bare»), and only then is the rest asked for (monsterLook, below and at the mark). The lock screen turned\n    // off, or another look: a cookie says so (app.js, bareKeep).\n    window.monsterTimes = [performance.now()];\n    window.monsterBare = !location.search && !/^#open-/.test(location.hash) && !document.referrer && !/monster-bare=0/.test(document.cookie)\n      && (navigator.standalone === true || matchMedia('(display-mode: standalone)').matches || /[#&]bare/.test(location.hash));\n    window.monsterLook = function () {\n      window.monsterLook = function () {};\n      var bare = window.monsterBare, t0 = performance.now();\n      if (bare) document.documentElement.classList.remove('phone', 'slated');\n      try {\n        // (once: the look as it was asked back: the lock screen on, no focus mode on nor coming on by the clock; what each hides is kept)\n        if (!localStorage.getItem('monster-back-1')) {\n          localStorage.setItem('monster-back-1', '1');\n          ['monster-slate-off', 'monster-focus-now', 'monster-focus-auto', 'monster-dim-now'].forEach(function (k) { localStorage.removeItem(k); });\n          var modes = JSON.parse(localStorage.getItem('monster-focus') || 'null');\n          if (modes) { Object.keys(modes).forEach(function (k) { if (modes[k]) modes[k].timed = false; }); localStorage.setItem('monster-focus', JSON.stringify(modes)); }\n        }\n        var theme = localStorage.getItem('monster-theme');\n        window.monsterTimes.push(performance.now() - t0);   // (how long the phone took to give what is kept)\n        // the look (the settings: «شكل التطبيق»): as a phone's screen with its games for apps, a console's home, or the plain one\n        var look = localStorage.getItem('monster-shape');\n        document.documentElement.classList.add(look === 'console' || look === 'plain' ? look : 'phone');\n        // straight into a game (app.js, «افتحها ع طول», or the game's own icon): nothing of Monster's is shown, only black until\n        // the game's page comes (the face's lock is still asked). Not when the last time the game did not come up\n        var link = /^#open-([\\w-]+)$/.exec(location.hash), to = link ? link[1] : !location.hash && !location.search && !sessionStorage.getItem('monster-went') && localStorage.getItem('monster-straight');\n        sessionStorage.setItem('monster-went', '1');\n        if (to && localStorage.getItem('monster-straight-try')) { to = null; localStorage.removeItem('monster-straight-try'); }\n        if (to) {\n          window.monsterStraight = to;\n          document.documentElement.classList.add('straight');\n          sessionStorage.setItem('monster-slid', '1');\n          sessionStorage.setItem('monster-opened', '1');\n        }\n        // the phone look's own lock screen: once each time Monster is opened (not when back from a game), app.js «the lock screen»\n        if (document.documentElement.classList.contains('phone') && !/[?&]test=/.test(location.search) && !sessionStorage.getItem('monster-slid') && !localStorage.getItem('monster-slate-off')) document.documentElement.classList.add('slated');\n        if (theme && theme !== 'violet') document.documentElement.setAttribute('data-theme', theme);\n        if (!/[?&]test=/.test(location.search) && !sessionStorage.getItem('monster-opened')) {\n          sessionStorage.setItem('monster-opened', '1');\n          // (with the lock screen: straight to it)\n          if (!document.documentElement.classList.contains('slated')) document.documentElement.classList.add('opening');\n        }\n        // the lock (the settings: «قفل بالوجه»): closed each time Monster is opened, until the face opens it (app.js)\n        if (localStorage.getItem('monster-faceid') && sessionStorage.getItem('monster-unlocked') !== '1') document.documentElement.classList.add('is-locked');\n      } catch (e) { /* ignore */ }\n      if (window.monsterQuick) window.monsterQuick();\n      if (bare) document.documentElement.classList.remove('bare');\n    };\n    if (window.monsterBare) document.documentElement.classList.add('phone', 'slated', 'bare'); else window.monsterLook();\n    // the time and the day, as the lock screen has them\n    window.monsterClock = function () {\n      var t = new Date(), h = '', m = '';\n      try {\n        // (12 or 24 hours, as the phone's own language has it)\n        new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', numberingSystem: 'latn' }).formatToParts(t).forEach(function (x) {\n          if (x.type === 'hour') h = x.value; else if (x.type === 'minute') m = x.value;\n        });\n      } catch (e) { /* below */ }\n      if (!h || !m) { h = String((t.getHours() + 11) % 12 + 1); m = String(t.getMinutes()).padStart(2, '0'); }\n      return [h + ':' + m, ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'][t.getDay()] + ' ' + t.getDate() + '/' + (t.getMonth() + 1)];\n    };\n  </script>\n  <title>Monster</title>\n</head>\n<body>\n  <!-- (up to the mark below: what the phone gets at once, before the rest of Monster is unlocked: lock/build.py, first) -->\n  <!-- the phone look's lock screen: its picture, the phone's own time, and whether there is internet; a finger up opens it -->\n  <div id=\"slate\" aria-label=\"شاشة القفل\">\n    <img id=\"slateBare\" alt=\"\" src=\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='430' height='932'%3E%3Crect width='430' height='932'/%3E%3C/svg%3E\">\n    <div id=\"slatePic\" class=\"slate-pic\"></div>\n    <div class=\"net\" role=\"status\"><svg viewBox=\"0 0 24 18\" aria-hidden=\"true\"><path d=\"M2 6.500a14.500 14.500 0 0 1 20 0M5.600 10.300a9.400 9.400 0 0 1 12.800 0\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.600\" stroke-linecap=\"round\"/><circle cx=\"12\" cy=\"14.800\" r=\"2.300\" fill=\"currentColor\"/><path class=\"cut\" d=\"M3.500 1.500 20.500 16.500\" stroke=\"currentColor\" stroke-width=\"2.600\" stroke-linecap=\"round\"/></svg><span></span></div>\n    <div class=\"slate-clock\"><span id=\"slateDay\"></span><strong id=\"slateTime\" dir=\"ltr\"></strong></div>\n    <div id=\"slateWid\" class=\"slate-wid\"></div>\n    <span id=\"slateMode\" class=\"slate-mode\" hidden></span>\n    <div id=\"slateDots\" class=\"slate-dots\"></div>\n    <button id=\"slateOpen\"><svg viewBox=\"0 0 24 12\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"6\" r=\"4.500\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.600\"/><circle cx=\"12\" cy=\"6\" r=\"1.800\" fill=\"currentColor\"/></svg>اكبس ليفتح</button>\n  </div>\n  <script>\n    // the lock screen whole at the first look, before the app's own script: its time, and the light copy of its picture that\n    // app.js keeps (slateQuick)\n    (function () {\n      var now = window.monsterClock();\n      document.getElementById('slateTime').textContent = now[0];\n      document.getElementById('slateDay').textContent = now[1];\n    })();\n    window.monsterQuick = function () {\n      var q = null, slate = document.getElementById('slate');\n      if (!document.documentElement.classList.contains('slated')) return;\n      try { q = JSON.parse(localStorage.getItem('monster-slate-quick')); } catch (e) { /* none */ }\n      if (!q) return;\n      // (as a picture of the page too: the iPhone waits for one before it shows a page that is still coming)\n      if (/^data:image\\/jpeg;base64,[\\w+/=]+$/.test(q.pic)) {\n        var img = new Image();\n        img.id = 'slateFirst';\n        img.alt = '';\n        img.src = q.pic;\n        document.getElementById('slatePic').style.backgroundImage = 'url(\"' + q.pic + '\")';\n        document.getElementById('slatePic').appendChild(img);\n      }\n      ['--ck', '--cf', '--cw'].forEach(function (k, i) { slate.style.setProperty(k, q.look[i]); });\n      slate.classList.toggle('tiny', !!q.small);\n    };\n    // drawn first, then what is kept\n    if (window.monsterBare) requestAnimationFrame(function () { setTimeout(function () { window.monsterLook(); }, 30); }); else window.monsterQuick();\n  </script>\n  <!--first-->";

/** All of one version came? While a new one is being put on the site, a file of the old one can still be given: then this
 *  version is not taken yet (the phone keeps the one it has, and asks again later). */
async function whole() {
  const c = await caches.open(PLAIN);
  const sum = async (n) => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', await (await c.match(n)).arrayBuffer()))));
  const lock = await (await c.match('lock.json')).json();
  if (await sum('bundle.bin') === BUNDLE && await sum('rest.bin') === REST && lock.bundleIv === IV) return;
  await caches.delete(PLAIN);
  throw new Error('Monster: files of two versions');
}

self.addEventListener('install', (ev) => {
  ev.waitUntil(caches.open(PLAIN).then((c) => c.addAll(PLAIN_FILES.map((p) => new Request(p, { cache: 'reload' })))).then(whole).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('monster-plain-') && k !== PLAIN) await caches.delete(k);
    await self.clients.claim();
  })());
});

function key() {
  return new Promise((ok) => {
    const r = indexedDB.open('monster-lock', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('k');
    r.onerror = () => ok(null);
    r.onsuccess = () => {
      try {
        const g = r.result.transaction('k').objectStore('k').get('key');
        g.onsuccess = () => ok(g.result || null);
        g.onerror = () => ok(null);
      } catch (e) { ok(null); }
    };
  });
}

async function plainFile(name) {
  const c = await caches.open(PLAIN);
  return (await c.match(name)) || fetch(name, { cache: 'reload' });
}

/** What one of the locked packs holds (lock/build.py, pack): path -> a function that gives the file, each unpacked
 *  only when it is asked for (Monster opens with two or three of them). */
async function unpack(file, iv, k) {
  const sealed = await (await file).arrayBuffer();
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: Uint8Array.from(atob(iv), (c) => c.charCodeAt(0)) }, k, sealed));
  const n = new DataView(plain.buffer).getUint32(0), head = JSON.parse(new TextDecoder().decode(plain.subarray(4, 4 + n))), files = {};
  for (const [p, at, size] of head.files) {
    let ready = null;
    files[p] = () => ready || (ready = new Response(new Blob([plain.subarray(4 + n + at, 4 + n + at + size)]).stream()
      .pipeThrough(new DecompressionStream('gzip'))).arrayBuffer().then((b) => new Uint8Array(b)));
  }
  return { files, more: head.more || null };
}

/** The site, opened with the key: its service worker's handle() and message(), or null when locked. */
async function open() {
  const t0 = Date.now();
  took = [0, 0, 0];   // (how long the key, the pack and the whole took: app.js, tellTimes)
  const early = plainFile('bundle.bin');   // (read while the key is)
  early.then(() => { took[1] = Date.now() - t0; }, () => {});
  const k = await key();
  took[0] = Date.now() - t0;
  if (!k) return null;
  const { files, more } = await unpack(early, IV, k);
  // (what is seldom needed, big: in a pack of its own, opened the first time one of its files is asked for)
  let rest = null;
  for (const p of more.files) {
    files[p] = () => {
      if (!rest) { rest = unpack(plainFile('rest.bin'), more.iv, k); rest.catch(() => { rest = null; }); }
      return rest.then((r) => r.files[p]());
    };
  }
  const code = new TextDecoder().decode(await files['sw.js']());
  const page = files['index.html'];
  const s = new Function('MONSTER_FILES', 'MONSTER_SCOPE', code + '\n;return { handle: handle, message: message };')(files, SCOPE.href);
  s.page = page;
  took[2] = Date.now() - t0;
  return s;
}

/** Monster's page: its first part at once, from this script itself, so the phone has something to show while the rest is
 *  unlocked. Without the key: on to the locked page. */
function firstPage() {
  const enc = new TextEncoder(), head = enc.encode(FIRST);
  const body = new ReadableStream({
    start(c) { c.enqueue(head); },
    async pull(c) {
      // (a moment for the first part to be drawn by itself)
      let [s] = await Promise.all([opened(), new Promise((ok) => setTimeout(ok, 100))]), rest = null;
      if (s) rest = await s.page().catch(() => null);
      if (rest) c.enqueue(enc.encode('<script>window.monsterSw=' + JSON.stringify(took) + '</script>'));
      c.enqueue(rest ? rest.subarray(head.length) : enc.encode('<script>location.replace("./?lock")</script>'));
      c.close();
    },
  }, { highWaterMark: 1 });
  return new Response(body, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

let took = [];
let site = null;
function opened() {
  if (!site) site = open().catch((err) => { site = null; console.warn('Monster: not opened:', err); return null; });
  return site;
}

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== SCOPE.origin) return;
  if (req.mode === 'navigate' && (url.pathname === SCOPE.pathname || url.pathname === SCOPE.pathname + 'index.html') && url.search !== '?lock') {
    opened();
    ev.respondWith(firstPage());
    return;
  }
  ev.respondWith((async () => {
    const s = await opened();
    if (s) {
      const r = await s.handle(ev);
      if (r) return r;
    }
    // (a game's own file asked for from the top of the address: answered above)
    if (!url.pathname.startsWith(SCOPE.pathname)) return fetch(req);
    // locked, or one of the open files (the locked page, its icons, the engines' lists)
    const rel = url.pathname.slice(SCOPE.pathname.length);
    const c = await caches.open(PLAIN);
    const hit = await c.match(rel === '' || rel === 'index.html' ? './' : req, { ignoreSearch: true });
    if (hit) return hit;
    try { return await fetch(req); } catch (e) { return new Response('Offline', { status: 503 }); }
  })());
});

self.addEventListener('message', (ev) => {
  const m = ev.data || {};
  if (m.type === 'unlocked') {
    site = null;
    ev.waitUntil(opened().then((s) => { if (ev.ports[0]) ev.ports[0].postMessage(s ? { ok: true } : { ok: false, error: 'locked' }); }));
    return;
  }
  ev.waitUntil(opened().then((s) => { if (s) s.message(ev); }));
});
