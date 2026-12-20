# Quant Lab

Options pricing, strategy payoffs, backtesting and delta hedging, all in the browser. Plain JavaScript modules with no build step and no dependencies; `public/` is the static site.

**For learning and research, not investment advice.** The simulated market is made up, and a backtest is not a forecast.

## The four pages

### Pricer
One option priced three ways, side by side:
- **Black–Scholes–Merton** with a continuous dividend yield, and all the Greeks: delta, gamma, vega, theta, rho, vanna and volga. The page shows them per share, per vol point, per calendar day and per 1% of rate.
- **Cox–Ross–Rubinstein binomial tree** for European and American exercise. For American options the page shows the early-exercise premium. Delta, gamma and theta come off the first nodes of the tree; vega and rho come from re-pricing the tree with small bumps.
- **Monte Carlo** with antithetic variates, a standard error and a 95% interval.
- **Implied volatility** from a market price. It uses Newton's method on vega inside a bisection bracket, starting from the Brenner–Subrahmanyam guess, and checks the no-arbitrage bounds first.
- **Value and Greeks across spot prices**: today, halfway to expiry and at expiry.
- **Path-dependent options by simulation**:
  - **Arithmetic Asian:** uses the closed-form discrete geometric Asian as a control variate, which cuts the error 20–80×.
  - **Barriers:** up/down, in/out, watched daily. The same paths price knock-in, knock-out and the plain option, so in + out = plain exactly.
- **Tree convergence**: the tree's price for 1–150 steps against Black–Scholes.

### Strategies
Build a position leg by leg from calls, puts and stock, or load a ready-made one:
- long call or put
- covered call, protective put, collar
- bull call and bear put spreads
- long straddle, short strangle
- iron condor, call butterfly, calendar spread

The page shows:
- profit or loss by stock price at the first expiry, today, and on any day in between, with a volatility shift
- net debit or credit, and the most it can make and lose (unlimited tails are detected from the slope)
- breakevens, found by bisection
- the risk-neutral chance of profit
- position Greeks in money

Legs that expire later are valued with Black–Scholes at the first expiry, so calendars work.

### Backtest
Trading rules over a daily price series:

