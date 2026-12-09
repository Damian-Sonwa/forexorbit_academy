/**
 * Where a trading site runs a price ticker, the academy runs its glossary: the words a beginner
 * meets first, each with a one-line definition. No prices, so nothing to mistake for market data.
 * It scrolls slowly and pauses on hover; under reduced motion it stands still and scrolls by hand.
 */

import { GLOSSARY } from './glossary';

export default function GlossaryTicker() {
  const items = (hidden: boolean) =>
    GLOSSARY.map(([term, meaning]) => (
      <li key={`${hidden ? 'b' : 'a'}-${term}`} className="lx-ticker-item" aria-hidden={hidden || undefined}>
        <b>{term.toUpperCase()}</b>
        <span>{meaning}</span>
      </li>
    ));
  return (
    <section className="lx-ticker" aria-label="Forex glossary">
      <ul className="lx-ticker-track lx-marquee pl-6">
        {items(false)}
        {items(true)}
      </ul>
    </section>
  );
}
