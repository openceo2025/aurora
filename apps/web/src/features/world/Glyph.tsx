const paths = {
  compass: "M12 2 9.6 9.6 2 12l7.6 2.4L12 22l2.4-7.6L22 12l-7.6-2.4Z M12 5v7h7 M12 19v-7H5",
  coin: "M19.8 12a7.8 8.8 0 1 1-15.6 0 7.8 8.8 0 1 1 15.6 0Z M12 6.8l3.3 5.2-3.3 5.2L8.7 12Z",
  map: "m2.5 6 6-2.5 7 2.5 6-2.5V18l-6 2.5-7-2.5-6 2.5Z M8.5 4v14 M15.5 6v14",
  book: "M12 6Q8 2 2.5 4.5V18q5.5-2.5 9.5 1 4-3.5 9.5-1V4.5Q16 2 12 6Zm0 0v13",
  office: "m2 10 10-7 10 7 M5 9v11h14V9 M9 20v-7h6v7",
  pin: "M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0Z M14 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z",
  gear: "M3 6h18M3 12h18M3 18h18 M8 4v4m8 2v4m-7 2v4",
  people: "M15 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0ZM4 20v-2a7.5 7.5 0 0 1 15 0v2Z",
  plot: "m2 13 10-6 10 6-10 6Zm10-9v8m-3-5 3-3 3 3",
  close: "m6 6 12 12M18 6 6 18",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  arrow: "m9 5 7 7-7 7",
  back: "m15 5-7 7 7 7",
  quill: "m4 20 12-12M6 17q0-10 8-13 3-1 7-1-1 5-3 9-3 5-12 5Z",
  anchor: "M12 8v13M9 6a3 3 0 1 1 6 0 3 3 0 1 1-6 0ZM3 14q1 7 9 7 8 0 9-7m-18 0 3 2m15-2-3 2",
  volume: "M4 9h4l5-4v14l-5-4H4Zm12-1q5 4 0 8 M19 5q8 7 0 14",
};
export type IconName = keyof typeof paths;
export function Glyph({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
