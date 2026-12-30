# Desenho do app

Data: 30/12/2026. Status: aprovado.

## Para que serve

Cuidar de um carro (o primeiro é um Corsa Wind 1996 com cerca de 248 mil km) sem depender da memória: saber o que está vencendo, quanto ele bebe e quanto custa.

## Regras que importam

- **Quilometragem.** O app não lê o hodômetro. Ele parte da última leitura anotada e soma o que o carro costuma rodar por dia ou o que o GPS mediu desde então, o que for maior. A projeção para em 90 dias sem leitura. A km inicial é aproximada e deixa de valer na primeira leitura real.
- **Vencimento.** Por km ou por tempo, o que chegar primeiro. "Perto de vencer" é 10% do prazo em km (entre 200 e 1.000 km), 15 dias, ou 30 dias em documentos.
- **Sem histórico, o app não inventa.** Um item sem registro aparece como "Sem registro da última vez". Os críticos aparecem primeiro.
- **Consumo.** Só de tanque cheio a tanque cheio. Um abastecimento esquecido quebra a sequência.
- **Nossas Contas.** Gasto em Pix, débito ou dinheiro pode virar gasto avulso, já pago, em Transporte. No crédito, vira compra na fatura do cartão escolhido, com parcelas. Apagar o registro apaga o gasto ou a compra.
- **Óleo.** Não há limite único de consumo: o manual manda. O app usa como referência geral 1 litro a cada 5.000 km (tranquilo) e 1 litro a cada 1.000 km (procurar mecânico).
- **Quem vê.** O carro é só do dono ou de um grupo do Nossas Contas. No grupo, todos registram, e cada um só edita o que registrou.

## Prazos de partida

São sugestões gerais, não o plano de manutenção do fabricante, que não foi encontrado para este modelo. Confira no manual ou com um mecânico e ajuste em Cuidados.

IPVA não entra na lista: a Emenda Constitucional 137/2025 tornou imunes os carros com 20 anos ou mais. Para um carro mais novo, crie um item em Documentos.

## Fora da primeira versão

- GPS em segundo plano, que o iPhone só permite a app nativo
- Mapa dentro do app: o trajeto aparece desenhado, e os endereços abrem no Mapas
- Leitura automática da nota
- Comparação entre álcool e gasolina
- Criar grupos por aqui: isso continua no Nossas Contas

## Caminhos considerados

| Caminho | A favor | Contra |
|---|---|---|
| **App próprio, mesmo banco (escolhido)** | Um login, gastos ligados sem sincronizar | Os dois apps dependem do mesmo projeto |
| App e banco próprios | Independência total | Dois cadastros e uma sincronização que pode falhar |
| Aba dentro do Nossas Contas | Menos código | Mistura assuntos e pesa o app do casal |
