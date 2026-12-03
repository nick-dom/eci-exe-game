# Executar, publicar (Vercel) e gerar o APK

## Local
```bash
npm install        # só para o Playwright dos testes E2E (o app não tem dependências)
npm run dev        # http://localhost:3000  (dados em .data/store.json; IA desligada sem chave)
npm test           # unitários + integração + segurança + desempenho (node:test)
npx playwright install chromium && npm run test:e2e   # E2E mobile/desktop/offline/sync
```
Teste no celular real: com o PC e o celular na mesma rede, abra `http://IP-DO-PC:3000`. (PWA/offline exigem HTTPS — vale na Vercel.)

## Vercel (sua preferência)
1. Suba a pasta para um repositório Git e **Import Project** na Vercel (sem framework; `vercel.json` já define `outputDirectory: public`).
2. **Storage → Marketplace → Upstash Redis → Connect**: injeta `KV_REST_API_URL` / `KV_REST_API_TOKEN` (o código aceita também `UPSTASH_REDIS_REST_*`).
3. **Environment Variables** (Production):
   | Variável | Obrigatória | Valor |
   |---|---|---|
   | `SESSION_SECRET` | sim | ≥ 32 caracteres aleatórios (`openssl rand -hex 32`) |
   | `ECI_AI_API_KEY` | não | chave do seu provedor de IA (qualquer um). Também valem `GROQ_API_KEY`, `OPENAI_API_KEY` e `ANTHROPIC_API_KEY`. Sem chave, o jogo usa falas locais |
   | `ECI_AI_PROVIDER` | não | `groq` · `openai` (qualquer API compatível com OpenAI) · `anthropic`. Se omitir, é deduzido pela chave/URL definida |
   | `ECI_AI_BASE_URL` | só p/ provedor fora dos presets | URL **completa** do chat, ex.: `https://openrouter.ai/api/v1/chat/completions` |
   | `ECI_AI_MODEL` | não | id do modelo; padrão por provedor (Groq: `llama-3.3-70b-versatile`) — confira o catálogo atual do provedor |
   | `ECI_ALLOWED_ORIGINS` | só p/ APK | padrão já cobre `https://localhost` e `capacitor://localhost` |
4. Deploy. Confira `https://SEU-APP.vercel.app/api/health` → `{"ok":true,"ai":true,"aiProvider":"groq","db":true}`.
5. **Atualização ao vivo:** cada `git push` gera novo deploy; troque `BUILD` em `public/sw.js` para os jogadores receberem os arquivos novos (o save não é afetado: fica em localStorage/servidor, nunca no cache do SW).
> Sem o Redis conectado, a função falha de propósito em produção (não grava em disco efêmero).

## Instalar no celular (sem loja)
- **Android/Chrome:** botão *INSTALAR APP* no menu (ou ⋮ → Instalar app).
- **iPhone/iPad/Safari:** Compartilhar → *Adicionar à Tela de Início*.

## APK (Capacitor) — **não gerado neste ambiente** (sem Android SDK)
Numa máquina com Android Studio + JDK 17:
```bash
npm i -D @capacitor/core @capacitor/cli @capacitor/android
# edite public/config.js:  window.ECI_API_BASE = 'https://SEU-APP.vercel.app';
npx cap add android && npx cap sync android
npx cap open android      # Build ▸ Build APK(s)   (ou: cd android && ./gradlew assembleDebug)
```
Assinatura para a Play Store: *Build ▸ Generate Signed Bundle (AAB)*. Alternativa sem código nativo: **Bubblewrap/TWA** apontando para o PWA publicado.

## Usando o Groq (exemplo)
1. Crie a chave em console.groq.com → API Keys (`gsk_…`).
2. Na Vercel → Environment Variables: `GROQ_API_KEY = gsk_…` (nada mais é necessário; endpoint e modelo já têm padrão). Redeploy.
3. `/api/health` deve mostrar `"ai":true,"aiProvider":"groq"`.
4. Para trocar de modelo: `ECI_AI_MODEL` (ex.: `openai/gpt-oss-20b`). Para outro provedor compatível: `ECI_AI_API_KEY` + `ECI_AI_BASE_URL` + `ECI_AI_MODEL`.

**Sem servidor/conta?** No jogo: menu → *CONFIGURAR IA* → *endpoint próprio* → escolha o provedor, cole a chave, **SALVAR IA** e **TESTAR**. A chave fica só no aparelho do jogador (storage separado da memória; nunca sincronizada nem exportada) e vai direto ao provedor — prefira a variável na Vercel se a chave for sua e o app for público.
