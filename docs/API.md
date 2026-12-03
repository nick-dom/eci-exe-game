# API (todas JSON; `Authorization: Bearer <token>` exceto register/login/health)
| Método | Rota | Corpo → Resposta |
|---|---|---|
| POST | `/api/auth/register` | `{username, password, device}` → `{token, user, state}` (10/h por IP) |
| POST | `/api/auth/login` | idem (30/15 min por IP, 10/15 min por usuário) |
| POST | `/api/auth/logout` | revoga a sessão atual |
| GET | `/api/auth/me` | `{user, state}` |
| POST | `/api/sync` | `{deviceId, since, events:[{id,type,payload,clientTs}], markRead?}` → `{accepted[], rejected[{id,reason}], seq, events[], state}` (≤100 eventos, 120 req/min) |
| POST | `/api/chat` | `{text}` → `{line\|null, accepted[], rejected[], relationship}` (20/min; `line:null` ⇒ cliente usa fala local) |
| POST | `/api/ai/line` | `{prompt, maxTokens, extra}` → `{line\|null}` |
| GET | `/api/account/export` | todos os eventos + estado |
| POST | `/api/account/delete` | `{password}` → apaga tudo e revoga sessões |
| POST | `/api/account/recover` | reconstrói o estado a partir do log |
| GET | `/api/account/sessions` · POST `/api/account/revoke` `{sid}` | gerência de sessões |
| GET | `/api/health` | `{ok, ai, aiProvider, db}` |
Erros: `{error}` com 400/401/403/404/409/413/429/500.
