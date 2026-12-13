const paths = {
  plus: "M5 12h14M12 5v14",
  key: "M14 14a6 6 0 1 0-4-4l-7.5 7.5v4h4v-3h3v-3h3L14 14ZM16.5 7.5h.01",
  close: "m6 6 12 12M6 18 18 6",
  send: "M12 20V4m-7 7 7-7 7 7",
  eye: "M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  hidden: "M3 3l18 18M9 5.4a11 11 0 0 1 3-.4c7 0 10 7 10 7s-.9 2-2.8 3.8M5.2 7.2A17 17 0 0 0 2 12s3 7 10 7c1.8 0 3.4-.5 4.7-1.2M10 10a3 3 0 0 0 4 4",
  speaker: "M3 9v6h4l5 4V5L7 9H3Zm13-1a6 6 0 0 1 0 8m2.8-11a10 10 0 0 1 0 14",
  down: "m6 9 6 6 6-6",
};

type IconName = keyof typeof paths | "wave" | "stop";

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.75 * 24 / size} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {name === "stop" ? (
        <rect width="24" height="24" rx="5" fill="currentColor" stroke="none" />
      ) : name === "wave" ? (
        <g className="waves">
          <path d="M3 10v4M21 10v4" />
          <path d="M7.5 6v12M16.5 6v12" />
          <path d="M12 3v18" />
        </g>
      ) : <path d={paths[name]} />}
    </svg>
  );
}
