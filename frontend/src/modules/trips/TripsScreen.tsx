import { useEffect, useState } from "react";
import type { Car } from "@/modules/garage/types";
import { duration, tripKm, when } from "@/shared/format";
import { today } from "@/shared/month";
import { send } from "@/shared/outbox";
import { ConfirmButton, Field, LoadState, Sheet, useAction, useToast } from "@/shared/ui";
import { deleteTrip, mapsUrl, type SavedTrip, useTrips } from "./api";
import { type Point, project } from "./distance";
import { recorder, useRecording } from "./recorder";

const WIDTH = 320;
const HEIGHT = 200;
function PathView({ path }: { path: Point[] }) {
  if (path.length < 2) return null;
  const points = project(path, WIDTH, HEIGHT, 16);
  const [start, end] = [points.split(" ")[0]!.split(","), points.split(" ").at(-1)!.split(",")];
  return (
    <svg className="path" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label="Desenho do trajeto">
      <polyline points={points} />
      <circle className="from" cx={start[0]} cy={start[1]} r="6" /><circle className="to" cx={end[0]} cy={end[1]} r="6" />
    </svg>
  );
}

function useClock(on: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [on]);
  return now;
}

const hourOf = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

export function TripsScreen({ car }: { car: Car }) {
  const { trip, running, awake, speed, error } = useRecording();
  const now = useClock(running);
  const trips = useTrips(car.id);
  const toast = useToast();
  const [name, setName] = useState("");
  const [open, setOpen] = useState<SavedTrip | null>(null);
  const save = useAction(async () => {
    const ended = Math.max(trip!.last?.at ?? 0, trip!.startedAt);
    const result = await send(trip!.id, "car_save_trip", { p_trip: {
      id: trip!.id, car_id: trip!.carId, name, started_at: new Date(trip!.startedAt).toISOString(), ended_at: new Date(ended).toISOString(),
      meters: Math.round(trip!.meters), incomplete: trip!.incomplete, path: trip!.path,
    } }, `Viagem, ${tripKm(trip!.meters)}`);
    recorder.clear();
    setName("");
    if (result === "queued") toast("Guardada no aparelho. Envio quando a internet voltar.");
  }, ["trips", "home"]);
  const remove = useAction(() => deleteTrip(open!.id), ["trips", "home"], () => setOpen(null));

  return (
    <div className="page">
      {!trip && (
        <section className="card">
          <h2>Gravar viagem</h2>
          <p className="muted">Toque antes de sair e deixe o celular no suporte, com o app aberto. O iPhone para o GPS se a tela apagar ou se você trocar de app.</p>
          {error && <p className="error" role="alert">{error}</p>}
          <button type="button" className="btn block" onClick={() => recorder.start(car.id)}>Iniciar viagem</button>
        </section>
      )}
      {trip && running && (
        <section className="dash trip">
          <p className="dash-model">Gravando há {duration(now - trip.startedAt)}</p>
          <p className="trip-km">{(trip.meters / 1000).toFixed(1).replace(".", ",")}<span>km</span></p>
          <p className="dash-note">{error ?? (trip.last ? `${Math.max(0, Math.round((speed ?? 0) * 3.6))} km/h pelo GPS` : "Procurando o sinal do GPS…")}</p>
          {!awake && <p className="dash-note">Não consegui manter a tela acesa. Em Ajustes, Tela e Brilho, deixe o Bloqueio Automático em Nunca durante a viagem.</p>}
          <button type="button" className="btn block stop" onClick={recorder.stop}>Parar</button>
        </section>
      )}
      {trip && !running && (
        <section className="card">
          <h2>{tripKm(trip.meters)} em {duration(Math.max(0, (trip.last?.at ?? trip.startedAt) - trip.startedAt))}</h2>
          <PathView path={trip.path} />
          {error && <p className="error" role="alert">{error}</p>}
          {trip.incomplete && <p className="notice">O GPS parou no meio do caminho. A distância real pode ser maior.</p>}
          {trip.path.length < 2 && <p className="muted">O GPS não chegou a registrar um trajeto.</p>}
          <form className="stack" onSubmit={(e) => { e.preventDefault(); save.run(); }}>
            <Field label="Nome, se quiser"><input value={name} maxLength={60} placeholder="Faculdade" onChange={(e) => setName(e.target.value)} /></Field>
            <button className="btn block" disabled={save.busy || trip.path.length < 2}>Salvar viagem</button>
          </form>
          <button type="button" className="btn soft" onClick={recorder.resume}>Continuar gravando</button>
          <ConfirmButton label="Descartar" confirm="O trajeto gravado será apagado." onConfirm={recorder.clear} />
        </section>
      )}

      {!trips.data ? <LoadState error={trips.error} retry={trips.refetch} /> : trips.data.length > 0 && (
        <section className="stack">
          <h2>Viagens</h2>
          <ul className="card lines">{trips.data.map((t) => (
            <li key={t.id}>
              <button type="button" className="bill" onClick={() => setOpen(t)}>
                <span>
                  <span className="cut" style={{ display: "block" }}>{t.name || `Viagem das ${hourOf(t.started_at)}`}</span>
                  <span className="small muted cut" style={{ display: "block" }}>
                    {[when(today(new Date(t.started_at))), duration(Date.parse(t.ended_at) - Date.parse(t.started_at)), !t.mine && t.author, t.incomplete && "incompleta"].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="num">{tripKm(t.meters)}</span>
              </button>
            </li>
          ))}</ul>
        </section>
      )}
      {open && (
        <Sheet title={open.name || "Viagem"} onClose={() => setOpen(null)}>
          <PathView path={open.path} />
          <dl className="facts">
            <dt>Distância</dt><dd>{tripKm(open.meters)}</dd>
            <dt>Saída</dt><dd>{when(today(new Date(open.started_at)))}, {hourOf(open.started_at)}</dd>
            <dt>Chegada</dt><dd>{hourOf(open.ended_at)}</dd>
          </dl>
          {open.incomplete && <p className="notice">O GPS parou no meio do caminho. A distância real pode ser maior.</p>}
          {open.path.length > 0 && <a className="btn soft" href={mapsUrl(...open.path.at(-1)!)} target="_blank" rel="noreferrer">Abrir a chegada no Mapas</a>}
          {(open.mine || car.mine) && <ConfirmButton label="Apagar" confirm="A viagem será apagada para sempre." disabled={remove.busy} onConfirm={() => remove.run()} />}
        </Sheet>
      )}
    </div>
  );
}
