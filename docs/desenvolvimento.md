# Desenvolvimento

Precisa de Node 22 e Postgres 16 ou 17.

```bash
cd frontend && npm ci
npm test            # cálculos
npm run build       # confere os tipos e gera o app

backend/tests/run.sh                 # banco (usa PGHOST, PGUSER e PGPASSWORD)
cd backend/supabase && deno test functions

cd e2e && npm ci && npx playwright install webkit
npm test            # depois de backend/tests/run.sh; capturas em e2e/telas/
```

Para abrir no navegador contra o banco de teste, rode `node e2e/supabase-local.mjs` e, em `frontend/.env.local`:

```
VITE_SUPABASE_URL=http://localhost:5490
VITE_SUPABASE_PUBLISHABLE_KEY=teste
```

## Convenções

- Dinheiro em centavos, combustível em mililitros, distância em metros ou km inteiros.
- Mensagem de erro para a pessoa ler nasce no banco, com `raise exception`.
- Função nova no banco nasce fechada: libere em `carro_acesso` ou na própria migração.
