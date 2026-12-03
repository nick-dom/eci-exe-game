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
   | `ANTHROPIC_API_KEY` | não | habilita a IA real; sem ela o jogo usa falas locais |
   | `ECI_AI_MODEL` | não | padrão `claude-haiku-5-5` (confirme o id no seu console) |
   | `ECI_ALLOWED_ORIGINS` | só p/ APK | padrão já cobre `https://localhost` e `capacitor://localhost` |
4. Deploy. Confira `https://SEU-APP.vercel.app/api/health` → `{"ok":true,"ai":…,"db":true}`.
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
