import { useState } from "react";
import { costPerKm, average, spentIn, stretches } from "@/modules/events/stats";
import { useEvents } from "@/modules/events/api";
import { oilCheckDue } from "@/modules/events/oil";
import type { Kind } from "@/modules/events/types";
import { mapsUrl } from "@/modules/trips/api";
import { currentPosition } from "@/modules/trips/recorder";
import { daysBetween, duration, kml, when } from "@/shared/format";
import { money } from "@/shared/money";
import { monthName, monthOf, today } from "@/shared/month";
import { Field, Sheet, useAction } from "@/shared/ui";
import { CoinIcon, DropIcon, FuelIcon, PinIcon, WrenchIcon } from "@/shared/ui/icons";
import { setParked } from "./api";
import { TaskRow } from "./CareScreen";
import { byUrgency } from "./tasks";
import { TaskSheet } from "./TaskSheet";
import type { Car } from "./types";

/** Hodômetro de tambor, como o do painel. O último dígito fica claro quando a km é estimada. */
function Odometer({ car, onUpdate }: { car: Car; onUpdate: () => void }) {
  const { km_now, estimated, read_date, km_per_day } = car.odometer;
  const digits = String(km_now).padStart(6, "0").split("");
  const old = daysBetween(read_date, today());
  return (
    <section className="dash">
      <p className="dash-model">{[car.model, car.year].filter(Boolean).join(" · ") || car.name}</p>
      <button type="button" className="odometer" onClick={onUpdate} aria-label={`${km_now} km${estimated ? ", estimado" : ""}. Atualizar quilometragem`}>
        {digits.map((d, i) => <b key={i} className={estimated && i === digits.length - 1 ? "guess" : undefined}>{d}</b>)}
        <span>km</span>
      </button>
      <p className="dash-note">
        {estimated ? `Estimado. Última leitura: ${when(read_date)}` : `Leitura de ${when(read_date)}`}
        {km_per_day !== null && km_per_day > 0 && ` · ${Math.round(km_per_day)} km por dia`}
      </p>
      {old > 30 && <button type="button" className="dash-ask" onClick={onUpdate}>Faz {old} dias. Quanto marca hoje?</button>}
    </section>
  );
}

function Parking({ car }: { car: Car }) {
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState("");
  const save = useAction(async () => setParked(car.id, await currentPosition(), note), ["home"], () => { setSaving(false); setNote(""); });
  const clear = useAction(() => setParked(car.id, null), ["home"]);
  const parked = car.parked_lat !== null;
  return (
    <section className="card">
      {parked ? (
        <>
          <div>
            <h2>Estacionado há {duration(Date.now() - Date.parse(car.parked_at!))}</h2>
            {car.parked_note && <p className="muted">{car.parked_note}</p>}
          </div>
          <div className="two">
            <a className="btn" href={mapsUrl(car.parked_lat!, car.parked_lng!, true)} target="_blank" rel="noreferrer">Ir até o carro</a>
            <button type="button" className="btn soft" disabled={clear.busy} onClick={() => clear.run()}>Já saí</button>
          </div>
        </>
      ) : (
        <button type="button" className="btn soft block" onClick={() => setSaving(true)}><PinIcon />Salvar onde estacionei</button>
      )}
      {saving && (
        <Sheet title="Onde estacionei" onClose={() => setSaving(false)}>
          <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); save.run(); }}>
            <Field label="Lembrete, se quiser"><input value={note} maxLength={120} placeholder="Piso 2, vaga 31" onChange={(e) => setNote(e.target.value)} /></Field>
            <button className="btn block" disabled={save.busy}>{save.busy ? "Localizando…" : "Salvar este lugar"}</button>
          </form>
        </Sheet>
      )}
    </section>
  );
}

export function HomeScreen({ car, onAdd, onCare }: { car: Car; onAdd: (kind: Kind, taskId?: string) => void; onCare: () => void }) {
  const events = useEvents(car.id).data ?? [];
  const [open, setOpen] = useState<string | null>(null);
  const ranked = [...car.tasks].sort(byUrgency);
  const urgent = ranked.filter((t) => t.status === "late" || t.status === "soon");
  const check = ranked.filter((t) => t.status === "unknown" && t.critical);
  const shown = [...urgent, ...check.slice(0, Math.max(0, 3 - urgent.length))].slice(0, 5);
  const query = useEvents(car.id);
  const oil = query.data ? oilCheckDue(query.data, today()) : null;
  const month = monthOf(today());
  const consumption = average(stretches(events).slice(-5));
  const perKm = costPerKm(events);
  const task = car.tasks.find((t) => t.id === open);
  return (
    <div className="page">
      <Odometer car={car} onUpdate={() => onAdd("km")} />
      <div className="quick">
        <button type="button" onClick={() => onAdd("fuel")}><FuelIcon />Abastecer</button>
        <button type="button" onClick={() => onAdd("service")}><WrenchIcon />Serviço</button>
        <button type="button" onClick={() => onAdd("expense")}><CoinIcon />Outro gasto</button>
      </div>
      <section className="card">
        <h2>{urgent.length > 0 ? "Precisa de atenção" : check.length > 0 ? "Vale conferir" : "Tudo em dia"}</h2>
        {shown.length > 0
          ? <ul className="lines">{shown.map((t) => <TaskRow key={t.id} task={t} onClick={() => setOpen(t.id)} />)}</ul>
          : <p className="muted">Nada vencido nem perto de vencer.</p>}
        <button type="button" className="btn plain" onClick={onCare}>Ver todos os cuidados</button>
      </section>
      {oil && (
        <section className="card">
          <div><h2>Confira o nível do óleo</h2><p className="muted">{oil}</p></div>
          <button type="button" className="btn soft" onClick={() => onAdd("oil")}><DropIcon />Registrar o nível</button>
        </section>
      )}
      <section className="card tiles">
        <div><span className="small muted">Gasto em {monthName(month)}</span><strong>{money(spentIn(events, month))}</strong></div>
        <div><span className="small muted">Consumo médio</span><strong>{consumption === null ? "–" : kml(consumption)}</strong></div>
        <div><span className="small muted">Custo por km</span><strong>{perKm === null ? "–" : money(perKm)}</strong></div>
        {consumption === null && <p className="small muted">O consumo aparece no segundo abastecimento com tanque cheio.</p>}
      </section>
      <Parking car={car} />
      {task && <TaskSheet task={task} carId={car.id} onClose={() => setOpen(null)} onDone={() => { setOpen(null); onAdd("service", task.id); }} />}
    </div>
  );
}
