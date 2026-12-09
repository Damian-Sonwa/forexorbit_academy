/**
 * A section header drawn as a chart level: the section's name, a dashed price line across the
 * page, and a price-tag flag with the level number (styles/landing.css, .lx-level). The page reads
 * top to bottom like a chart marked up by a trader.
 */

export default function Level({ n, label, id }: { n?: string; label: string; id?: string }) {
  return (
    <p className="lx-level" id={id}>
      <span>{label}</span>
      {n ? <span className="lx-level-tag" aria-hidden>L.{n}</span> : null}
    </p>
  );
}
