import { useState } from "react";
import { decimal, decimalText, intFromTyping, thousands } from "@/shared/format";
import { ConfirmButton, Field, Sheet, useAction } from "@/shared/ui";
import { deleteCar, saveCar } from "./api";
import { type Car, type CarFuel, FUEL_LABEL, type Home } from "./types";

const EXAMPLE = { name: "Corsa", model: "Corsa Wind 1.0 MPFI 2p", year: "1996", fuel: "gasoline" as CarFuel, tank: "46", city: "12,8", road: "15,1", km: 248000 };

export function CarSheet({ car, groups, onClose, onSaved }: {
  car?: Car; groups: Home["groups"]; onClose: () => void; onSaved?: (id: string) => void;
}) {
  const [name, setName] = useState(car?.name ?? "");
  const [model, setModel] = useState(car?.model ?? "");
  const [year, setYear] = useState(car?.year ? String(car.year) : "");
  const [fuel, setFuel] = useState<CarFuel>(car?.fuel ?? "gasoline");
  const [tank, setTank] = useState(decimalText(car?.tank_liters ?? null));
  const [city, setCity] = useState(decimalText(car?.city_kml ?? null));
  const [road, setRoad] = useState(decimalText(car?.road_kml ?? null));
  const [km, setKm] = useState<number | null>(car?.initial_km ?? null);
  const [group, setGroup] = useState(car?.group_id ?? "");
  const save = useAction(async () => {
    const id = await saveCar({ id: car?.id, name, model, year: year ? Number(year) : null, fuel, tank_liters: decimal(tank),
      city_kml: decimal(city), road_kml: decimal(road), initial_km: km!, group_id: group || null });
    onSaved?.(id);
  }, ["home"], onClose);
  const remove = useAction(() => deleteCar(car!.id), ["home"], onClose);
  const number = (text: string) => text.trim() === "" || decimal(text) !== null;
  const valid = name.trim() !== "" && km !== null && number(tank) && number(city) && number(road) && (year === "" || /^(19|20)\d\d$/.test(year));

  const fill = () => {
    setName(EXAMPLE.name); setModel(EXAMPLE.model); setYear(EXAMPLE.year); setFuel(EXAMPLE.fuel);
    setTank(EXAMPLE.tank); setCity(EXAMPLE.city); setRoad(EXAMPLE.road); setKm(EXAMPLE.km);
  };

  return (
    <Sheet title={car ? "Dados do carro" : "Novo carro"} onClose={onClose}>
      <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); if (valid) save.run(); }}>
        {!car && <button type="button" className="btn soft" onClick={fill}>Preencher com Corsa Wind 1996</button>}
        <Field label="Como você chama o carro"><input value={name} maxLength={40} autoComplete="off" onChange={(e) => setName(e.target.value)} required /></Field>
        <Field label="Modelo"><input value={model} maxLength={60} autoComplete="off" onChange={(e) => setModel(e.target.value)} /></Field>
        <div className="two">
          <Field label="Ano"><input inputMode="numeric" value={year} maxLength={4} onChange={(e) => setYear(e.target.value.replace(/\D/g, ""))} /></Field>
          <Field label="Combustível">
            <select value={fuel} onChange={(e) => setFuel(e.target.value as CarFuel)}>
              {(Object.keys(FUEL_LABEL) as CarFuel[]).map((f) => <option key={f} value={f}>{FUEL_LABEL[f]}</option>)}
            </select>
          </Field>
        </div>
        <Field label={car ? "Quilometragem inicial" : "Quilometragem hoje, pode ser aproximada"}>
          <input className="num" inputMode="numeric" value={thousands(km)} onChange={(e) => setKm(intFromTyping(e.target.value))} required />
        </Field>
        {car && <p className="small muted">Só vale até o primeiro registro com quilometragem. Depois, o app segue o hodômetro que você anota.</p>}
        <Field label="Tanque, em litros"><input inputMode="decimal" value={tank} onChange={(e) => setTank(e.target.value)} /></Field>
        <div className="two">
          <Field label="km/l de fábrica, cidade"><input inputMode="decimal" value={city} onChange={(e) => setCity(e.target.value)} /></Field>
          <Field label="km/l na estrada"><input inputMode="decimal" value={road} onChange={(e) => setRoad(e.target.value)} /></Field>
        </div>
        {groups.length > 0 && (
          <>
            <Field label="Quem usa este carro">
              <select value={group} onChange={(e) => setGroup(e.target.value)}>
                <option value="">Só eu</option>
                {groups.map((g) => <option key={g.id} value={g.id}>Grupo {g.name}</option>)}
              </select>
            </Field>
            {group && <p className="small muted">Todos do grupo veem o histórico, as viagens e onde o carro está estacionado, e podem registrar.</p>}
          </>
        )}
        <button className="btn block" disabled={!valid || save.busy}>Salvar</button>
        {car && <ConfirmButton label="Apagar carro" disabled={remove.busy} onConfirm={() => remove.run()}
          confirm={`Todo o histórico de ${car.name} será apagado para sempre. Os gastos já lançados no Nossas Contas continuam lá.`} />}
      </form>
    </Sheet>
  );
}
