/**
 * Forex risk disclosure (/risk-disclosure). General, plain-language risks of trading foreign
 * exchange and leveraged products, and the limits of the simulated practice desk.
 *
 * No regulator, licence or statistic is cited: ForexOrbit Academy holds no licence, and loss-rate
 * figures belong to specific brokers. NEEDS PROFESSIONAL REVIEW (implementation report, section 8).
 */
import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import { PageSeo } from '@/components/Seo';
import TrustLayout, { TrustSection } from '@/components/trust/TrustLayout';
import { POLICY_UPDATED } from '@/lib/site-identity';
import { breadcrumbLd } from '@/lib/seo';

export default function RiskDisclosure() {
  return (
    <>
      <PageSeo path="/risk-disclosure" jsonLd={[breadcrumbLd([['Home', '/'], ['Legal', '/legal'], ['Risk disclosure', '/risk-disclosure']])]} />
      <TrustLayout
        path="/risk-disclosure"
        kicker="Risk disclosure"
        title="Forex trading involves substantial risk"
        lede={<p>Read this before you trade real money, whatever you have learned or practised on ForexOrbit Academy.</p>}
        updated={POLICY_UPDATED.risk}
      >
        <div role="note" data-nosnippet className="!mb-8 flex gap-3 rounded-panel border border-amber-500/40 bg-amber-500/[0.07] p-5 text-sm leading-relaxed text-ink">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
          <p><strong>In short:</strong> trading forex and other leveraged products can lose you money quickly, including more than you expected. Only trade with money you can afford to lose. Nothing on ForexOrbit Academy guarantees a profit, and results on the practice desk are simulated.</p>
        </div>

        <TrustSection id="loss" title="1. You can lose money">
          <p>Currency prices move constantly and sometimes sharply. A trade can go against you at any time, and losses can be large. Many retail traders lose money. Past performance, of any strategy, trader or market, does not predict future results.</p>
        </TrustSection>

        <TrustSection id="leverage" title="2. Leverage multiplies losses as well as gains">
          <p>Forex is usually traded with leverage: a small deposit controls a much larger position. A small price move against you can wipe out your deposit, and depending on your broker and country you may lose more than you deposited.</p>
        </TrustSection>

        <TrustSection id="market" title="3. Market and execution risks">
          <ul>
            <li><strong>Gaps and volatility:</strong> prices can jump past your stop-loss, for example around news or over a weekend, so a stop-loss does not guarantee the size of a loss.</li>
            <li><strong>Liquidity:</strong> in fast or thin markets, spreads can widen and orders can fill at worse prices.</li>
            <li><strong>Costs:</strong> spreads, commissions and overnight financing reduce returns and add up over time.</li>
            <li><strong>Technology:</strong> internet, platform or broker outages can stop you managing a trade when it matters.</li>
          </ul>
        </TrustSection>

        <TrustSection id="brokers" title="4. Brokers, scams and your money">
          <p>ForexOrbit Academy is not a broker and never holds or trades your money. If you trade, you will do so through a broker you choose. Check that the broker holds authorisation from the financial regulator where you live, and be wary of anyone promising guaranteed returns, managing your account for you, or selling &ldquo;sure&rdquo; signals. Our free course on spotting forex scams covers the warning signs; see the <Link href="/courses">course catalogue</Link>.</p>
        </TrustSection>

        <TrustSection id="simulated" title="5. Practice results are simulated">
          <p>The ForexOrbit Academy practice desk uses virtual funds on a simulated market. Its results are hypothetical and <strong>do not represent real trading performance</strong>:</p>
          <ul>
            <li>no real money is at stake, so there is none of the pressure that affects real decisions;</li>
            <li>prices, fills, spreads and costs are simulated and differ from any real broker;</li>
            <li>success on the practice desk, in quizzes or in tasks does not mean you will make money trading.</li>
          </ul>
        </TrustSection>

        <TrustSection id="responsibility" title="6. Your decisions are your own">
          <p>ForexOrbit Academy teaches general principles. It does not know your finances or goals and does not give personal advice. Any decision to trade, and its result, is your own responsibility. If you are unsure, speak to an independent, properly authorised financial adviser. Read the <Link href="/disclaimer">educational disclaimer</Link> for more.</p>
        </TrustSection>
      </TrustLayout>
    </>
  );
}
