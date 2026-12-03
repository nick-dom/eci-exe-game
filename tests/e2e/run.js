/* E2E com Playwright (Chromium): desktop + celulares iOS/Android em retrato e paisagem. Uso: npm run test:e2e */
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs'), os = require('os');
process.env.SESSION_SECRET = 'e'.repeat(40);
process.env.ECI_DATA_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'eci-e2e-')), 'db.json');
delete process.env.ANTHROPIC_API_KEY;
const { start } = require('../../scripts/dev-server');
const OUT = process.env.E2E_OUT || path.join(os.tmpdir(), 'eci-e2e-shots'); fs.mkdirSync(OUT, { recursive: true });

let failed = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if(!c) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function newPage(browser, ctxOpts, errors){
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if(m.type() === 'error') errors.push('console: ' + m.text()); });
  return { ctx, page };
}
const st = page => page.evaluate(() => ECI_GAME.state);
const pl = page => page.evaluate(() => { const p = ECI_GAME.player(); return { x: p.x, y: p.y, hits: p.hits, maxHits: p.maxHits }; });

(async () => {
  const srv = await start(0); const base = 'http://localhost:' + srv.address().port;
  const browser = await chromium.launch();

  /* ---------- DESKTOP ---------- */
  console.log('\n[desktop 1280x720]');
  let errors = [];
  let { ctx, page } = await newPage(browser, { viewport: { width: 1280, height: 720 } }, errors);
  await page.goto(base); await page.waitForFunction(() => window.ECI_GAME && ECI.memory);
  ok(await page.evaluate(() => !document.body.classList.contains('touch')), 'não é touch');
  ok(await page.evaluate(() => getComputedStyle(document.getElementById('menu')).display !== 'none'), 'menu visível');
  await page.screenshot({ path: path.join(OUT, 'desktop-menu.png') });
  await page.click('#btnStart'); await sleep(300);
  ok(await st(page) === 'PLAYING', 'partida iniciou');
  const p0 = await pl(page);
  await page.keyboard.down('ArrowRight'); await sleep(1000); await page.keyboard.up('ArrowRight');
  const p1 = await pl(page);
  ok(p1.x - p0.x > 150 && p1.x - p0.x < 240, 'teclado move ~198px/s (moveu ' + Math.round(p1.x - p0.x) + ')');
  await page.keyboard.press('p'); await sleep(100);
  ok(await st(page) === 'PAUSED', 'P pausa'); await page.screenshot({ path: path.join(OUT, 'desktop-pause.png') });
  await page.keyboard.press('p'); await sleep(100); ok(await st(page) === 'PLAYING', 'P retoma');
  await page.keyboard.press('Space'); await sleep(60);
  const dashed = await pl(page); ok(Math.abs(dashed.x - p1.x) + Math.abs(dashed.y - p1.y) > 5, 'GLITCH (dash) funciona parado, na direção do olhar');
  await page.mouse.move(900, 300); await page.mouse.down(); await sleep(700); await page.mouse.up();
  await sleep(1500); await page.screenshot({ path: path.join(OUT, 'desktop-play.png') });
  ok(errors.length === 0, 'sem erros de console/JS' + (errors.length ? ' → ' + errors.join(' | ') : ''));
  await ctx.close();

  /* ---------- TAXA DE ATUALIZAÇÃO: 120 Hz não pode dobrar a velocidade ---------- */
  console.log('\n[passo fixo: 60 Hz vs 120 Hz vs 30 Hz]');
  const moved = {};
  for(const hz of [60, 120, 30]){
    errors = [];
    const r = await newPage(browser, { viewport: { width: 1280, height: 720 } }, errors);
    await r.page.addInitScript(hz => {
      const iv = 1000 / hz; let t0 = performance.now(), n = 0;
      window.requestAnimationFrame = cb => setTimeout(() => cb(performance.now()), iv);
    }, hz);
    await r.page.goto(base); await r.page.waitForFunction(() => window.ECI_GAME);
    await r.page.click('#btnStart'); await sleep(200);
    await r.page.evaluate(() => { ECI_GAME.player().invuln = 99; });
    const a = await pl(r.page); await r.page.keyboard.down('ArrowRight'); await sleep(1000); await r.page.keyboard.up('ArrowRight'); const b = await pl(r.page);
    moved[hz] = b.x - a.x; await r.ctx.close();
  }
  console.log('    deslocamento em 1 s:', JSON.stringify(moved));
  ok(Math.abs(moved[120] - moved[60]) < 45 && Math.abs(moved[30] - moved[60]) < 45, 'velocidade independe da taxa de quadros');

  /* ---------- CELULARES ---------- */
  const phones = [
    ['iPhone 13 (retrato)', devices['iPhone 13']], ['iPhone SE (retrato)', devices['iPhone SE']], ['Pixel 7 (retrato)', devices['Pixel 7']],
    ['Galaxy S9+ (retrato)', devices['Galaxy S9+']], ['iPhone 13 (paisagem)', devices['iPhone 13 landscape']], ['Pixel 7 (paisagem)', devices['Pixel 7 landscape']],
    ['iPad Mini (retrato)', devices['iPad Mini']],
  ];
  for(const [name, dev] of phones){
    console.log('\n[' + name + ']');
    errors = [];
    const r = await newPage(browser, { ...dev }, errors); const pg = r.page;
    await pg.goto(base); await pg.waitForFunction(() => window.ECI_GAME && document.body.classList.contains('touch'));
    const tag = name.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
    await pg.screenshot({ path: path.join(OUT, tag + '-menu.png') });
    const noOverflow = await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    ok(noOverflow, 'sem rolagem horizontal');
    const scrollable = await pg.evaluate(() => { const m = document.getElementById('menu'); return m.scrollHeight >= m.clientHeight; });
    ok(scrollable, 'menu rolável (nada cortado)');
    // campo de texto digitável (bug do user-select no iOS)
    await pg.evaluate(() => { document.getElementById('settingsBox').open = false; });
    await pg.fill('#renameInput', 'meu bicho'); ok(await pg.inputValue('#renameInput') === 'meu bicho', 'campos de texto aceitam digitação');
    await pg.tap('#btnStart'); await sleep(500);
    ok(await st(pg) === 'PLAYING', 'partida iniciou por toque');
    const layout = await pg.evaluate(() => {
      const r = id => { const e = document.getElementById(id); const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, d: getComputedStyle(e).display }; };
      return { stage: r('stage'), deck: r('deck'), exploit: r('tb-exploit'), dash: r('tb-dash'), vw: innerWidth, vh: innerHeight, panic: r('tb-panic') };
    });
    const inView = b => b.x >= -1 && b.y >= -1 && b.x + b.w <= layout.vw + 1 && b.y + b.h <= layout.vh + 1;
    ok(layout.deck.d !== 'none' && inView(layout.exploit) && inView(layout.dash) && inView(layout.panic), 'botões de toque visíveis dentro da tela');
    ok(layout.exploit.w >= 44 && layout.dash.w >= 44, 'alvos de toque ≥ 44px (' + Math.round(layout.exploit.w) + '/' + Math.round(layout.dash.w) + ')');
    ok(layout.stage.w <= layout.vw + 1 && layout.stage.h <= layout.vh + 1, 'palco cabe na tela (' + Math.round(layout.stage.w) + 'x' + Math.round(layout.stage.h) + ')');
    // joystick: arrasta com um dedo (CDP touch) e confere movimento
    const zone = await pg.evaluate(() => { const b = document.querySelector('.joyZone').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
    const cdp = await r.ctx.newCDPSession(pg);
    const a = await pl(pg);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: zone.x, y: zone.y, id: 1 }] });
    for(let i = 1; i <= 8; i++){ await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: zone.x + i * 8, y: zone.y, id: 1 }] }); await sleep(30); }
    await sleep(700);
    const b = await pl(pg);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    ok(b.x - a.x > 40, 'joystick move o personagem (Δx=' + Math.round(b.x - a.x) + ')');
    await sleep(200); const c = await pl(pg); await sleep(300); const d = await pl(pg);
    ok(Math.abs(d.x - c.x) < 1, 'soltar o joystick para o personagem');
    // botão de dash + exploit
    await pg.tap('#tb-dash'); await sleep(80);
    await pg.tap('#tb-exploit'); await sleep(200);
    await pg.screenshot({ path: path.join(OUT, tag + '-play.png') });
    await pg.tap('#btnPause'); await sleep(150); ok(await st(pg) === 'PAUSED', 'botão de pausa funciona');
    await pg.screenshot({ path: path.join(OUT, tag + '-pause.png') });
    await pg.tap('#btnResume'); await sleep(150); ok(await st(pg) === 'PLAYING', 'continuar funciona');
    // rotação durante a partida não quebra
    await pg.evaluate(() => document.fullscreenElement && document.exitFullscreen().catch(() => {})); await sleep(200);
    const vp = pg.viewportSize(); await pg.setViewportSize({ width: vp.height, height: vp.width }); await sleep(400);
    ok(await st(pg) === 'PLAYING', 'girar a tela durante a partida mantém o jogo rodando');
    await pg.screenshot({ path: path.join(OUT, tag + '-rotated.png') });
    ok(errors.length === 0, 'sem erros de console/JS' + (errors.length ? ' → ' + errors.join(' | ') : ''));
    await r.ctx.close();
  }

  /* ---------- OFFLINE / PWA ---------- */
  console.log('\n[PWA e offline]');
  errors = [];
  ({ ctx, page } = await newPage(browser, { ...devices['Pixel 7'], serviceWorkers: 'allow' }, errors));
  await page.goto(base); await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller || false, null, { timeout: 8000 }).catch(() => {});
  await page.evaluate(() => navigator.serviceWorker.ready); await sleep(600); await page.reload(); await sleep(500);
  ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'service worker ativo e controlando a página');
  const man = await page.evaluate(() => fetch('manifest.webmanifest').then(r => r.json()));
  ok(man.display === 'standalone' && man.icons.length >= 3, 'manifest válido (instalável)');
  await ctx.setOffline(true); await page.reload(); await sleep(800);
  ok(await page.evaluate(() => !!document.getElementById('btnStart')), 'recarrega OFFLINE a partir do cache');
  await page.tap('#btnStart'); await sleep(500); ok(await st(page) === 'PLAYING', 'joga OFFLINE');
  await ctx.close();

  /* ---------- CONTA, SYNC ENTRE APARELHOS E CASO NARRATIVO ---------- */
  console.log('\n[conta + sync PC ⇄ celular]');
  errors = [];
  const pc = await newPage(browser, { viewport: { width: 1280, height: 720 } }, errors);
  const ph = await newPage(browser, { ...devices['iPhone 13'] }, errors);
  await pc.page.goto(base); await ph.page.goto(base);
  await pc.page.evaluate(() => { document.getElementById('accountBox').open = true; });
  await pc.page.fill('#accUser', 'tester_e2e'); await pc.page.fill('#accPass', 'senha-forte-123'); await pc.page.click('#btnRegister');
  await pc.page.waitForFunction(() => !document.getElementById('accountLoggedIn').classList.contains('hidden'), null, { timeout: 8000 });
  ok(true, 'conta criada no PC');
  // PC: decifra um resíduo no terminal
  await pc.page.click('#btnTerm'); await pc.page.fill('#termInput', 'cat residuo_morris.dat'); await pc.page.keyboard.press('Enter');
  const body = await pc.page.evaluate(() => document.getElementById('termLog').innerText);
  const payload = /\[PAYLOAD\] (\S+)/.exec(body)[1];
  const decoded = Buffer.from(payload, 'base64').toString().split('=')[1];
  await pc.page.fill('#termInput', 'submit residuo_morris ' + decoded); await pc.page.keyboard.press('Enter'); await sleep(300);
  ok(/decifrado/.test(await pc.page.evaluate(() => document.getElementById('termLog').innerText)), 'resíduo decifrado no terminal do PC');
  await pc.page.fill('#termInput', 'submit residuo_morris ERRADO'); await pc.page.keyboard.press('Enter');
  ok(/incorreta/.test(await pc.page.evaluate(() => document.getElementById('termLog').innerText)), 'resposta errada é recusada');
  await pc.page.evaluate(() => ECI.sync.flush()); await sleep(600);
  // celular: entra com a mesma conta e vê a mensagem
  await ph.page.evaluate(() => { document.getElementById('accountBox').open = true; });
  await ph.page.fill('#accUser', 'tester_e2e'); await ph.page.fill('#accPass', 'senha-forte-123'); await ph.page.tap('#btnLogin');
  await ph.page.waitForFunction(() => !document.getElementById('accountLoggedIn').classList.contains('hidden'), null, { timeout: 8000 });
  await ph.page.waitForFunction(() => ECI.sync.state && ECI.sync.state.inbox.length > 0, null, { timeout: 8000 });
  ok(await ph.page.evaluate(() => ECI.memory.discovered.includes('MORRIS')), 'celular recebeu a codeword descoberta no PC');
  await ph.page.evaluate(() => { document.getElementById('accountBox').open = false; });
  await ph.page.tap('#btnInbox'); await sleep(300);
  await ph.page.screenshot({ path: path.join(OUT, 'phone-inbox.png') });
  ok(/DEADB1T/.test(await ph.page.evaluate(() => document.getElementById('inboxList').innerText)), 'caixa de mensagens do DEADB1T.NULL mostra a mensagem sobre o achado');
  await ph.page.tap('text=> isola.'); await sleep(1200);
  // PC: sincroniza e inicia partida → escudo inicial vindo da resposta do celular
  await pc.page.evaluate(() => ECI.sync.flush()); await sleep(800);
  await pc.page.evaluate(() => { document.getElementById('btnStart').click(); }); await sleep(500);
  ok(await pc.page.evaluate(() => ECI_GAME.player().shield === true), 'resposta enviada pelo celular alterou a partida no PC (escudo inicial)');
  await pc.page.screenshot({ path: path.join(OUT, 'pc-after-phone-reply.png') });
  ok(errors.length === 0, 'sem erros de console/JS' + (errors.length ? ' → ' + errors.join(' | ') : ''));
  await pc.ctx.close(); await ph.ctx.close();

  /* ---------- SYNC OFFLINE ---------- */
  console.log('\n[sync offline → online]');
  errors = [];
  const off = await newPage(browser, { viewport: { width: 1280, height: 720 } }, errors);
  await off.page.goto(base);
  await off.page.evaluate(() => { document.getElementById('accountBox').open = true; });
  await off.page.fill('#accUser', 'tester_off'); await off.page.fill('#accPass', 'senha-forte-123'); await off.page.click('#btnRegister');
  await off.page.waitForFunction(() => !document.getElementById('accountLoggedIn').classList.contains('hidden'));
  await off.ctx.setOffline(true);
  await off.page.evaluate(() => { ECI.sync.push('answer', { key: 'os', val: 'linux' }); ECI.sync.push('answer', { key: 'lang', val: 'python' }); }); await sleep(2200);
  ok(await off.page.evaluate(() => JSON.parse(localStorage.getItem('eci_queue')).length >= 2), 'eventos ficam na fila enquanto offline');
  await off.page.reload(); await sleep(500).catch(() => {});
  ok(await off.page.evaluate(() => JSON.parse(localStorage.getItem('eci_queue')).length >= 2), 'fila sobrevive a recarregar a página');
  await off.ctx.setOffline(false); await off.page.evaluate(() => ECI.sync.flush()); await sleep(1200);
  ok(await off.page.evaluate(() => JSON.parse(localStorage.getItem('eci_queue')).length === 0 && ECI.sync.state.answers.os === 'linux'), 'ao voltar online a fila é entregue e o estado confirmado');
  await off.ctx.close();

  await browser.close(); srv.close();
  console.log('\nscreenshots em ' + OUT);
  console.log(failed ? '\n✗ ' + failed + ' verificação(ões) falharam' : '\n✓ todas as verificações E2E passaram');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
