import { useState } from "react";
import { useEvents } from "@/modules/events/api";
import type { Car } from "@/modules/garage/types";
import { decimalText, km, kml, longDate } from "@/shared/format";
import { money } from "@/shared/money";
import { monthName, monthTitle, shortDate, today } from "@/shared/month";
import { LoadState, Segments } from "@/shared/ui";
import { GROUPS, highlights, monthBars, type Period, periodStart, since, type Slice, slices, stations, summarize, type Summary } from "./insights";

const PERIODS: { value: Period; label: string }[] = [
  { value: "1", label: "Mês" }, { value: "3", label: "3 meses" }, { value: "12", label: "12 meses" }, { value: "all", label: "Tudo" },
];
const round = (n: number) => decimalText(Math.round(n * 10) / 10);

function Tile({ label, value, note }: { label: string; value: string | null; note?: string }) {
  return <div className="tile"><span className="small muted">{label}</span><strong>{value ?? "–"}</strong>{note && <span className="small muted">{note}</span>}</div>;
}

function Fuel({ data, car }: { data: Summary; car: Car }) {
  const shown = data.tanks.slice(-8);
  const max = Math.max(...shown.map((s) => s.kml), data.kml ?? 0);
  const count = data.tanks.length;
  return (
    <section className="card">
      <h2>Consumo</h2>
      <div className="grid">
        <Tile label="Consumo médio" value={data.kml === null ? null : kml(data.kml)} />
        <Tile label="Consumo total" value={data.liters === 0 ? null : `${round(data.liters)} litros`} />
        {count > 1 && <Tile label="Melhor tanque" value={kml(data.best!.kml)} note={shortDate(data.best!.date)} />}
        {count > 1 && <Tile label="Pior tanque" value={kml(data.worst!.kml)} note={shortDate(data.worst!.date)} />}
      </div>
      {count === 0 && <p className="small muted">A média precisa de dois abastecimentos com tanque cheio, com o segundo dentro do período.</p>}
      {count > 1 && (
        <figure className="plot">
          <figcaption className="small muted">Km por litro em cada tanque{count > shown.length && `, últimos ${shown.length}`}</figcaption>
          <div className="bars">
            <div className="mean" style={{ bottom: `${(data.kml! / max) * 110}px` }} aria-hidden="true" />
            {shown.map((s) => (
              <div key={s.id}><span className="small num">{s.kml.toFixed(1).replace(".", ",")}</span><i className="fuel" style={{ height: `${(s.kml / max) * 110}px` }} /></div>
            ))}
          </div>
          <div className="axis small muted">{shown.map((s) => <span key={s.id}>{shortDate(s.date)}</span>)}</div>
          <p className="legend small"><span><u className="dash-key" />Média: {kml(data.kml!)}</span></p>
        </figure>
      )}
      {(car.city_kml || car.road_kml) && count > 0 && (
        <p className="small muted">De fábrica: {[car.city_kml && `${kml(car.city_kml)} na cidade`, car.road_kml && `${kml(car.road_kml)} na estrada`].filter(Boolean).join(", ")}.</p>
      )}
    </section>
  );
}

function Things({ parts, total }: { parts: Slice[]; total: number }) {
  return (
    <section className="card">
      <h2>Quanto foi para cada coisa</h2>
      {parts.map((part) => (
        <details key={part.id} className="slice">
          <summary>
            <span className="row"><span><u className={`key ${part.id}`} />{part.label}</span><span className="num">{money(part.cents)}</span></span>
            <span className="bar"><i className={part.id} style={{ width: `${(part.cents / total) * 100}%` }} /></span>
            <span className="small muted">{Math.round((part.cents / total) * 100)}% do total</span>
          </summary>
          <ul className="lines">{part.items.map((item) => (
            <li key={item.name} className="row">
              <span>{item.name}{item.count > 1 && <span className="muted nowrap"> · {item.count} vezes</span>}</span><span className="num">{money(item.cents)}</span>
            </li>
          ))}</ul>
        </details>
      ))}
    </section>
  );
}

