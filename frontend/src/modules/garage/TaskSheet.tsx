import { useState } from "react";
import { addMonthsToDate, intFromTyping, longDate, thousands } from "@/shared/format";
import { today } from "@/shared/month";
import { ConfirmButton, Field, Segments, Sheet, useAction } from "@/shared/ui";
import { deleteTask, saveTask, type TaskInput } from "./api";
import { describe, interval, lastTime, nextTime } from "./tasks";
import type { Task } from "./types";

export function TaskSheet({ task, carId, onClose, onDone }: { task: Task; carId: string; onClose: () => void; onDone: () => void }) {
  const [editing, setEditing] = useState(task.kind === "document" && !task.due_date);
  const renewed = task.due_date && task.every_months ? addMonthsToDate(task.due_date, task.every_months) : null;
  const renew = useAction(() => saveTask({ ...task, car_id: carId, due_date: renewed }), ["home"], onClose);
  if (editing) return <TaskForm task={task} carId={carId} kind={task.kind} onClose={onClose} />;
  return (
    <Sheet title={task.name} onClose={onClose}>
      <p className={`state ${task.status}`}>{describe(task)}</p>
      <dl className="facts">
        {task.kind === "maintenance" && <><dt>Última vez</dt><dd>{lastTime(task)}</dd><dt>Próxima</dt><dd>{nextTime(task)}</dd></>}
        {task.kind === "document" && <><dt>Vencimento</dt><dd>{task.due_date ? longDate(task.due_date) : "não informado"}</dd></>}
        <dt>Prazo</dt><dd>{interval(task)}</dd>
      </dl>
      {task.hint && <p className="hint">{task.hint}</p>}
      {task.kind === "maintenance"
        ? <button type="button" className="btn block" onClick={onDone}>Registrar que fiz</button>
        : renewed && <button type="button" className="btn block" disabled={renew.busy} onClick={() => renew.run()}>Renovei, próximo em {longDate(renewed)}</button>}
      <button type="button" className="btn soft block" onClick={() => setEditing(true)}>Ajustar prazo ou última vez</button>
    </Sheet>
  );
}

export function TaskForm({ task, carId, kind: initialKind, onClose }: { task?: Task; carId: string; kind: Task["kind"]; onClose: () => void }) {
  const [kind, setKind] = useState(initialKind);
  const [name, setName] = useState(task?.name ?? "");
  const [everyKm, setEveryKm] = useState(task?.every_km ?? null);
  const [months, setMonths] = useState(task?.every_months ?? null);
  const [due, setDue] = useState(task?.due_date ?? "");
  const [lastKm, setLastKm] = useState(task?.last_km ?? null);
  const [lastDate, setLastDate] = useState(task?.last_date ?? "");
  const input: TaskInput = { id: task?.id, car_id: carId, kind, name, every_km: kind === "maintenance" ? everyKm : null, every_months: months,
    due_date: kind === "document" ? due || null : null, last_km: kind === "maintenance" ? lastKm : null, last_date: kind === "maintenance" ? lastDate || null : null };
  const save = useAction(() => saveTask(input), ["home"], onClose);
  const remove = useAction(() => deleteTask(task!.id), ["home", "events"], onClose);
  const valid = name.trim() !== "" && (kind === "document" || everyKm !== null || months !== null) && (everyKm === null || everyKm >= 100)
    && (months === null || (months >= 1 && months <= 240));
  return (
    <Sheet title={task ? `Ajustar ${task.kind === "document" ? "documento" : "cuidado"}` : "Novo item"} onClose={onClose}>
      <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); if (valid) save.run(); }}>
        {!task && <Segments label="Tipo" value={kind} onChange={setKind} options={[{ value: "maintenance", label: "Manutenção" }, { value: "document", label: "Documento" }]} />}
        <Field label="Nome"><input value={name} maxLength={60} autoComplete="off" onChange={(e) => setName(e.target.value)} required /></Field>
        {kind === "document" && <Field label="Vencimento"><input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>}
        <div className={kind === "maintenance" ? "two" : "stack"}>
          {kind === "maintenance" && <Field label="A cada quantos km"><input className="num" inputMode="numeric" value={thousands(everyKm)} onChange={(e) => setEveryKm(intFromTyping(e.target.value))} /></Field>}
          <Field label={kind === "maintenance" ? "Ou quantos meses" : "Renova a cada quantos meses"}><input className="num" inputMode="numeric" value={months ?? ""} onChange={(e) => setMonths(intFromTyping(e.target.value))} /></Field>
        </div>
        {kind === "maintenance" && (
          <>
            <p className="small muted">Vale o que chegar primeiro. O prazo do manual do carro tem prioridade sobre a sugestão do app.</p>
            <h2>Última vez, antes do app</h2>
            <div className="two">
              <Field label="Quando"><input type="date" max={today()} value={lastDate} onChange={(e) => setLastDate(e.target.value)} /></Field>
              <Field label="Com quantos km"><input className="num" inputMode="numeric" value={thousands(lastKm)} onChange={(e) => setLastKm(intFromTyping(e.target.value))} /></Field>
            </div>
          </>
        )}
        <button className="btn block" disabled={!valid || save.busy}>Salvar</button>
        {task && <ConfirmButton label="Apagar item" disabled={remove.busy} onConfirm={() => remove.run()}
          confirm={`O app deixa de acompanhar ${task.name}. Os registros do histórico continuam.`} />}
      </form>
    </Sheet>
  );
}
