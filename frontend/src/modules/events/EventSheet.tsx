import { useEffect, useRef, useState } from "react";
import { type Car, type Fuel, FUEL_LABEL, type Home } from "@/modules/garage/types";
import { meters } from "@/modules/trips/distance";
import { currentPosition } from "@/modules/trips/recorder";
import { decimal, decimalText, intFromTyping, km as kmText, thousands } from "@/shared/format";
import { money } from "@/shared/money";
import { today } from "@/shared/month";
import { send } from "@/shared/outbox";
import { readLocal, writeLocal } from "@/shared/storage";
import { ApiError } from "@/shared/supabase";
import { ConfirmButton, Field, MoneyInput, Segments, Sheet, useAction, useToast } from "@/shared/ui";
import { PinIcon } from "@/shared/ui/icons";
import { deleteEvent, deletePhoto, photoUrl, uploadPhoto } from "./api";
import type { CarEvent, Finance, Kind } from "./types";

const TITLE: Record<Kind, string> = { fuel: "Abastecimento", service: "Serviço", expense: "Outro gasto", km: "Quilometragem" };
const EXPENSES = ["Lavagem", "Estacionamento", "Pedágio", "Multa", "Licenciamento", "Seguro", "Acessórios", "Outros"];

interface Props {
  car: Car; groups: Home["groups"]; events: CarEvent[]; kind: Kind; event?: CarEvent; taskId?: string; onClose: () => void;
}