function Months({ bars }: { bars: ReturnType<typeof monthBars> }) {
  // Guarda o mês, e não a posição, que muda junto com o período.
  const [chosen, setChosen] = useState<string | null>(null);
  const max = Math.max(...bars.map((b) => b.total));
  const bar = bars.find((b) => b.month === chosen) ?? bars.at(-1)!;
  if (max === 0) return null;
  return (
    <section className="card">
      <h2>Gasto por mês</h2>
      <div className="bars months">
        {bars.map((b) => (
          <button key={b.month} type="button" aria-pressed={b === bar} aria-label={`${monthTitle(b.month)}, ${money(b.total)}`} onClick={() => setChosen(b.month)}>
            <span className="stack-bar">{GROUPS.map((g) => b.parts[g.id] > 0 && <i key={g.id} className={g.id} style={{ height: `${(b.parts[g.id] / max) * 120}px` }} />)}</span>
            <span className="small">{monthName(b.month).slice(0, 3)}</span>
          </button>
        ))}
      </div>
      <div className="stack" style={{ gap: 6 }} aria-live="polite">
        <div className="row"><strong>{monthTitle(bar.month)}</strong><strong className="num">{money(bar.total)}</strong></div>
        {GROUPS.map((g) => <div key={g.id} className="row small"><span><u className={`key ${g.id}`} />{g.label}</span><span className="num">{money(bar.parts[g.id])}</span></div>)}
      </div>
    </section>
  );
}

export function DashboardScreen({ car }: { car: Car }) {
  const [period, setPeriod] = useState<Period>("3");
  const query = useEvents(car.id);
  if (!query.data) return <div className="page"><LoadState error={query.error} retry={query.refetch} /></div>;
  const all = query.data;
  if (!all.some((e) => e.total_cents > 0)) {
    return <div className="empty"><h2>O painel começa no primeiro gasto</h2><p>Registre um abastecimento ou serviço no Início. As médias melhoram a cada registro.</p></div>;
  }
  const now = today();
  const from = periodStart(period, all, now);
  const events = since(all, from);
  const data = summarize(all, from, now);
  const notes = highlights(all, from, car, now);
  const places = stations(events);
  return (
    <div className="page">
      <Segments label="Período" value={period} onChange={setPeriod} options={PERIODS} />
      <section className="card">
        <div>
          <span className="small muted">Total gasto desde {longDate(from)}</span>
          <p className="big num">{money(data.cents)}</p>
        </div>
        <div className="grid">
          <Tile label="Km rodados" value={data.km > 0 ? km(data.km) : null} />
          <Tile label="Custo por km" value={data.perKm === null ? null : money(data.perKm)} />
          {data.perMonth !== null && <Tile label="Média por mês" value={money(data.perMonth)} />}
        </div>
      </section>
      {notes.length > 0 && <section className="card"><h2>Destaques</h2><ul className="lines notes">{notes.map((n) => <li key={n}>{n}</li>)}</ul></section>}
      <Fuel data={data} car={car} />
      {data.cents > 0
        ? <Things parts={slices(events, car)} total={data.cents} />
        : <section className="card"><p className="muted">Nenhum gasto neste período.</p></section>}
      <Months bars={monthBars(all, now, period === "12" || period === "all" ? 12 : 6)} />
      {places.length > 0 && (
        <section className="card">
          <h2>Preço médio do litro por posto</h2>
          <ul className="lines">{places.map((p) => (
            <li key={p.name} className="row" style={{ minHeight: 44 }}>
              <span>{p.name}<span className="muted nowrap"> · {p.visits === 1 ? "1 vez" : `${p.visits} vezes`}</span></span><span className="num">{money(p.price)}</span>
            </li>
          ))}</ul>
        </section>
      )}
    </div>
  );
}
