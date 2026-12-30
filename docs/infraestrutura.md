# Infraestrutura

| Peça | Onde |
|---|---|
| Banco, login, fotos e avisos | Supabase, projeto `my-finance` (`ugamlvxgbngyrqrofbnq`), o mesmo do Nossas Contas |
| App | Vercel, que publica a pasta `frontend/` a cada mudança na `main` |
| Valores públicos do app | `frontend/.env.production` |
| Segredos | nenhum para cadastrar: as chaves dos avisos nascem no banco |

## Mudar o banco

Os dois repositórios escrevem no mesmo banco e cada um guarda só as próprias migrações. Por isso **não use `supabase db push`** em nenhum dos dois sem antes juntar as pastas de migrações: a ferramenta estranha as que não encontra. Aplique cada arquivo novo pelo **SQL Editor** ou pela conexão do Claude com o Supabase.

Os testes usam uma cópia das migrações do Nossas Contas em `backend/tests/nossas-contas/`. Se o banco de lá mudar, atualize a cópia.

Pausar ou apagar o projeto do Supabase derruba os dois apps. No plano gratuito ele pausa com pouco uso por 7 dias.

## Avisos

Rodam todo dia às 8h07 e, se o envio falhar, tentam de novo ao longo do dia. Para chamar na hora e ver o resultado, no SQL Editor:

```sql
select app.car_call_reminders();
select status_code, content, error_msg from net._http_response order by created desc limit 1;
```

Para mudar o horário (em UTC, 3 horas à frente de Brasília):

```sql
select cron.schedule('car-reminders', '7 11 * * *', 'select app.car_call_reminders()');
```

## Instalar no iPhone

1. Abra o endereço no **Safari**.
2. Toque em **Compartilhar** e em **Adicionar à Tela de Início**.
3. Abra pelo ícone, entre com a conta do Nossas Contas e toque na engrenagem no topo e vá em **Avisos > Ativar avisos**.

Avisos exigem iOS 16.4 ou mais novo.
