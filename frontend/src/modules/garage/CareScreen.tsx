import { useState } from "react";
import { OilCard } from "@/modules/events/OilCard";
import { byUrgency, describe } from "./tasks";
import { TaskForm, TaskSheet } from "./TaskSheet";
import type { Car, Task } from "./types";

export function TaskRow({ task, onClick }: { task: Task; onClick: () => void }) {
  return (
    <li>
      <button type="button" className="care" onClick={onClick}>
        <span className="cut">{task.name}</span>
        <span className={`small state ${task.status}`}>{describe(task)}</span>
        {task.progress !== null && task.kind === "maintenance" && task.status !== "unknown" && (
          <span className={`meter ${task.status}`} aria-hidden="true"><i style={{ width: `${Math.max(3, task.progress * 100)}%` }} /></span>
        )}
      </button>
    </li>
  );
}

export function CareScreen({ car, onService, onOil }: { car: Car; onService: (taskId: string) => void; onOil: () => void }) {
  const [open, setOpen] = useState<string | "new" | null>(null);
  const task = car.tasks.find((t) => t.id === open);
  const care = car.tasks.filter((t) => t.kind === "maintenance").sort(byUrgency);
  const known = care.filter((t) => t.status !== "unknown");
  const unknown = care.filter((t) => t.status === "unknown");
  const documents = car.tasks.filter((t) => t.kind === "document").sort(byUrgency);
  const list = (items: Task[]) => <ul className="lines">{items.map((t) => <TaskRow key={t.id} task={t} onClick={() => setOpen(t.id)} />)}</ul>;
  return (
    <div className="page">
      <OilCard car={car} onCheck={onOil} />
      {known.length > 0 && <section className="card"><h2>Acompanhando</h2>{list(known)}</section>}
      {unknown.length > 0 && (
        <section className="card">
          <h2>Falta saber a última vez</h2>
          <p className="small muted">Toque e informe quando foi feito, ou registre agora. Sem isso, o app não consegue avisar.</p>
          {list(unknown)}
        </section>
      )}
      <section className="card"><h2>Documentos</h2>{documents.length > 0 ? list(documents) : <p className="muted">Nenhum documento.</p>}</section>
      <button type="button" className="btn soft block" onClick={() => setOpen("new")}>Criar outro item</button>
      {open === "new" && <TaskForm carId={car.id} kind="maintenance" onClose={() => setOpen(null)} />}
      {task && <TaskSheet task={task} carId={car.id} onClose={() => setOpen(null)} onDone={() => { setOpen(null); onService(task.id); }} />}
    </div>
  );
}
