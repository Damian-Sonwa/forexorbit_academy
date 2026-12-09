/**
 * "Learn your way": the academy is for people teaching themselves, so this shows three moments of
 * self-paced learning, each tied to something the app really does (starting level from onboarding,
 * saved progress, the trade journal). Photos are CC0 illustrations (docs/assets/landing-photo-credits.md),
 * never presented as named students.
 */

const MOMENTS = [
  {
    src: '/images/learn/beginner-smiling.webp',
    alt: 'A smiling learner at her laptop',
    kicker: 'Start from zero',
    title: 'No experience needed',
    text: 'The first course begins with what a currency pair is. A short setup asks where you are starting and sets your level to match.',
  },
  {
    src: '/images/learn/self-paced-desk.webp',
    alt: 'A man studying at a laptop on a wooden desk by a window',
    kicker: 'Your pace',
    title: 'Fits around your day',
    text: 'Short lessons you can fit before work or after it. Your place is saved, so the next lesson is always the one waiting.',
  },
  {
    src: '/images/learn/learning-journal.webp',
    alt: 'A woman writing notes in a journal with a mug beside her',
    kicker: 'Write it down',
    title: 'Notes that stick',
    text: 'Keep a journal of every practice trade: the plan, the result, the lesson. Writing it down is how an idea becomes a habit.',
  },
];

export default function LearnYourWay() {
  return (
    <div className="grid gap-6 md:grid-cols-3">
      {MOMENTS.map((m) => (
        <article key={m.title} className="lx-card lx-reveal group overflow-hidden">
          <div className="overflow-hidden">
            <img
              src={m.src}
              alt={m.alt}
              width={800}
              height={533}
              loading="lazy"
              decoding="async"
              className="aspect-[3/2] h-auto w-full object-cover transition-transform duration-700 motion-safe:group-hover:scale-[1.04]"
            />
          </div>
          <div className="p-6">
            <p className="lx-kicker">{m.kicker}</p>
            <h3 className="lx-serif mt-2 text-xl leading-snug">{m.title}</h3>
            <p className="mt-2 text-[0.9375rem] leading-relaxed text-[var(--fo-text-muted)]">{m.text}</p>
          </div>
        </article>
      ))}
    </div>
  );
}
