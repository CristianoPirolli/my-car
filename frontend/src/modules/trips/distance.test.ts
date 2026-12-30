import { describe, expect, it } from "vitest";
import { advance, meters, project, type Trip } from "./distance";

const empty: Trip = { id: "t", carId: "c", startedAt: 0, meters: 0, path: [], last: null, incomplete: false };
const STEP = 0.0001; // cerca de 11 m de latitude
const drive = (trip: Trip, steps: number, seconds = 1) => {
  for (let i = 0; i <= steps; i++) trip = advance(trip, { lat: -27 + i * STEP, lng: -51, accuracy: 5, at: i * seconds * 1000 });
  return trip;
};

describe("viagem", () => {
  it("mede um grau de latitude", () => expect(meters([0, 0], [1, 0])).toBeCloseTo(111_195, -1));
  it("soma o caminho", () => {
    const trip = drive(empty, 200);
    expect(trip.meters).toBeGreaterThan(2200);
    expect(trip.meters).toBeLessThan(2250);
    expect(trip.incomplete).toBe(false);
  });
  it("parado, não anda", () => {
    let trip = empty;
    for (let i = 0; i < 600; i++) trip = advance(trip, { lat: -27 + (i % 2) * 0.00005, lng: -51, accuracy: 8, at: i * 1000 });
    expect(trip.meters).toBe(0);
  });
  it("ignora leitura ruim e salto impossível", () => {
    let trip = advance(empty, { lat: -27, lng: -51, accuracy: 5, at: 0 });
    trip = advance(trip, { lat: -27.01, lng: -51, accuracy: 900, at: 1000 });
    trip = advance(trip, { lat: -28, lng: -51, accuracy: 5, at: 2000 });
    expect(trip.meters).toBe(0);
  });
  it("marca quando a tela ficou apagada andando", () => {
    let trip = advance(empty, { lat: -27, lng: -51, accuracy: 5, at: 0 });
    trip = advance(trip, { lat: -27.02, lng: -51, accuracy: 5, at: 180_000 });
    expect(trip.incomplete).toBe(true);
    expect(trip.meters).toBeGreaterThan(2000);
  });
  it("semáforo demorado não conta como falha", () => {
    let trip = advance(empty, { lat: -27, lng: -51, accuracy: 5, at: 0 });
    trip = advance(trip, { lat: -27 + STEP, lng: -51, accuracy: 5, at: 120_000 });
    expect(trip.incomplete).toBe(false);
  });
  it("viagem longa cabe no limite do banco", () => {
    const trip = drive(empty, 9000);
    expect(trip.path.length).toBeLessThanOrEqual(1501);
    expect(trip.meters).toBeGreaterThan(99_000);
  });
  it("desenha dentro do quadro", () => {
    const points = project([[0, 0], [1, 1]], 100, 60).split(" ").map((p) => p.split(",").map(Number));
    for (const [x, y] of points) { expect(x).toBeGreaterThanOrEqual(12); expect(x).toBeLessThanOrEqual(88); expect(y).toBeGreaterThanOrEqual(12); expect(y).toBeLessThanOrEqual(48); }
    expect(project([[1, 1]], 100, 60)).toBe("50.0,30.0");
  });
});
