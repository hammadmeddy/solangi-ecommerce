/** Round profile picture, or the first letter of the name when there is none. */
export function Avatar({ name, at, userId, size = 40 }: { name: string; at?: number | null; userId?: string; size?: number }) {
  const box = "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--line)] bg-[var(--teal-soft)] font-display font-semibold text-[var(--teal)]";
  return (
    <span className={box} style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">
      {at ? (
        // eslint-disable-next-line @next/next/no-img-element -- private picture, not for the image optimiser
        <img src={`/api/account/avatar?v=${at}${userId ? `&user=${userId}` : ""}`} alt="" width={size} height={size} className="h-full w-full object-cover" />
      ) : (
        (Array.from(name.trim())[0] ?? "S").toUpperCase()
      )}
    </span>
  );
}
