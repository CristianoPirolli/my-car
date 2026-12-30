import { useState } from "react";
import { downloadBackup, signOut } from "@/modules/account/session";
import { CarSheet } from "@/modules/garage/CarSheet";
import type { Home } from "@/modules/garage/types";
import { NotificationCard } from "@/modules/notifications/NotificationCard";
import { disablePush } from "@/modules/notifications/push";
import { useOutbox } from "@/shared/outbox";
import { ConfirmButton, useAction } from "@/shared/ui";

const FINANCE_APP = "https://my-finance-xi-seven.vercel.app/";

export function SettingsScreen({ home, onChoose }: { home: Home; onChoose: (id: string) => void }) {
  const [open, setOpen] = useState<string | "new" | null>(null);
  const waiting = useOutbox().length;
  const backup = useAction(downloadBackup, []);
  const leave = useAction(async () => {
    // Sem isto, este aparelho seguiria recebendo os avisos da conta.
    await disablePush().catch(console.error);
    await signOut();
  }, []);
  const car = home.cars.find((c) => c.id === open);
  return (
    <div className="page">
      <section className="card">
        <h2>Carros</h2>
        <ul className="lines">{home.cars.map((c) => (
          <li key={c.id} className="row" style={{ minHeight: 56 }}>
            <span>
              <span className="cut" style={{ display: "block" }}>{c.name}</span>
              <span className="small muted cut" style={{ display: "block" }}>
                {c.mine ? (c.group_id ? `Dividido com ${home.groups.find((g) => g.id === c.group_id)?.name ?? "o grupo"}` : "Só você vê") : `De ${c.owner}`}
              </span>
            </span>
            {c.mine && <button type="button" className="btn plain" aria-label={`Editar ${c.name}`} onClick={() => setOpen(c.id)}>Editar</button>}
          </li>
        ))}</ul>
        <button type="button" className="btn soft" onClick={() => setOpen("new")}>Adicionar carro</button>
      </section>

      <NotificationCard />

      <section className="card">
        <h2>Nossas Contas</h2>
        <p className="muted">
          Os gastos do carro podem ir para lá: no Pix, débito ou dinheiro, só seus ou divididos; no crédito, dentro da fatura do cartão.
          {home.groups.length > 0 ? ` Seus grupos: ${home.groups.map((g) => g.name).join(", ")}.` : " Para dividir o carro ou os gastos com alguém, crie um grupo lá."}
        </p>
        <a className="btn soft" href={FINANCE_APP} target="_blank" rel="noreferrer">Abrir o Nossas Contas</a>
      </section>

      <section className="card">
        <h2>Sua conta</h2>
        <p>{home.me.name}</p>
        <button type="button" className="btn soft" disabled={backup.busy} onClick={() => backup.run()}>Baixar backup</button>
        {waiting > 0
          ? <ConfirmButton label="Sair da conta" disabled={leave.busy} onConfirm={() => leave.run()}
              confirm={`${waiting === 1 ? "1 registro ainda não foi enviado e será perdido" : `${waiting} registros ainda não foram enviados e serão perdidos`}.`} />
          : <button type="button" className="btn plain danger" disabled={leave.busy} onClick={() => leave.run()}>Sair da conta</button>}
      </section>
      {open === "new" && <CarSheet groups={home.groups} onClose={() => setOpen(null)} onSaved={onChoose} />}
      {car && <CarSheet car={car} groups={home.groups} onClose={() => setOpen(null)} />}
    </div>
  );
}
