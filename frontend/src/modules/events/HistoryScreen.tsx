import type { Car } from "@/modules/garage/types";
import { km, kml } from "@/shared/format";
import { money } from "@/shared/money";
import { monthOf, monthTitle, shortDate } from "@/shared/month";
import { discard, useOutbox } from "@/shared/outbox";
import { LoadState } from "@/shared/ui";
import { CoinIcon, DropIcon, FuelIcon, GaugeIcon, WrenchIcon } from "@/shared/ui/icons";
import { useEvents } from "./api";
import { describeCheck } from "./oil";
import { spentIn, stretches } from "./stats";
import type { CarEvent, Kind } from "./types";

const ICON: Record<Kind, () => React.JSX.Element> = { fuel: FuelIcon, service: WrenchIcon, expense: CoinIcon, km: GaugeIcon, oil: DropIcon };

function title(event: CarEvent, car: Car): string {
  if (event.kind === "fuel") return event.place || "Abastecimento";
  if (event.kind === "expense") return event.category;
  if (event.kind === "km") return "Leitura do hodômetro";
  if (event.kind === "oil") return `Óleo ${describeCheck(event)}`;
  const names = event.tasks.map((id) => car.tasks.find((t) => t.id === id)?.name).filter(Boolean);
  return names.join(", ") || event.note || "Serviço";
}

export function Waiting() {
  const items = useOutbox();
  if (items.length === 0) return null;
  return (
    <section className="card">
      <h2>Esperando para enviar</h2>
      <ul className="lines">{items.map((item) => (
        <li key={item.id} className="row" style={{ minHeight: 48 }}>
          <span><span>{item.label}</span>{item.error && <span className="error" style={{ display: "block" }}>{item.error}</span>}</span>
          {item.error && <button type="button" className="btn plain danger" onClick={() => discard(item.id)}>Descartar</button>}
        </li>
      ))}</ul>
      {items.some((i) => !i.error) && <p className="small muted">Vai sozinho quando a internet voltar.</p>}
    </section>
  );
}

function Records({ events, car, onOpen }: { events: CarEvent[]; car: Car; onOpen: (e: CarEvent) => void }) {
  if (events.length === 0) return <div className="empty"><h2>Nenhum registro ainda</h2><p>Comece pelo próximo abastecimento.</p></div>;
  const consumption = new Map(stretches(events).map((s) => [s.id, s.kml]));
  const months = [...new Set(events.map((e) => monthOf(e.date)))];
  return months.map((month) => (
    <section key={month} className="stack">
      <div className="row"><h2>{monthTitle(month)}</h2><span className="num muted">{money(spentIn(events, month))}</span></div>
      <ul className="card lines">
        {events.filter((e) => monthOf(e.date) === month).map((e) => {
          const Icon = ICON[e.kind];
          const measured = consumption.get(e.id);
          return (
            <li key={e.id}>
              <button type="button" className="record" onClick={() => onOpen(e)}>
                <span className={`mark ${e.kind}`}><Icon /></span>
                <span>
                  <span className="cut" style={{ display: "block" }}>{title(e, car)}</span>
                  <span className="small muted cut" style={{ display: "block" }}>
                    {[shortDate(e.date), measured && kml(measured), e.km !== null && km(e.km), !e.mine && e.author].filter(Boolean).join(" · ")}
                  </span>
                </span>
                {e.total_cents > 0 && <span className="num">{money(e.total_cents)}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  ));
}

export function HistoryScreen({ car, onOpen }: { car: Car; onOpen: (e: CarEvent) => void }) {
  const query = useEvents(car.id);
  return (
    <div className="page">
      <Waiting />
      {query.data ? <Records events={query.data} car={car} onOpen={onOpen} /> : <LoadState error={query.error} retry={query.refetch} />}
    </div>
  );
}
