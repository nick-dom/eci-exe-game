# Fase 1 — Auditoria do ECI.EXE original

## O que existia
Arcade top-down em **HTML + CSS + JS puro** (sem build, sem backend), ~2.400 linhas: `index.html`, `style.css`, `game.js` (1.659), `ai.js` (454), 9 PNGs.

| Área | Estado original |
|---|---|
| Jogo | 4 fases (BUG → BUG.EXE → ECI.EXE → OVERFLOW/boss DEBUG.EXE//ROOT), poderes por fase (GLITCH/SEGFAULT/RECURSION/LOOP/KERNEL PANIC/EXPLOIT), minions (chaser/fleeing/forker/mirror), hazards, power-ups |
| Chefões secretos | 6 vírus reais (MORRIS, MELISSA, ILOVEYOU, MICHELANGELO, WANNACRY, STUXNET), cada um com mecânica própria, liberados por *codewords* digitadas em CONVERSAR |
| IA | cliente: Claude direto do navegador **ou** endpoint OpenAI-compatível; fallback local por templates; memória em `localStorage` (`eci_exe_memoria_jogador`) |
| Extras | perguntas-"erro" que alimentam o perfil, crash falso, captcha falso, NG+, modo daltônico, áudio sintetizado (Web Audio) |

## Problemas encontrados
| # | Problema | Gravidade | Correção |
|---|---|---|---|
| 1 | Só aceitava teclado | alta (mobile) | joystick + botões touch (`mobile.js`) |
| 2 | Movimento/projéteis "por frame": em 120 Hz o jogo roda **2× mais rápido** | alta | passo fixo de 60 Hz (acumulador); testado a 30/60/120 Hz |
| 3 | `user-select:none` em `*` impede digitar em inputs no iOS Safari | alta | só fora de `input/textarea/select` |
| 4 | Chave da Anthropic guardada em texto puro no navegador e chamada direto de lá | alta (segurança) | removido; IA via servidor (`/api/ai`, `/api/chat`); migração apaga chave antiga |
| 5 | Barra de espaço: `preventDefault` global impedia digitar **espaço** no chat | média | ignora quando o foco está em campo de texto |
| 6 | HUD posicionada na janela, não no canvas; canvas fixo 960×600 | alta (mobile) | palco com arena dinâmica (retrato/paisagem), HUD escalável |
| 7 | `100vh` quebra com barras do navegador mobile | média | `100dvh` + safe-area |
| 8 | Dash só funcionava se o jogador estivesse se movendo e a tecla segurada | média | dash na direção do olhar, tecla "enfileirada", dura 0,16 s |
| 9 | EXPLOIT era inútil nas fases 1–2 (sem minions) e abates não davam nada | média | acerta o DEBUG.EXE (atordoa/empurra) e abates dão pontos/ult |
| 10 | Projétil refletido (mirror) podia acertar outros minions/boss | baixa | projéteis hostis ignoram alvos |
| 11 | HUD reconstruía DOM todo frame | média (perf) | só quando muda + 20 Hz |
| 12 | Fontes via CDN do Google (quebra offline) e imagem de 1,3 MB | média | fontes locais (OFL), PNG 167 KB |
| 13 | Sem pausa, sem botão de menu ao fim da partida, sem pausa ao trocar de aba | média | pausa (P/Esc/botão/aba oculta), botão MENU |
| 14 | Possível dois `requestAnimationFrame` simultâneos | baixa | `startLoop()` único |
| 15 | Crash "hard" reiniciava tudo (28%) sem opção | média (acessib.) | 20% + opção "crashes suaves" |

## Preservado sem alterar
Fases, balanceamento base, todos os chefões, falas locais, easter eggs, sprites, estética, memória do jogador (migrada sem perda).

## Adendo (03/12/2026) — chave de IA do próprio jogador
O item 4 acima continua valendo para a chave **do dono do jogo**: ela vive só em variável de ambiente no servidor. Foi adicionada uma opção *opt-in* ("endpoint próprio") em que o **jogador** cola a **sua** chave (Groq, OpenAI…): fica em `localStorage` sob chave separada (`eci_exe_ai_key`), nunca entra em `ECI.memory` (que é sincronizada/exportada), não é exibida de volta na tela e só é enviada ao endpoint que ele mesmo configurou. Risco residual: qualquer XSS futuro poderia lê-la — por isso o CSP `script-src 'self'` e a ausência de `innerHTML` com dados externos devem ser mantidos.

