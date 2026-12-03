# Status por fase e lista de funcionalidades

Legenda: ✅ feito e testado · 🟡 parcial · ⬜ pendente (nada simulado)

## Por fase
| Fase | Status | Resumo |
|---|---|---|
| 1 Auditoria | ✅ | `docs/AUDIT.md` (15 problemas, todos tratados) |
| 2 Refatoração/arquitetura | 🟡 | projeto Vercel (`public/`+`api/`+`lib/`), `game.js` mantido monolítico de propósito (risco de regressão nos 7 chefões); extração em módulos fica pendente |
| 3 Mecânicas | 🟡 | combo, mira automática/mouse, dash novo, EXPLOIT útil nas fases 1–2, dificuldade, 6 puzzles de criptografia no terminal. **Pendente:** chefes/padrões novos, eventos temporários, missões secundárias, finais alternativos, UI de conquistas |
| 4 IA + memória | ✅/🟡 | memória curto/longo prazo, contradições, personalidade evolutiva, validador de cânone, adaptador Claude no servidor. **Não testado com chave real** (testado com mock) |
| 5 Android | 🟡 | PWA mobile completo (iOS+Android). **APK não gerado** (config Capacitor + passos prontos) |
| 6 Sync | ✅ | event log, idempotência, fila offline, mesclagem, caso PC→celular→PC testado |
| 7 Integração NULL ROOT | 🟡 | `canon.json` + 7 mensagens de DEADB1T + resíduos. Cânone com `needs_author_review` — **a autoria precisa validar** (relação ECI×DEADB1T, SYNAPSE, NEUROTRACE/Terceira Lei ainda não definidos) |
| 8 Testes/distribuição | ✅/🟡 | ver abaixo; deploy documentado, **não publicado** (requer sua conta Vercel) |

## Testes (rodados)
- `npm test`: **46/46** — eventos/reducer, anti-trapaça, cânone, adaptador de IA (mock), personalidade, memória, puzzles solucionáveis, sync idempotente/offline/multi-aparelho, persistência (arquivo), Upstash (mock), snapshot corrompido→recuperação, auth/sessões/limites, isolamento entre usuários, entradas hostis, desempenho (20 mil eventos < 1,5 s).
- E2E Playwright: desktop; **30/60/120 Hz com mesma velocidade**; iPhone 13/SE, Pixel 7, Galaxy S9+, iPad Mini (retrato) e iPhone 13/Pixel 7 (paisagem): joystick, botões ≥44 px, pausa, rotação, sem erros de console; PWA instalável e **jogando offline**; conta, terminal, sync PC⇄celular, resposta no celular alterando a partida no PC; fila offline sobrevive a recarregar.
- Limites: Chromium emulado (não Safari/WebKit real nem aparelho físico); leitor de tela não testado com NVDA/VoiceOver/TalkBack (há `aria-live`, foco e legendas).

## Requisitos do pedido
| Requisito | Status |
|---|---|
| Desktop interativo / gerenciador de arquivos / apps / processos / logs / boot-desligar | ⬜ (só terminal + arquivos fictícios) |
| Terminal simulado, arquivos ocultos/criptografados | 🟡 terminal funcional; resíduos cifrados como puzzles |
| Notificações narrativas respeitando o usuário | 🟡 in-app + `Notification` opt-in (app aberto); **sem Web Push** |
| Memória, aprendizado de padrões, evolução, contradições | ✅ |
| IA não altera cânone/banco livremente | ✅ (testado) |
| Chefes com padrões próprios | 🟡 os 7 originais preservados; nenhum novo |
| Minijogos/desafios rápidos no celular | 🟡 o arcade + terminal; sem minijogos dedicados |
| Sons ambientais, vozes, legendas | 🟡 áudio sintético original + legendas de efeitos; sem vozes/ambiente novos |
| Acessibilidade | ✅ reduzir movimento, daltônico, escala da UI, volume, canhoto, aria-live |
| Backup/recuperação, exclusão, exportação, transparência da IA | ✅ |
| Migrações de dados | 🟡 versão de snapshot + reconstrução; sem "upcasters" de evento (precisa quando o esquema de eventos mudar) |
| Autenticação com e-mail/recuperação de senha | ⬜ (usuário+senha; sem recuperação) |
