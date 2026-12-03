# Arquitetura

```
 ┌────────────────────────── cliente (PWA, public/) ──────────────────────────┐
 │ game.js (Game Engine, passo fixo 60 Hz)   mobile.js (touch)   settings.js  │
 │ ai.js (fala local + modos)  terminal.js (investigação)  sync.js (conta,    │
 │ fila offline, caixa de mensagens)  sw.js (offline)  pwa.js                 │
 └──────────────┬───────────────────────────────────────────────────────────────┘
                │ HTTPS  (Bearer token)        eventos  ⇄  estado projetado
 ┌──────────────▼────────────────  api/*.js (Vercel Functions) ────────────────┐
 │ auth · sync · chat · ai · account · health        lib/handlers.js (lógica)   │
 └──┬──────────┬───────────┬───────────┬───────────┬───────────┬───────────────┘
 events.js   canon.js   narrative.js  memory.js  personality.js  puzzles.js   ← motores
 (validação+ (validador (quando       (curto/    (traços que     (cifras,
  reducer)    de IA)     DEADB1T fala) longo     evoluem)        hash c/ sal)
                                      prazo)
        ai-adapter.js  (Groq/OpenAI/Anthropic/compatível, só no servidor)      store.js → Upstash Redis | arquivo | memória
```

## Módulos pedidos → onde estão
| Pedido | Implementação |
|---|---|
| Core / Game Engine | `public/game.js` |
| Narrative Engine | `lib/narrative.js` + `data/narrative.json` |
| Memory Engine | `lib/memory.js` |
| Personality Engine | `lib/personality.js` |
| Puzzle Engine | `lib/puzzles.js`, `scripts/gen-puzzles.js`, `public/terminal.js` |
| Boss Engine | chefões atuais em `game.js` (**não** extraído nem expandido — pendente) |
| Canon Engine | `lib/canon.js` + `data/canon.json` |
| World State Engine | `lib/events.js` (`reduce` / `rebuild` / `publicView`) |
| AI Adapter | `lib/ai-adapter.js` (+ `public/ai.js` no cliente) |
| Authentication | `lib/auth.js` |
| API | `api/*.js` + `lib/handlers.js` |
| Database | `lib/store.js` |
| Desktop / Android client | mesmo PWA responsivo (`public/`); Capacitor p/ APK |
| Notification Service | caixa de mensagens in-app + `Notification` opcional (sem push) |

## Princípios
1. **Event sourcing.** Toda ação importante é um evento imutável (`ev:{uid}`); o estado é uma projeção pura (`reduce`) e pode ser reconstruído (`rebuild`, `POST /api/account/recover`). Snapshot (`snap:{uid}`) é cache: se a versão (`STATE_VERSION`) ou o `seq` não bate, reconstrói do log → **migração automática**.
2. **A IA propõe, o cânone valida.** A IA só devolve fala + propostas (`relationship_delta` ≤ ±0,05, `remember`, `suggest_event` do catálogo). `unlock`, `set_flag`, `grant_item`, `modify_canon` são sempre recusados. Falas que fingem acesso ao aparelho, alertas de segurança falsos, links ou pedidos de dados pessoais são descartadas. Quem decide **quando** DEADB1T fala é o motor narrativo (regras), não a IA.
3. **Cliente não é confiável.** Eventos são validados por esquema/limites; pontuação tem teto por tempo; chefão exige codeword descoberta+liberada; resposta de puzzle é revalidada por hash; tipos reservados (`chat_ai`, `inbox_message`…) só o servidor cria.
4. **Offline-first.** Fila persistente + `id` de evento idempotente (`SADD`); mescla do estado é união de conjuntos/máximos (sem conflito).
5. **Privacidade.** Sem conta nada sai do aparelho. Nada de contatos/câmera/mic/localização/arquivos reais. Terminal e arquivos são fictícios. Exportação e exclusão em `/api/account`.

## Pastas
```
public/   index.html style.css game.js ai.js settings.js mobile.js sync.js terminal.js pwa.js config.js
          sw.js manifest.webmanifest icons/ fonts/ assets/ data/puzzles.json
api/      auth.js sync.js chat.js ai.js account.js health.js  (_wrap.js = utilitário)
lib/      store auth events canon memory personality narrative puzzles ai-adapter sync handlers http
data/     canon.json narrative.json puzzles.json
scripts/  dev-server.js gen-puzzles.js
tests/    *.test.js (node:test) + e2e/run.js (Playwright)
docs/     AUDIT ARCHITECTURE API STATUS DEPLOY
```

## Modelo de dados (chave → valor, JSON)
| Chave | Conteúdo |
|---|---|
| `user:{id}` | `{id, username, pass(scrypt$N$salt$hash), createdAt}` |
| `uid:{username}` / `uname:{username}` | índice e reserva atômica do nome |
| `sess:{sid}` / `sessidx:{uid}` | sessão revogável (30 d) e lista (máx. 20) |
| `ev:{uid}` (lista) | **log de eventos**: `{id,type,payload,ts,seq,device}` |
| `evid:{uid}` (conjunto) | ids já processados (idempotência) |
| `snap:{uid}` | projeção do estado (cache reconstruível) |
| `rl:{…}` | contadores de limite de requisições (TTL) |

Estado projetado: `player, runs{total,wins,best,cycles…}, answers, codewords{discovered,unlocked}, bosses, puzzles, chat, settings, achievements, relationship{curiosity,trust,hostility,warmth}, memory{facts,recent,contradictions,patterns}, inbox, narrative.sent, modifiers{nextRun,active}`.

Eventos do cliente: `run_started run_ended answer codeword_discovered codeword_unlocked chat_user renamed settings_set puzzle_solved inbox_reply`. Do servidor: `chat_ai inbox_message relationship_changed memory_remembered`.
