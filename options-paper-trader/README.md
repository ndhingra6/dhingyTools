# Options Paper Trader

Log pretend options trades and track profit and loss against real (delayed) market prices. Practice only: no broker, no real money.

This is the dhingyTools copy of the tool. Open it from the dhingyTools home page, or at `options-paper-trader/public/`.

## Prices

- For real prices, get a free API token from [MarketData.app](https://www.marketdata.app/) and paste it in **Settings**.
- The token is stored only in your browser's local storage, under its own key (`options-paper-trader:token`). It is never written into this tool's exports, the home page's Backup or cloud sync, or this repo.
- MarketData.app's free plan gives 100 requests a day of **delayed** prices, and allows browser use for personal, private apps only. Use your own token for your own use, and never put a token in the code.
- Without a token the app still works: type marks by hand.

## Tests

```
cd options-paper-trader && npm test
```
