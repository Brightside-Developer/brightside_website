'use client';

import React from 'react';
import RevealOnScroll from '@/components/RevealOnScroll';

const EMAIL = 'brightsidefinancefoundation@gmail.com';

const DATES = [
  ['Start', 'Monday, February 1, 2027, 9:30 AM Eastern (8:30 AM Central)'],
  ['End', 'Monday, March 15, 2027, 4:00 PM Eastern (3:00 PM Central)'],
  ['Results', "Final after the 10:00 PM Central price check on March 15 and Brightside's review of the winning teams"],
];

const PRIZES = [
  ['1st', '$2,000'], ['2nd', '$1,000'], ['3rd', '$600'], ['4th', '$400'], ['5th', '$300'],
  ['6th', '$200'], ['7th', '$150'], ['8th', '$135'], ['9th', '$115'], ['10th', '$100'],
];

// Keep this text the same as the official rules document. The limits themselves are enforced by the
// database (competitions.min_price and min_market_cap).
export default function CompetitionRules() {
  return (
    <div className="min-h-screen bg-warm-white dark:bg-[#1a1f1a]">
      <div className="bg-primary dark:bg-[#1c2a1c] pt-32 pb-20 px-6">
        <div className="max-w-3xl mx-auto text-center">
          <span className="font-mono text-[10px] tracking-[0.2em] uppercase text-mint/80 block mb-4">Official Rules</span>
          <h1 className="font-serif text-4xl md:text-5xl font-black text-cream mb-4">Stock Market Competition</h1>
          <p className="text-cream/70 text-sm font-mono">February 1 to March 15, 2027</p>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-6 py-16">
        <Section title="Overview">
          <p>Teams manage a virtual $100,000 portfolio using real stock prices. The teams with the highest portfolio values at the end win cash prizes. No real money is invested.</p>
        </Section>

        <Section title="Key dates">
          <dl className="rounded-2xl border border-primary/10 dark:border-mint/10 bg-white dark:bg-[#242924] divide-y divide-primary/8 dark:divide-mint/8">
            {DATES.map(([label, text]) => (
              <div key={label} className="px-5 py-3 sm:flex gap-4">
                <dt className="font-semibold text-primary dark:text-mint w-24 shrink-0">{label}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section title="1. Who can enter">
          <ul>
            <li>You must be 13 to 21 years old on February 1, 2027.</li>
            <li>You must live in the United States.</li>
            <li>If you are under 18, or under the age of adulthood where you live, a parent or guardian must give permission.</li>
          </ul>
        </Section>

        <Section title="2. Teams and sign-up">
          <ul>
            <li>Teams have 1 or 2 people. Teammates share one portfolio, and either one can trade.</li>
            <li>Each person may join only one team.</li>
            <li>Every member needs a Brightside Finance account with a confirmed email. It must be the same email given on the sign-up form.</li>
            <li>There is no sign-up deadline, but the end date is the same for everyone. Teams that join late also start with $100,000.</li>
            <li>Team names must be 40 characters or fewer and appropriate for all ages.</li>
          </ul>
        </Section>

        <Section title="3. Your portfolio">
          <ul>
            <li>Every team starts with $100,000 in virtual cash.</li>
            <li>Portfolios cannot be reset.</li>
            <li>Portfolio value is your cash plus the stocks you own, minus the cost of buying back any stocks you have shorted.</li>
          </ul>
        </Section>

        <Section title="4. Stocks you can trade">
          <ul>
            <li>You can trade Nasdaq-listed company stocks and S&amp;P 500 stocks that are available in the simulator.</li>
            <li>To open or add to a position, the stock must be priced at $2 or more, and the company must have a market cap of $30 million or more.</li>
            <li>If a stock you hold falls below either limit, you may keep it or close it, but you cannot add to it.</li>
            <li>Trades are in whole shares.</li>
          </ul>
        </Section>

        <Section title="5. Placing orders">
          <ul>
            <li>The market is normally open 9:30 AM to 4:00 PM Eastern, Monday to Friday, except market holidays and early closes.</li>
            <li>When the market is open, orders fill right away at the price shown in the simulator. This price may be delayed by several minutes and is provisional until the nightly price check.</li>
            <li>When the market is closed, orders wait and fill at the next opening price. You can cancel a waiting order until the market opens.</li>
            <li>If a stock does not trade at the open, your waiting order fills at its first price that day. If it does not trade all day, the order is cancelled.</li>
            <li>A waiting order is rejected if your team cannot afford it when it fills.</li>
            <li>Trading may pause if our stock prices stop updating.</li>
          </ul>
        </Section>

        <Section title="6. Short selling">
          <ul>
            <li>Shorting means selling borrowed shares and buying them back later. You make money if the price falls and lose money if it rises.</li>
            <li>You cannot trade with borrowed money. When you open a position, the total value of the stocks you own plus the stocks you have shorted cannot be more than your portfolio value.</li>
            <li>Example: if your portfolio is worth $100,000 and you own $60,000 of stock, you can open up to $40,000 more in stocks or shorts.</li>
            <li>If your shorts become worth more than your whole portfolio, all of your shorts are closed automatically.</li>
          </ul>
        </Section>

        <Section title="7. Nightly price check">
          <ul>
            <li>At 10:00 PM Central on each trading day, Brightside checks that day&apos;s trades against more accurate market prices.</li>
            <li>Each trade is repriced using the market price for the minute it was placed. If the stock did not trade in that minute, we use the last price before it.</li>
            <li>Orders that filled at the market open use the official opening price.</li>
            <li>Your number of shares stays the same. Your cash, portfolio value and rank may change.</li>
            <li>If a new price puts your team over its trading limit, the trade stays, but you can only close positions until you are back within the limit.</li>
            <li>If accurate prices are not available that night, we will update them as soon as we can.</li>
          </ul>
        </Section>

        <Section title="8. Dividends, splits, mergers and delistings">
          <ul>
            <li>Dividends: paid in cash to teams that own the stock before its ex-dividend date. Teams that are short the stock pay the dividend.</li>
            <li>Stock splits: your shares are adjusted to match the split.</li>
            <li>Reverse splits: trading in the stock pauses for that day, and shares are adjusted after the market closes. Any partial share is paid in cash.</li>
            <li>Mergers: your shares convert into shares of the new company at the ratio set by the deal. Any cash part of the deal is paid in cash.</li>
            <li>Delistings: your position is closed at the last known price.</li>
          </ul>
        </Section>

        <Section title="9. Leaderboard and privacy">
          <ul>
            <li>The leaderboard shows each team&apos;s name, portfolio value and rank.</li>
            <li>It updates about once a minute and is provisional until the nightly price check.</li>
            <li>Other teams cannot see your holdings or trades.</li>
          </ul>
        </Section>

        <Section title="10. How to win">
          <ul>
            <li>Teams are ranked by portfolio value at the market close on March 15, 2027, after the final price check.</li>
            <li>If teams tie, the higher win rate ranks first. Win rate is the share of a team&apos;s closed trades that made money.</li>
            <li>If they are still tied, the team with more winning trades ranks first.</li>
            <li>If they are still tied, the teams split the combined prizes for their places.</li>
          </ul>
        </Section>

        <Section title="11. Prizes">
          <p>The top 10 teams share $5,000 (US dollars):</p>
          <ol className="grid grid-cols-2 sm:grid-cols-5 gap-3 list-none p-0">
            {PRIZES.map(([place, prize]) => (
              <li key={place} className="rounded-2xl border border-primary/10 dark:border-mint/10 bg-white dark:bg-[#242924] px-4 py-3 text-center">
                <span className="block text-xs text-[#6b7280] dark:text-[#8fa887]">{place}</span>
                <span className="block font-bold text-lg text-primary dark:text-[#e8f0e0]">{prize}</span>
              </li>
            ))}
          </ol>
          <ul>
            <li>Prizes are per team. Teams of two split their prize equally.</li>
            <li>Winners must confirm their identity, age and eligibility. Winners who are minors also need a parent or guardian to complete the prize paperwork.</li>
            <li>Winners are contacted by email and must reply within 14 days, or the prize may go to the next team.</li>
            <li>Winners are responsible for any taxes.</li>
            <li>Prizes can be paid only where the law allows.</li>
          </ul>
        </Section>

        <Section title="12. Fair play">
          <p>The following are not allowed:</p>
          <ul>
            <li>Joining more than one team or using more than one account</li>
            <li>Fake accounts or false sign-up information</li>
            <li>Bots, scripts or any automated trading</li>
            <li>Using errors or bugs in the simulator to gain an advantage</li>
            <li>Manipulating prices, trades or the leaderboard</li>
          </ul>
          <p>If you find a bug, report it to us. Brightside Finance may investigate and disqualify any team that breaks these rules. Disqualified teams cannot win prizes. Brightside&apos;s decisions are final.</p>
        </Section>

        <Section title="13. If we make a mistake">
          <p>If a price error, outage or other mistake on our side affects trades, Brightside will correct those trades and recalculate the leaderboard. We aim to do this by the end of the same day.</p>
          <p>If a mistake in the game benefits your team, you must email <a href={`mailto:${EMAIL}`} className="hover:underline break-words">{EMAIL}</a> about it. Teams that do not report it risk disqualification.</p>
        </Section>

        <Section title="14. Other terms">
          <ul>
            <li>This competition is for education only. Nothing in it is financial advice.</li>
            <li>Brightside Finance may change these rules, or pause, extend or cancel the competition if needed. We will announce any changes on our website.</li>
            <li>By entering, you agree to these rules.</li>
          </ul>
        </Section>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <RevealOnScroll>
      <section className="mb-10">
        <h2 className="font-serif text-2xl font-bold text-primary dark:text-[#e8f0e0] mb-4 pb-2 border-b border-primary/10 dark:border-mint/10">{title}</h2>
        <div className="space-y-3 text-[#374151] dark:text-[#c5d4bc] leading-relaxed text-[15px] [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5 [&_a]:text-primary-light [&_a]:dark:text-mint">
          {children}
        </div>
      </section>
    </RevealOnScroll>
  );
}
