# Meu Carro

App para o iPhone que cuida do carro: avisa o que está vencendo, mede o consumo e soma os gastos. É um PWA: abre no Safari, vai para a Tela de Início e funciona sem App Store.

- **Início:** quilometragem, o que precisa de atenção, gasto do mês e onde o carro está estacionado.
- **Cuidados:** nível do óleo e consumo do motor; óleo, pneus, correia, freios e o que você criar. Vence por km ou por tempo, o que chegar primeiro.
- **Histórico:** abastecimentos, serviços e outros gastos, com foto da nota.
- **Painel:** consumo médio e total, custo por km, gasto com cada coisa e por mês, preço por posto e destaques.
- **Viagens:** distância e trajeto pelo GPS, com o app aberto.
- **Nossas Contas:** os gastos vão para o [app de finanças](https://github.com/CristianoPirolli/my-finance), só seus ou divididos.

## Organização

```
frontend/              PWA em React e TypeScript
  src/app/             casca: abas, ajustes, sessão
  src/modules/         account, garage, events, dashboard, trips, notifications
  src/shared/          dinheiro, datas, fila sem internet, peças de tela
backend/
  supabase/migrations/ banco: só o que é do carro
  supabase/functions/  car-reminders, que envia os avisos
  tests/               testes do banco
e2e/                   o app de ponta a ponta, no tamanho de dois iPhones
docs/                  documentação
```

| Documento | Para quê |
|---|---|
| [Desenho](docs/desenho.md) | O que o app faz, por quê, e o que ficou de fora |
| [Arquitetura](docs/arquitetura.md) | Como as partes se encaixam |
| [Infraestrutura](docs/infraestrutura.md) | Onde está no ar e como manter |
| [Desenvolvimento](docs/desenvolvimento.md) | Rodar, testar e mudar o código |
