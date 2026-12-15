// share.html: reads the list packed into the link (after "#") and shows it.
// Nothing is fetched or saved; the page is built from the link alone.
import { decodeSale } from './sharecode.js';
import { renderSale, SALE_CSS, esc } from './salepage.js';

const style = document.createElement('style');
style.textContent = SALE_CSS;
document.head.append(style);

async function show() {
  const code = location.hash.slice(1);
  try {
    const data = await decodeSale(code);
    document.title = data.t;
    document.body.innerHTML = renderSale(data, { footer: 'Made with <a href="./">Marketplace Pricer</a>' });
  } catch {
    document.title = 'Link not complete';
    document.body.innerHTML = `<main class="wrap"><header class="hero"><h1>This link isn’t complete</h1>
<p class="note">${esc('The list of items is stored inside the link itself, and part of it is missing. Ask the seller to send the link again, or copy the whole link this time.')}</p></header></main>`;
  }
}
addEventListener('hashchange', show);
show();