export function EventSheet({ car, groups, events, kind, event, taskId, onClose }: Props) {
  const toast = useToast();
  const [id] = useState(() => event?.id ?? crypto.randomUUID());
  const [date, setDate] = useState(event?.date ?? today());
  const [km, setKm] = useState<number | null>(event?.km ?? null);
  const [total, setTotal] = useState(event?.total_cents ?? 0);
  const [liters, setLiters] = useState(decimalText(event?.milliliters ? event.milliliters / 1000 : null));
  const [full, setFull] = useState(event?.full_tank ?? true);
  const [missed, setMissed] = useState(event?.missed ?? false);
  const [fuel, setFuel] = useState<Fuel>(event?.fuel ?? (car.fuel === "flex" ? readLocal<Fuel>("combustivel", "gasoline") : car.fuel));
  const [tasks, setTasks] = useState<string[]>(event?.tasks ?? (taskId ? [taskId] : []));
  const [category, setCategory] = useState(event?.category ?? EXPENSES[0]!);
  const [place, setPlace] = useState(event?.place ?? "");
  const [spot, setSpot] = useState(event?.lat != null ? { lat: event.lat, lng: event.lng! } : null);
  const [note, setNote] = useState(event?.note ?? "");
  const [payment, setPayment] = useState(event?.payment ?? "cash");
  const [finance, setFinance] = useState<Finance>(() => {
    if (event) return event.finance;
    const last = readLocal<Finance>("lancamento", { mode: "mine" });
    return last.mode === "group" && !groups.some((g) => g.id === last.group_id) ? { mode: "mine" } : last;
  });
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPath, setPhotoPath] = useState(event?.photo_path ?? null);
  const [preview, setPreview] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const shownPreview = useRef<string | null>(null);

  const show = (url: string | null) => {
    if (shownPreview.current?.startsWith("blob:")) URL.revokeObjectURL(shownPreview.current);
    shownPreview.current = url;
    setPreview(url);
  };
  useEffect(() => () => { if (shownPreview.current?.startsWith("blob:")) URL.revokeObjectURL(shownPreview.current); }, []);

  const readOnly = event !== undefined && !event.mine;
  const milliliters = decimal(liters) === null ? null : Math.round(decimal(liters)! * 1000);
  const paid = kind !== "km";
  const needsKm = kind === "fuel" || kind === "km" || tasks.length > 0;
  const places = [...new Set(events.filter((e) => e.kind === kind && e.place).map((e) => e.place))];
  const valid = date !== "" && (!needsKm || km !== null) && (kind !== "fuel" || (milliliters !== null && total > 0))
    && (kind !== "expense" || total > 0) && (kind !== "service" || tasks.length > 0 || note.trim() !== "" || total > 0);

  const save = useAction(async () => {
    let path = photoPath;
    let lostPhoto = false;
    if (photo) {
      try {
        path = await uploadPhoto(car.id, id, photo);
      } catch (error) {
        if (!(error instanceof ApiError && error.offline)) throw error;
        lostPhoto = true;
      }
    }
    const result = await send(id, "car_save_event", { p_event: {
      id, car_id: car.id, kind, date, km, total_cents: paid ? total : 0, category, place, note, payment, tasks, missed, photo_path: path,
      lat: spot?.lat ?? null, lng: spot?.lng ?? null, finance: paid && payment === "cash" ? finance : { mode: "none" },
      ...(kind === "fuel" ? { fuel, milliliters, full_tank: full } : {}),
    } }, `${TITLE[kind]}${total > 0 ? `, ${money(total)}` : ""}`);
    if (event?.photo_path && !path && result === "sent") await deletePhoto(event.photo_path);
    if (kind === "fuel") writeLocal("combustivel", fuel);
    if (paid && payment === "cash") writeLocal("lancamento", finance);
    if (result === "queued") toast(`Guardado no aparelho. Envio quando a internet voltar.${lostPhoto ? " A foto precisa ser adicionada depois." : ""}`);
  }, ["home", "events"], onClose);
  const remove = useAction(() => deleteEvent(event!.id), ["home", "events"], onClose);
  const locate = useAction(async () => {
    const here = await currentPosition();
    setSpot(here);
    const known = events.find((e) => e.place && e.lat !== null && meters([e.lat, e.lng!], [here.lat, here.lng]) < 150);
    if (known && !place) setPlace(known.place);
  }, []);
  const openPhoto = useAction(async () => show(await photoUrl(photoPath!)), []);

  const financeOptions = [
    { value: "none", label: "Não lançar" }, { value: "mine", label: "Só meu" },
    ...groups.map((g) => ({ value: g.id, label: `Dividir: ${g.name}` })),
  ];

  return (
    <Sheet title={TITLE[kind]} onClose={onClose}>
      <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); if (valid && !readOnly) save.run(); }}>
        <fieldset disabled={readOnly} className="plain-set">
          {readOnly && <p className="notice">Registrado por {event.author ?? "alguém que saiu"}. Só essa pessoa pode mudar.</p>}
          {kind === "expense" && (
            <Field label="Tipo"><select value={category} onChange={(e) => setCategory(e.target.value)}>{EXPENSES.map((c) => <option key={c}>{c}</option>)}</select></Field>
          )}
          <Field label={needsKm ? "Hodômetro" : "Hodômetro, se souber"}>
            <input className="num" inputMode="numeric" autoComplete="off" placeholder={`Perto de ${thousands(car.odometer.km_now)}`} value={thousands(km)}
              onChange={(e) => setKm(intFromTyping(e.target.value))} required={needsKm} />
          </Field>
          {kind === "km" && !event && <p className="small muted">Digite o que o painel marca agora. O app usa isso para calcular os prazos.</p>}
          {kind === "fuel" && (
            <>
              <div className="two">
                <MoneyInput label="Total pago" value={total} onChange={setTotal} />
                <Field label="Litros"><input className="num" inputMode="decimal" autoComplete="off" placeholder="32,45" value={liters} onChange={(e) => setLiters(e.target.value)} required /></Field>
              </div>
              {milliliters !== null && total > 0 && <p className="small muted">{money((total * 1000) / milliliters)} por litro</p>}
              {milliliters !== null && car.tank_liters !== null && milliliters > car.tank_liters * 1050 &&
                <p className="notice">São mais litros do que cabem no tanque ({decimalText(car.tank_liters)} l). Confira.</p>}
              {car.fuel === "flex" && <Segments label="Combustível" value={fuel} onChange={setFuel} options={(["gasoline", "ethanol"] as const).map((f) => ({ value: f, label: FUEL_LABEL[f] }))} />}
              <label className="toggle"><input type="checkbox" checked={full} onChange={(e) => setFull(e.target.checked)} /><span>Encheu o tanque<small>O consumo é medido de tanque cheio a tanque cheio</small></span></label>
              <label className="toggle"><input type="checkbox" checked={missed} onChange={(e) => setMissed(e.target.checked)} /><span>Esqueci de registrar o abastecimento anterior</span></label>
            </>
          )}
          {kind === "service" && (
            <div className="field">
              <span>O que foi feito</span>
              <div className="chips">
                {car.tasks.filter((t) => t.kind === "maintenance").map((t) => (
                  <button key={t.id} type="button" aria-pressed={tasks.includes(t.id)}
                    onClick={() => setTasks(tasks.includes(t.id) ? tasks.filter((x) => x !== t.id) : [...tasks, t.id])}>{t.name}</button>
                ))}
              </div>
            </div>
          )}
          {(kind === "service" || kind === "expense") && <MoneyInput label={kind === "service" ? "Valor, com peças e mão de obra" : "Valor"} value={total} onChange={setTotal} />}
          <Field label="Data"><input type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} required /></Field>

          {paid && (
            <div className="field">
              <span>{kind === "fuel" ? "Posto" : kind === "service" ? "Oficina ou loja" : "Lugar"}</span>
              <div className="with-btn">
                <input className="input" aria-label="Lugar" list="lugares" autoComplete="off" maxLength={60} value={place} onChange={(e) => setPlace(e.target.value)} />
                <button type="button" className="btn soft" aria-label={spot ? "Remover localização" : "Salvar localização atual"} aria-pressed={spot !== null} disabled={locate.busy}
                  onClick={() => (spot ? setSpot(null) : locate.run())}><PinIcon /></button>
              </div>
              <datalist id="lugares">{places.map((p) => <option key={p} value={p} />)}</datalist>
              {spot && <span className="small">Localização salva com o registro.</span>}
            </div>
          )}

          {paid && total > 0 && (
            <div className="card">
              <h2>Pagamento</h2>
              <Segments label="Pagamento" value={payment} onChange={setPayment} options={[{ value: "cash", label: "Pix, débito, dinheiro" }, { value: "card", label: "Crédito" }]} />
              {payment === "card"
                ? <p className="small muted">Não vai para o Nossas Contas, porque já entra na fatura do cartão.</p>
                : <Field label="Lançar no Nossas Contas">
                    <select value={finance.mode === "group" ? finance.group_id : finance.mode}
                      onChange={(e) => setFinance(e.target.value === "none" || e.target.value === "mine" ? { mode: e.target.value } : { mode: "group", group_id: e.target.value })}>
                      {financeOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </Field>}
            </div>
          )}
          {kind !== "km" && <Field label="Observação"><input value={note} maxLength={500} autoComplete="off" placeholder={kind === "service" ? "Óleo 15W40, filtro novo" : ""} onChange={(e) => setNote(e.target.value)} /></Field>}
        </fieldset>

        {paid && (
          <div className="stack">
            {preview && <img className="receipt" src={preview} alt="Foto da nota" />}
            <input ref={picker} type="file" accept="image/*" hidden aria-label="Foto da nota" onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) { setPhoto(file); show(URL.createObjectURL(file)); }
              e.target.value = "";
            }} />
            {photoPath && !preview && <button type="button" className="btn soft" disabled={openPhoto.busy} onClick={() => openPhoto.run()}>Ver foto da nota</button>}
            {!readOnly && (photo || photoPath
              ? <button type="button" className="btn plain danger" onClick={() => { setPhoto(null); setPhotoPath(null); show(null); }}>Remover foto</button>
              : <button type="button" className="btn soft" onClick={() => picker.current!.click()}>Adicionar foto da nota</button>)}
          </div>
        )}
        {!readOnly && <button className="btn block" disabled={!valid || save.busy}>{save.busy ? "Salvando…" : "Salvar"}</button>}
        {event && (event.mine || car.mine) && (
          <ConfirmButton label="Apagar" disabled={remove.busy} onConfirm={() => remove.run()}
            confirm={`Este registro${event.km !== null ? ` de ${kmText(event.km)}` : ""} será apagado para sempre.${event.mine && event.finance.mode !== "none" ? " O gasto também sai do Nossas Contas." : ""}`} />
        )}
      </form>
    </Sheet>
  );
}
