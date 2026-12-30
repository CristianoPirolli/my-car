import { useState } from "react";
import type { Car } from "@/modules/garage/types";
import { daysBetween, km, kml, longDate } from "@/shared/format";
import { money } from "@/shared/money";
import { addMonths, monthName, monthOf, monthTitle, shortDate, today } from "@/shared/month";
import { discard, useOutbox } from "@/shared/outbox";
import { LoadState, Segments } from "@/shared/ui";
import { CoinIcon, FuelIcon, GaugeIcon, NextIcon, PrevIcon, WrenchIcon } from "@/shared/ui/icons";
import { useEvents } from "./api";
import { average, byCategory, costPerKm, lastMonths, pricePerLiter, spentIn, stretches } from "./stats";
import type { CarEvent, Kind } from "./types";

const ICON: Record<Kind, () => React.JSX.Element> = { fuel: FuelIcon, service: WrenchIcon, expense: CoinIcon, km: GaugeIcon };

function title(event: CarEvent, car: Car): string {
  if (event.kind === "fuel") return event.place || "Abastecimento";
  if (event.kind === "expense") return event.category;
  if (event.kind === "km") return "Leitura do hodômetro";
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

function Bars({ items }: { items: { key: string; label: string; value: number; text: string }[] }) {
  const max = Math.max(...items.map((i) => i.value), 1e-9);
  return (
    <ul className="columns">
      {items.map((i) => (
        <li key={i.key}><span className="small num">{i.text}</span><i style={{ height: `${(i.value / max) * 100}px` }} /><span className="small muted">{i.label}</span></li>
      ))}
    </ul>
  );
}

function Consumption({ events, car }: { events: CarEvent[]; car: Car }) {
  const list = stretches(events);
  const mean = average(list.slice(-5));
  const fuels = events.filter((e) => e.kind === "fuel" && e.total_cents > 0);
  if (mean === null) return <div className="empty"><h2>Ainda sem consumo</h2><p>Registre dois abastecimentos com o tanque cheio. O app calcula os km por litro entre eles.</p></div>;
  const last = list.at(-1)!;
  const drop = list.length >= 3 ? 1 - last.kml / average(list.slice(-6, -1))! : 0;
  return (
    <>
      <section className="card">
        <div><span className="small muted">{list.length === 1 ? "Primeiro tanque medido" : `Média dos últimos ${Math.min(5, list.length)} tanques`}</span><p className="big num">{kml(mean)}</p></div>
        {drop > 0.15 && <p className="notice">O último tanque rendeu {Math.round(drop * 100)}% menos que a média. Pneu murcho, filtro de ar sujo e velas gastas são causas comuns.</p>}
        {(car.city_kml || car.road_kml) && <p className="small muted">Referência de fábrica: {[car.city_kml && `${kml(car.city_kml)} na cidade`, car.road_kml && `${kml(car.road_kml)} na estrada`].filter(Boolean).join(" e ")}.</p>}
      </section>
      <section className="card"><h2>Km por litro, por tanque</h2>
        <Bars items={list.slice(-6).map((s) => ({ key: s.id, label: shortDate(s.date), value: s.kml, text: s.kml.toFixed(1).replace(".", ",") }))} />
      </section>
      <section className="card"><h2>Preço do litro</h2>
        <ul className="lines">{fuels.slice(0, 5).map((e) => (
          <li key={e.id} className="row" style={{ minHeight: 44 }}><span className="cut">{shortDate(e.date)}{e.place && ` · ${e.place}`}</span><span className="num">{money(pricePerLiter(e))}</span></li>
        ))}</ul>
      </section>
    </>
  );
}

function Spending({ events }: { events: CarEvent[] }) {
  const [month, setMonth] = useState(monthOf(today()));
  const categories = byCategory(events, month);
  const total = spentIn(events, month);
  const perKm = costPerKm(events);
  const history = lastMonths(events, month, 6);
  const since = events.at(-1)?.date;
  const all = events.reduce((sum, e) => sum + e.total_cents, 0);
  return (
    <>
      <div className="month-nav">
        <button type="button" className="icon-btn" aria-label="Mês anterior" onClick={() => setMonth(addMonths(month, -1))}><PrevIcon /></button>
        <h2>{monthTitle(month)}</h2>
        <button type="button" className="icon-btn" aria-label="Próximo mês" disabled={month >= monthOf(today())} onClick={() => setMonth(addMonths(month, 1))}><NextIcon /></button>
      </div>
      <section className="card">
        <p className="big num">{money(total)}</p>
        {categories.length === 0 && <p className="muted">Nenhum gasto neste mês.</p>}
        {categories.map((c) => (
          <div key={c.name} className="stack" style={{ gap: 6 }}>
            <div className="row"><span>{c.name}</span><span className="num">{money(c.cents)}</span></div>
            <div className="bar"><i style={{ width: `${(c.cents / total) * 100}%` }} /></div>
          </div>
        ))}
      </section>
      <section className="card"><h2>Últimos 6 meses</h2>
        <Bars items={history.map((m) => ({ key: m.month, label: monthName(m.month).slice(0, 3), value: m.cents, text: m.cents === 0 ? "" : String(Math.round(m.cents / 100)) }))} />
        <p className="small muted">Valores em reais.</p>
      </section>
      {since && (
        <section className="card sums">
          <div><span>Desde {longDate(since)}</span><span className="num">{money(all)}</span></div>
          {perKm !== null && <div><span>Custo por km rodado</span><span className="num">{money(perKm)}</span></div>}
          {daysBetween(since, today()) >= 60 && <div><span>Média por mês</span><span className="num">{money((all / daysBetween(since, today())) * 30.4)}</span></div>}
        </section>
      )}
    </>
  );
}

type View = "records" | "consumption" | "spending";
export function HistoryScreen({ car, onOpen }: { car: Car; onOpen: (e: CarEvent) => void }) {
  const [view, setView] = useState<View>("records");
  const query = useEvents(car.id);
  return (
    <div className="page">
      <Segments label="Ver" value={view} onChange={setView} options={[{ value: "records", label: "Registros" }, { value: "consumption", label: "Consumo" }, { value: "spending", label: "Gastos" }]} />
      <Waiting />
      {!query.data ? <LoadState error={query.error} retry={query.refetch} />
        : view === "records" ? <Records events={query.data} car={car} onOpen={onOpen} />
        : view === "consumption" ? <Consumption events={query.data} car={car} />
        : <Spending events={query.data} />}
    </div>
  );
}