| Rule | Idea |
|---|---|
| Moving-average crossover | Trend: long while the fast average is above the slow |
| Time-series momentum | Long when the return over the lookback (skipping the last few days) is positive |
| Channel breakout | Turtle-style: buy an N-day high, sell an M-day low |
| RSI mean reversion | Buy oversold, sell overbought (Wilder's RSI) |
| Bollinger band reversion | Buy k standard deviations below the average, sell back at the average |
| Buy and hold | The benchmark |

- **No look-ahead.** The signal is worked out from closes up to day *t*, the trade happens at that close, and the position earns day *t+1*'s return. A test changes every price after a cut-off and checks that no earlier position moves.
- **Costs and cash.** Each change in position pays a cost in basis points. Uninvested cash earns the risk-free rate, and so does short-sale cash; leverage pays it. There is optional short selling and **volatility targeting**, which scales the position to a target volatility using trailing realized volatility, with a leverage cap.
- **Metrics** against buy and hold:
  - CAGR, volatility, Sharpe and Sortino (over the cash rate), Calmar
  - worst drawdown with its dates and recovery, longest drawdown
  - skew and excess kurtosis, best and worst day
  - time in the market, turnover
  - round-trip trades with win rate, profit factor and average length
  - beta, alpha and correlation
  - the **probabilistic Sharpe ratio** (Bailey & López de Prado, 2012)
- **Charts and tables**: equity (log or linear), drawdowns, price with indicator lines and shaded time in the market, monthly returns, and a trade list.
- **Is it skill or luck?** A parameter sweep backtests every pair on a grid, all from the same start date, and splits the data into in-sample and out-of-sample. It picks the best in-sample pair (as a researcher would) and reports:
  - how that pair did out of sample
  - the Sharpe that luck alone would give from that many tries (the expected maximum of N Sharpe ratios)
  - the **deflated Sharpe ratio** (Bailey & López de Prado, 2014)

  A heatmap shows the whole grid; pick a square to use that pair.

**Data:**
- A seeded two-regime simulated market: a calm bull and a volatile bear, with Markov switching. It is always labelled as simulated.
- Or your own price file. It reads Yahoo Finance and Nasdaq.com downloads, Stooq, or any CSV with a date and a close column. It prefers Adj Close, handles US and day-first dates, Unix timestamps, `$` and thousands separators, and semicolons with decimal commas. It sorts oldest first and works out from the date spacing whether the data is daily, weekly, monthly or crypto (every day). Files are read on the device and never uploaded.

### Hedging
Sell or buy an option at an implied volatility, simulate the stock at a realized volatility (and any real-world drift), and rebalance the delta hedge daily, weekly or monthly. The page shows:
- the distribution of hedged profit or loss over thousands of paths
- the theory figure: price at implied − price at realized
- the Derman–Kamal rule of thumb for the hedging-error spread: √(π/4) × vega × σ ÷ √(rebalances)
- a table of spread against rebalancing frequency

Hedging with the realized-vol delta locks in the theory figure. Hedging with the implied-vol delta makes it on average, but path by path, because profit is earned where gamma is.

## Checked against
`npm test` (Node 20 or newer, no install) runs 41 tests, including:
- Black–Scholes: 10.4506 / 5.5735 for the standard at-the-money case, Hull's S 42, K 40, six-month example (4.76 / 0.81), and every Greek against textbook values and finite differences, calls and puts, with dividends.
- Implied volatility recovers 0.05–1.5 across strikes from deep in to deep out of the money. Put–call parity holds to 1e-12.
- Hull's five-month American put (S 50, K 50, σ 40%): 4.49 with 5 steps, 4.283 with 500. American calls without dividends equal European ones; with a high dividend yield they're worth more.
- Monte Carlo agrees with Black–Scholes within 4 standard errors. Antithetic variates and the control variate both cut the error. Barrier in + out = plain, and the geometric Asian with one fixing is the European formula.
- Strategy maths: long call breakeven = K + premium; iron condor max profit = credit and max loss = wing width − credit; unlimited tails; chance of profit matches the closed form.
- Backtester: no look-ahead, timing, costs, cash interest, volatility targeting landing near its target, drawdown and recovery dates, PSR and deflated-Sharpe behaviour, and the sweep.
- Delta hedging: fair volatility gives zero average profit, the hedging spread is close to the rule of thumb, an implied–realized gap shows up as profit, and less frequent hedging leaves more risk.
- CSV reading for the common download formats, and the saved-data cleaner.

## Running it
```bash
cd quant-lab && npm test
```
```bash
cd quant-lab && npm run serve
```
`npm run serve` serves http://localhost:8080 (ES modules don't load from `file://`). Without the site around it, the page's install script (`../../hub/js/install.js`) 404s harmlessly. `cd hub && npm run serve` serves the whole site, so the page is at http://localhost:8080/quant-lab/public/.

## Files
- `public/js/math.js`: normal CDF (Hart/West, double precision) and inverse (Acklam with a Halley step), a seeded generator (mulberry32 + Box–Muller), and statistics.
- `public/js/bs.js`, `binomial.js`, `montecarlo.js`: the pricers.
- `public/js/strategy.js`: multi-leg positions.
- `public/js/backtest.js`: indicators, rules, the engine, metrics, the sweep, PSR and deflated Sharpe.
- `public/js/data.js`: the simulated market and the CSV reader.
- `public/js/hedge.js`: the hedging simulator.
- `public/js/chart.js`: SVG line charts (crosshair tooltip, arrow-key stepping, log scale, end labels), a histogram, the heatmap and the "Show the numbers" tables.
- `public/js/view-*.js`: the four pages. `app.js` routes between them; `store.js` saves inputs under `quant-lab:v1`, which the home page's Backup and Sync include.

## Limits
- Volatility is flat (no smile or term structure); rates and dividend yields are continuous and constant.
- American Greeks on the Strategies page use Black–Scholes.
- Backtests trade one series at the close with a flat cost. There is no slippage model, borrow fee, position limit, or survivorship and dividend handling beyond what an adjusted-close column already includes.
- The sweep's deflated Sharpe counts only the grid's pairs as trials. Ideas you tried before opening the page count too.
