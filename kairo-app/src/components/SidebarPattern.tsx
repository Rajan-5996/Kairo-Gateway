// Decorative triangles rising from the bottom of the main sidebar and fading out upwards.
const FADE = "linear-gradient(to top, black, transparent)";

export default function SidebarPattern() {
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-3/5 w-full text-white" style={{ maskImage: FADE }}>
      <defs>
        <pattern id="triangles" width="48" height="84" patternUnits="userSpaceOnUse">
          <path d="M0 0L24 42H0Z M48 42L24 84H48Z" fill="currentColor" fillOpacity="0.08" />
          <path d="M24 0L48 42H0Z" fill="currentColor" fillOpacity="0.14" />
          <path d="M0 0H48 M0 42H48 M0 0L48 84 M48 0L0 84" fill="none" stroke="currentColor" strokeOpacity="0.3" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#triangles)" />
    </svg>
  );
}
