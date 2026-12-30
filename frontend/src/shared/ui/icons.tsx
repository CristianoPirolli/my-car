const icon = (path: string) => () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={path} />
  </svg>
);
export const GaugeIcon = icon("M4 18a9 9 0 1 1 16 0M12 14l4-5M12 14h.01");
export const ListIcon = icon("M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01");
export const WrenchIcon = icon("M14.5 6.5a4 4 0 0 1 5-1l-2.7 2.7 1 2 2-.2L21 9a4 4 0 0 1-5.6 3.4L8 20a2 2 0 0 1-3-3l7.6-7.4a4 4 0 0 1 1.9-3.1z");
export const RouteIcon = icon("M6 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 19h7a4 4 0 0 0 0-8H9a3 3 0 0 1 0-6h7");
export const ChartIcon = icon("M4 20h16M7 16v-5M12 16V5M17 16V9");
export const CogIcon = icon("M4 7h10M18 7h2M4 17h2M10 17h10M16 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z");
export const FuelIcon = icon("M5 21V5a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v16M3 21h13M5 11h9M14 8l3 2v7a1.5 1.5 0 0 0 3 0V9l-3-3");
export const CoinIcon = icon("M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15 9c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2.2 0 3 6 1.6 6 4.6 0 1.4-1.3 2.2-3 2.2-1.4 0-2.6-.5-3-1.5M12 6v12");
export const DropIcon = icon("M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11zM9 14a3 3 0 0 0 3 3");
export const PinIcon = icon("M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z");
export const CheckIcon = icon("M5 12.5l4.5 4.5L19 7.5");
export const CloseIcon = icon("M6 6l12 12M18 6L6 18");
