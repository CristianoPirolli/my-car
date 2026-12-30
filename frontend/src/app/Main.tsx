import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { DashboardScreen } from "@/modules/dashboard/DashboardScreen";
import { useEvents } from "@/modules/events/api";
import { EventSheet } from "@/modules/events/EventSheet";
import { HistoryScreen } from "@/modules/events/HistoryScreen";
import type { CarEvent, Kind } from "@/modules/events/types";
import { useHome } from "@/modules/garage/api";
import { CareScreen } from "@/modules/garage/CareScreen";
import { CarSheet } from "@/modules/garage/CarSheet";
import { HomeScreen } from "@/modules/garage/HomeScreen";
import type { Car, Home } from "@/modules/garage/types";
import { refreshPush } from "@/modules/notifications/push";
import { useRecording } from "@/modules/trips/recorder";
import { TripsScreen } from "@/modules/trips/TripsScreen";
import { tripKm } from "@/shared/format";
import { flush } from "@/shared/outbox";
import { readLocal, writeLocal } from "@/shared/storage";
import { LoadState } from "@/shared/ui";
import { ChartIcon, CogIcon, GaugeIcon, ListIcon, RouteIcon, WrenchIcon } from "@/shared/ui/icons";
import { SettingsScreen } from "./SettingsScreen";

type Tab = "home" | "history" | "dashboard" | "care" | "trips" | "settings";
const TABS = [
  { id: "home", label: "Início", Icon: GaugeIcon },
  { id: "history", label: "Histórico", Icon: ListIcon },
  { id: "dashboard", label: "Painel", Icon: ChartIcon },
  { id: "care", label: "Cuidados", Icon: WrenchIcon },
  { id: "trips", label: "Viagens", Icon: RouteIcon },
] as const;

/** Carro aberto por um toque no aviso com o app fechado. */
function carFromLink(): string | null {
  const car = new URLSearchParams(location.search).get("carro");
  if (car) history.replaceState(null, "", location.pathname);
  return car;
}

type Adding = { kind: Kind; taskId?: string; event?: CarEvent };

function Welcome({ home, onSaved }: { home: Home; onSaved: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="empty">
      <h2>Olá, {home.me.name}</h2>
      <p>Cadastre o carro. O app já cria a lista de cuidados, e você ajusta os prazos pelo manual.</p>
      <button type="button" className="btn" onClick={() => setOpen(true)}>Cadastrar carro</button>
      {open && <CarSheet groups={home.groups} onClose={() => setOpen(false)} onSaved={onSaved} />}
    </div>
  );
}

function CarTabs({ car, home, tab, setTab }: { car: Car; home: Home; tab: Tab; setTab: (t: Tab) => void }) {
  const [adding, setAdding] = useState<Adding | null>(null);
  const events = useEvents(car.id).data ?? [];
  return (
    <>
      <main className="screen" key={tab}>
        {tab === "home" && <HomeScreen car={car} onAdd={(kind, taskId) => setAdding({ kind, taskId })} onCare={() => setTab("care")} />}
        {tab === "history" && <HistoryScreen car={car} onOpen={(event) => setAdding({ kind: event.kind, event })} />}
        {tab === "dashboard" && <DashboardScreen car={car} />}
        {tab === "care" && <CareScreen car={car} onService={(taskId) => setAdding({ kind: "service", taskId })} onOil={() => setAdding({ kind: "oil" })} />}
        {tab === "trips" && <TripsScreen car={car} />}
      </main>
      {adding && <EventSheet car={car} groups={home.groups} cards={home.cards} events={events} {...adding} onClose={() => setAdding(null)} />}
    </>
  );
}

export function Main({ userId }: { userId: string }) {
  const client = useQueryClient();
  const home = useHome();
  const recording = useRecording();
  const [linked] = useState(carFromLink);
  const [tab, setTab] = useState<Tab>(linked ? "care" : "home");
  const [chosen, setChosen] = useState<string | null>(() => linked ?? readLocal<string | null>("carro", null));
  const choose = (id: string) => { setChosen(id); writeLocal("carro", id); };
  const pushKey = home.data?.push_key;

  useEffect(() => { if (pushKey) refreshPush().catch(console.warn); }, [pushKey]);
  useEffect(() => {
    const run = () => void flush(() => client.invalidateQueries());
    const onVisible = () => { if (document.visibilityState === "visible") run(); };
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type !== "open-care") return;
      if (event.data.carId) choose(event.data.carId);
      setTab("care");
    };
    run();
    window.addEventListener("online", run);
    document.addEventListener("visibilitychange", onVisible);
    navigator.serviceWorker?.addEventListener("message", onMessage);
    // Sinal fraco nem sempre dispara "online".
    const timer = setInterval(run, 20_000);
    return () => {
      window.removeEventListener("online", run);
      document.removeEventListener("visibilitychange", onVisible);
      navigator.serviceWorker?.removeEventListener("message", onMessage);
      clearInterval(timer);
    };
  }, [client, userId]);

  if (!home.data) return <div className="shell"><div className="screen"><LoadState error={home.error} retry={home.refetch} /></div></div>;
  const { cars } = home.data;
  const car = cars.find((c) => c.id === chosen) ?? cars[0];
  const late = car?.tasks.filter((t) => t.status === "late").length ?? 0;
  const title = tab === "home" && car ? car.name : TABS.find((t) => t.id === tab)?.label ?? "Ajustes";
  return (
    <div className="shell">
      <header className="topbar">
        <h1 className="cut">{title}</h1>
        {cars.length > 1 && tab !== "settings" && (
          <select className="context" aria-label="Carro" value={car!.id} onChange={(e) => choose(e.target.value)}>
            {cars.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
        <button type="button" className="icon-btn" aria-label="Ajustes" aria-current={tab === "settings" ? "page" : undefined} onClick={() => setTab("settings")}><CogIcon /></button>
      </header>
      {tab === "settings" ? <main className="screen"><SettingsScreen home={home.data} onChoose={choose} /></main>
        : car ? <CarTabs key={car.id} car={car} home={home.data} tab={tab} setTab={setTab} />
        : <main className="screen"><Welcome home={home.data} onSaved={choose} /></main>}
      {recording.trip && tab !== "trips" && (
        <button type="button" className="recording" onClick={() => setTab("trips")}>
          {recording.running ? "Gravando viagem" : "Viagem parada, falta salvar"}<span className="num">{tripKm(recording.trip.meters)}</span>
        </button>
      )}
      <nav className="tabs" aria-label="Principal">
        {TABS.map(({ id, label, Icon }) => (
          <button key={id} type="button" aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>
            <Icon />{label}{id === "care" && late > 0 && <span className="badge">{late}</span>}
          </button>
        ))}
      </nav>
    </div>
  );
}
