# Arquitetura

```
iPhone (PWA) ──► Supabase Auth      mesmo login do Nossas Contas
             ──► Postgres, por RPC  toda leitura e escrita
             ──► Storage            fotos das notas, em bucket privado
Agendador do banco, 8h07 ──► função car-reminders ──► push da Apple ──► aparelhos
Vercel       ──► entrega os arquivos do app
```

## Decisões

**As regras ficam no banco.** O repositório é público e a chave do app também. Nenhuma tabela aceita leitura ou escrita direta: o app chama funções `car_*`, e cada uma confere quem está chamando.

**Nada do Nossas Contas é alterado.** As tabelas daqui começam com `car`. A ligação usa as funções de lá (`save_entry`, `set_paid`, `stop_entry`), então valem as mesmas permissões e regras de divisão.

**A situação é calculada num lugar só.** `app.car_odometer` estima a km e `app.car_task_status` decide o que venceu. A tela e os avisos usam as mesmas funções.

**Registro sem internet.** O id nasce no aparelho. Sem conexão, o registro entra na fila (`shared/outbox.ts`) e vai depois. Reenviar não duplica. Se o banco recusar, o motivo aparece no Histórico. Foto, edição de carro e de prazos exigem conexão.

**A viagem vive fora das telas.** `trips/recorder.ts` guarda o trajeto no aparelho a cada 5 segundos. Se o iPhone fechar o app, dá para continuar ou salvar. Um salto de mais de 300 m sem leitura por 20 s marca a viagem como incompleta.

**Avisos sem segredo para cadastrar.** Na primeira execução, `car-reminders` cria o par de chaves e guarda em `app.car_secrets`, que a API não expõe. O mesmo lugar guarda a chave que só o agendador conhece. Os aparelhos ficam separados dos do Nossas Contas, senão um app receberia os avisos do outro.

**Só conta como avisado o que chegou.** `car_due_reminders` separa os avisos e deixa o carro em `app.car_reminder_pending`. A função tenta até 3 vezes e, quando ao menos um aparelho recebe, chama `car_confirm_reminder`, que grava a situação em `car_tasks.notified`. Sem confirmação, o agendador repete às 10h07, 12h07, 15h07 e 18h07, e de novo na manhã seguinte. Vencido volta a avisar uma vez por mês.

**Crédito vira compra na fatura.** `app.car_sync_purchase` usa as funções de cartão do Nossas Contas. A fatura da 1ª parcela é calculada no app (`events/cards.ts`), com a mesma regra de lá: se uma mudar, mude a outra.

**Consumo de óleo.** Medido entre duas vezes com o nível no máximo, e recomeça a cada troca (`events/oil.ts`). A troca é reconhecida pela tarefa de posição 1, criada com o carro.

## Limites conhecidos

- Quem administra o projeto no Supabase consegue ler os dados, inclusive trajetos e vaga.
- Com dois aparelhos, se só um receber o aviso, o outro não recebe de novo.
- Dividir uma compra do cartão se faz no Nossas Contas. Editar o registro aqui mantém a divisão.
- Apagar um carro não apaga as fotos do Storage.
