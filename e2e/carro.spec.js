import { expect, test } from "@playwright/test";

const shot = async (page, info, name) => {
  await page.waitForTimeout(300); // fim da animação das folhas
  await page.screenshot({ path: `telas/${info.project.name}-${name}.png` });
};
const tab = (page, name) => page.getByRole("navigation").getByRole("button", { name: new RegExp(`^${name}`) }).click();
const button = (page, name) => page.getByRole("button", { name, exact: true });
const sheet = (page) => page.getByRole("dialog");
const save = async (page) => {
  await sheet(page).getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(sheet(page)).toBeHidden();
};
const daysAgo = (n) => new Date(Date.now() - n * 86_400_000 - 3 * 3_600_000).toISOString().slice(0, 10);
async function fits(page) {
  const wide = await page.evaluate(() => [...document.querySelectorAll("main *, dialog *, nav *")]
    .filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest(".segments")).map((e) => e.className || e.tagName));
  expect(wide, "nada passa da largura da tela").toEqual([]);
}

test("cuida do carro do cadastro à viagem", async ({ page, context }, info) => {
  const problems = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await page.goto("");
  await shot(page, info, "01-entrada");
  await button(page, "Criar uma conta").click();
  await page.getByLabel("Seu nome").fill("Cris");
  await page.getByLabel("E-mail").fill(`cris-${info.project.name}-${Date.now()}@teste.local`);
  await page.getByLabel(/^Senha/).fill("senha-de-teste");
  await button(page, "Criar conta").click();

  // Carro
  await button(page, "Cadastrar carro").click();
  await button(page, "Preencher com Corsa Wind 1996").click();
  await fits(page);
  await save(page);
  await expect(page.getByRole("button", { name: /248000 km/ })).toBeVisible();
  await expect(page.getByText("Correia dentada e tensor")).toBeVisible();
  await shot(page, info, "02-inicio-novo");

  // Cartão cadastrado no Nossas Contas: vence dia 7, fecha dia 25
  await page.evaluate(async () => {
    const { access_token: token, user } = JSON.parse(localStorage.getItem("meu-carro-sessao"));
    const month = new Date().toISOString().slice(0, 8) + "01";
    const reply = await fetch("http://localhost:5490/rest/v1/rpc/save_card", {
      method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ p_card: { name: "Roxinho", due_day: 7, closing_day: 25, owner_id: user.id, recurring: true, category: "Cartão" }, p_month: month }),
    });
    if (!reply.ok) throw new Error(await reply.text());
  });
  await page.reload();

  // Dois tanques cheios dão o consumo
  const fuel = async ({ km, total, liters, days, place }) => {
    await button(page, "Abastecer").click();
    await sheet(page).getByLabel("Hodômetro").fill(String(km));
    await sheet(page).getByLabel("Total pago").fill(String(total));
    await sheet(page).getByLabel("Litros").fill(liters);
    await sheet(page).getByLabel("Data").fill(daysAgo(days));
    await sheet(page).getByLabel("Lugar", { exact: true }).fill(place);
    await fits(page);
    if (days === 2) await shot(page, info, "03-abastecer");
    await save(page);
  };
  await fuel({ km: 247800, total: 24000, liters: "40", days: 22, place: "Posto Central" });
  await fuel({ km: 248200, total: 19840, liters: "32", days: 2, place: "Posto Central" });
  await expect(page.getByText("12,5 km/l")).toBeVisible();

  // Km impossível é recusada com explicação
  await page.getByRole("button", { name: /Atualizar quilometragem/ }).click();
  await sheet(page).getByLabel("Hodômetro").fill("240000");
  await sheet(page).getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByText(/marcava 248.200 km/)).toBeVisible();
  // Na camada superior, por cima da folha. (elementFromPoint ignora o que está fora da folha modal.)
  expect(await page.getByText(/marcava 248.200 km/).evaluate((e) => e.matches(":popover-open"))).toBe(true);
  await shot(page, info, "03b-erro");
  await button(page, "Fechar").click();

  // Cuidado: registra o óleo a partir da lista
  await tab(page, "Cuidados");
  await page.getByRole("button", { name: /Óleo do motor/ }).click();
  await shot(page, info, "04-oleo");
  await button(page, "Registrar que fiz").click();
  await expect(sheet(page).getByRole("button", { name: "Óleo do motor e filtro" })).toHaveAttribute("aria-pressed", "true");
  await sheet(page).getByLabel("Hodômetro").fill("248250");
  await sheet(page).getByLabel(/^Valor/).fill("18000");
  await sheet(page).getByRole("button", { name: "Crédito" }).click();
  await expect(sheet(page).getByLabel("Cartão")).toContainText("Roxinho");
  await sheet(page).getByLabel("Parcelas").selectOption("3");
  await expect(sheet(page).getByText(/A 1ª parcela entra na fatura que vence em/)).toBeVisible();
  await sheet(page).locator("input[type=file]").setInputFiles("../frontend/public/icon-512.png");
  await expect(sheet(page).getByAltText("Foto da nota")).toBeVisible();
  await fits(page);
  await shot(page, info, "05-servico");
  await save(page);
  await expect(page.getByRole("heading", { name: "Acompanhando" })).toBeVisible();
  await page.getByRole("button", { name: /Bateria/ }).click();
  await button(page, "Ajustar prazo ou última vez").click();
  await sheet(page).getByLabel("Quando").fill(daysAgo(37 * 31));
  await save(page);
  await page.getByRole("button", { name: /Licenciamento/ }).click();
  await sheet(page).getByLabel("Vencimento").fill(daysAgo(-12));
  await save(page);
  await expect(page.getByRole("button", { name: /Licenciamento/ })).toContainText("Em 12 dias");
  await fits(page);
  await shot(page, info, "06-cuidados");

  // Nível do óleo
  await button(page, "Registrar o nível").click();
  await sheet(page).getByLabel("Hodômetro").fill("248260");
  await button(page, "Abaixo do mínimo").click();
  await expect(sheet(page).getByText("Complete antes de rodar")).toBeVisible();
  await sheet(page).getByLabel("Quanto completou").fill("500");
  await expect(sheet(page).getByText("Ficou na marca de máximo")).toBeVisible();
  await fits(page);
  await shot(page, info, "06b-oleo");
  await save(page);
  await expect(page.getByText(/abaixo do mínimo, completou 500 ml/)).toBeVisible();

  // Viagem com GPS
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: -27.17, longitude: -51.5, accuracy: 5 });
  await tab(page, "Viagens");
  await button(page, "Iniciar viagem").click();
  await expect(page.getByText(/km\/h pelo GPS/)).toBeVisible();
  for (let i = 1; i <= 12; i++) {
    await page.waitForTimeout(700);
    await context.setGeolocation({ latitude: -27.17 + i * 0.0003, longitude: -51.5 + Math.sin(i / 2) * 0.0003, accuracy: 5 });
  }
  await expect(page.locator(".trip-km")).toContainText("0,", { timeout: 5000 });
  await shot(page, info, "07-gravando");
  await tab(page, "Início");
  await expect(page.getByText("Gravando viagem")).toBeVisible();
  await page.getByRole("button", { name: /Gravando viagem/ }).click();
  await button(page, "Parar").click();
  await page.reload();
  await tab(page, "Viagens");
  await page.getByLabel("Nome, se quiser").fill("Faculdade");
  await shot(page, info, "08-viagem");
  await button(page, "Salvar viagem").click();
  await expect(page.getByRole("button", { name: /Faculdade/ })).toBeVisible();

  // Estacionamento
  await tab(page, "Início");
  await button(page, "Salvar onde estacionei").click();
  await page.getByLabel("Lembrete, se quiser").fill("Piso 2");
  await button(page, "Salvar este lugar").click();
  await expect(page.getByText("Piso 2")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ir até o carro" })).toHaveAttribute("href", /maps\.apple\.com.*daddr=-27/);
  await fits(page);
  await shot(page, info, "09-inicio");

  // Sem internet, guarda e envia depois
  await context.setOffline(true);
  await button(page, "Outro gasto").click();
  await sheet(page).getByLabel("Valor").fill("4000");
  await save(page);
  await expect(page.getByText(/Guardado no aparelho/)).toBeVisible();
  await tab(page, "Histórico");
  await expect(page.getByText("Outro gasto, R$ 40,00")).toBeVisible();
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByRole("button", { name: /Lavagem/ })).toHaveCount(1);
  await expect(page.getByText("Esperando para enviar")).toBeHidden();
  await fits(page);
  await shot(page, info, "10-historico");

  // Painel
  await tab(page, "Painel");
  await expect(page.getByText("72 litros")).toBeVisible();
  await expect(page.getByText("R$ 658,40").first()).toBeVisible();
  await expect(page.getByText(/Combustível levou 67%/)).toBeVisible();
  await fits(page);
  await shot(page, info, "11-painel");
  const things = page.locator("summary").filter({ hasText: "Manutenção" });
  await things.click();
  await expect(page.locator("details[open]").getByText("Óleo do motor e filtro")).toBeVisible();
  await things.scrollIntoViewIfNeeded();
  await shot(page, info, "12-painel-gastos");
  await button(page, "12 meses").click();
  await page.locator(".months").evaluate((e) => e.closest("section").scrollIntoView());
  await fits(page);
  await expect(page.locator(".months button").last()).toHaveAttribute("aria-pressed", "true");
  await shot(page, info, "12b-painel-meses");
  await tab(page, "Histórico");

  // A compra parcelada está na fatura e volta igual ao abrir
  await page.getByRole("button", { name: /^Óleo do motor e filtro/ }).click();
  await expect(sheet(page).getByLabel("Parcelas")).toHaveValue("3");
  await shot(page, info, "10b-cartao");
  await save(page);
  const items = await page.evaluate(async () => {
    const { access_token: token } = JSON.parse(localStorage.getItem("meu-carro-sessao"));
    const reply = await fetch("http://localhost:5490/rest/v1/rpc/months_overview", {
      method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ p_group: null, p_from: new Date().toISOString().slice(0, 8) + "01", p_count: 6 }),
    });
    return (await reply.json()).flatMap((m) => m.entries).filter((e) => e.kind === "card").flatMap((e) => e.items).map((i) => [i.name, i.cents, i.number]);
  });
  expect(items).toEqual([1, 2, 3].map((n) => ["Corsa: manutenção", 6000, n]));

  // Editar e apagar
  await page.getByRole("button", { name: /Lavagem/ }).click();
  await expect(sheet(page).getByLabel("Lançar no Nossas Contas")).toHaveValue("mine");
  await button(page, "Apagar").click();
  await sheet(page).getByRole("button", { name: "Apagar", exact: true }).click();
  await expect(page.getByRole("button", { name: /Lavagem/ })).toHaveCount(0);

  await button(page, "Ajustes").click();
  await fits(page);
  await shot(page, info, "13-ajustes");
  await page.emulateMedia({ colorScheme: "dark" });
  await tab(page, "Início");
  await shot(page, info, "14-escuro");
  expect(problems).toEqual([]);
});
