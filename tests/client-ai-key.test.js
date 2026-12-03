/* Roda public/ai.js num "window" simulado: valida chave própria (Groq), presets e que a chave não vaza pra memória. */
const test = require('node:test'); const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'ai.js'), 'utf8');

function boot(fetchImpl){
  const store = {};
  const localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
  const win = {}; const ctx = { window: win, localStorage, fetch: fetchImpl, AbortController, setTimeout, clearTimeout, console };
  win.window = win; vm.createContext(ctx); vm.runInContext(SRC, ctx);
  return { ECI: win.ECI, store };
}
const ok = text => async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: text } }] }) });

test('preset Groq preenche endpoint OpenAI-compatível e modelo', () => {
  const { ECI } = boot(ok('x')); const p = ECI.PROVIDER_PRESETS.groq;
  assert.equal(p.endpoint, 'https://api.groq.com/openai/v1/chat/completions'); assert.ok(p.model);
});
test('modo custom com Groq: envia Authorization Bearer com a chave salva e lê a resposta', async () => {
  let url, init;
  const { ECI } = boot(async (u, o) => { url = u; init = o; return { ok: true, json: async () => ({ choices: [{ message: { content: 'oi, humano.' } }] }) }; });
  await ECI.loadMemory();
  ECI.setApiConfig({ apiMode: 'custom', customEndpoint: ECI.PROVIDER_PRESETS.groq.endpoint, customModel: 'llama-3.3-70b-versatile', apiKey: 'gsk_TESTE123' });
  const out = await ECI.askRaw('fale algo', 60);
  assert.equal(out, 'oi, humano.'); assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(init.headers.Authorization, 'Bearer gsk_TESTE123');
  const b = JSON.parse(init.body); assert.equal(b.messages[0].role, 'system'); assert.equal(b.model, 'llama-3.3-70b-versatile');
});
test('a chave NÃO entra na memória (que é sincronizada/exportada) e não é devolvida pela config', async () => {
  const { ECI, store } = boot(ok('x')); await ECI.loadMemory();
  ECI.setApiConfig({ apiMode: 'custom', customEndpoint: 'https://api.groq.com/openai/v1/chat/completions', apiKey: 'gsk_SEGREDO' });
  assert.ok(!JSON.stringify(ECI.memory).includes('gsk_SEGREDO'));
  assert.ok(!JSON.stringify(ECI.getApiConfig()).includes('gsk_SEGREDO')); assert.equal(ECI.getApiConfig().hasKey, true);
  assert.ok(!store['eci_exe_memoria_jogador'].includes('gsk_SEGREDO'));
});
test('salvar sem digitar chave mantém a anterior; apiKey "" apaga', async () => {
  const { ECI } = boot(ok('x')); await ECI.loadMemory();
  ECI.setApiConfig({ apiMode: 'custom', customEndpoint: 'https://e/v1/chat/completions', apiKey: 'k1' });
  ECI.setApiConfig({ customModel: 'outro' }); assert.equal(ECI.getApiConfig().hasKey, true);
  ECI.setApiConfig({ apiKey: '' }); assert.equal(ECI.getApiConfig().hasKey, false);
});
test('testApi explica o erro: 401 = chave recusada; 429 = limite; rede = falha', async () => {
  for(const [status, re] of [[401, /chave recusada/], [429, /limite/], [404, /não encontrado/]]){
    const { ECI } = boot(async () => ({ ok: false, status })); await ECI.loadMemory();
    ECI.setApiConfig({ apiMode: 'custom', customEndpoint: 'https://e/v1/chat/completions', apiKey: 'k' });
    const r = await ECI.testApi(); assert.equal(r.ok, false); assert.match(r.reason, re);
  }
  const { ECI } = boot(async () => { throw new Error('net'); }); await ECI.loadMemory();
  ECI.setApiConfig({ apiMode: 'custom', customEndpoint: 'https://e/v1/chat/completions' });
  assert.match((await ECI.testApi()).reason, /falha de rede/);
});
test('Anthropic como endpoint próprio: usa x-api-key + body no formato Anthropic', async () => {
  let init;
  const { ECI } = boot(async (u, o) => { init = o; return { ok: true, json: async () => ({ content: [{ text: 'fala.' }] }) }; }); await ECI.loadMemory();
  ECI.setApiConfig({ apiMode: 'custom', customEndpoint: 'https://api.anthropic.com/v1/messages', customModel: 'claude-haiku-5-5', apiKey: 'sk-ant-x' });
  assert.equal(await ECI.askRaw('oi', 40), 'fala.');
  assert.equal(init.headers['x-api-key'], 'sk-ant-x'); assert.equal(init.headers.Authorization, undefined);
  const b = JSON.parse(init.body); assert.ok(typeof b.system === 'string'); assert.equal(b.messages[0].role, 'user');
});
test('sem chave (ex.: Ollama local) não manda header de autorização', async () => {
  let init; const { ECI } = boot(async (u, o) => { init = o; return { ok: true, json: async () => ({ choices: [{ message: { content: 'oi' } }] }) }; }); await ECI.loadMemory();
  ECI.setApiConfig({ apiMode: 'custom', customEndpoint: 'http://localhost:11434/v1/chat/completions', customModel: 'gpt-oss:20b' });
  await ECI.askRaw('x', 40); assert.equal(init.headers.Authorization, undefined);
});
