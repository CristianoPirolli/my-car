import type { Car } from "@/modules/garage/types";
import { km, when } from "@/shared/format";
import { DropIcon } from "@/shared/ui/icons";
import { useEvents } from "./api";
import { changeTask, describeCheck, lastCheck, oilRate, oilStretches, oilVerdict, rateText } from "./oil";

export function OilCard({ car, onCheck }: { car: Car; onCheck: () => void }) {
  const events = useEvents(car.id).data;
  if (!events) return null;
  const last = lastCheck(events);
  const list = oilStretches(events, changeTask(car.tasks)).slice(-5);
  const rate = oilRate(list);
  const verdict = rate === null ? null : oilVerdict(rate, list);
  return (
    <section className="card">
      <h2>Nível do óleo</h2>
      {last && <p>{when(last.date)[0]!.toUpperCase() + when(last.date).slice(1)}, {km(last.km!)}: {describeCheck(last)}.</p>}
      {rate !== null && verdict && (
        <div><span className="small muted">Consumo de óleo</span><p className="oil-rate num">{rateText(rate)}</p><p className={`small state ${verdict.tone}`}>{verdict.text}</p></div>
      )}
      {rate === null && <p className="small muted">Confira a cada duas semanas e anote quanto completou. Depois de 500 km medidos, o app mostra quanto óleo o motor consome.</p>}
      <button type="button" className="btn soft" onClick={onCheck}><DropIcon />Registrar o nível</button>
    </section>
  );
}
