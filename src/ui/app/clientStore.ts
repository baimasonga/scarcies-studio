// The client book and the shop's rates, kept in the webview's local storage on
// this computer (WebView2 keeps it in the app's data folder), like the user
// library and workshop blocks. Clients > Back up the client book writes a file.

import { ClientBook, EMPTY_BOOK, parseBook, serializeBook } from '../../core/clients';
import { DEFAULT_RATES, ShopRates } from '../../core/quote';
import { appStore } from '../../storage/store';

const BOOK_KEY = 'scarcies-studio.clients.v1';
const RATES_KEY = 'scarcies-studio.rates.v1';

export function loadBook(): ClientBook {
  try {
    const text = appStore().get(BOOK_KEY);
    if (text) return parseBook(text);
  } catch {
    /* unreadable: start empty */
  }
  return { ...EMPTY_BOOK, clients: [] };
}

/** Returns an error message if the book could not be stored. */
export function storeBook(book: ClientBook): string | null {
  try {
    appStore().set(BOOK_KEY, serializeBook(book));
    return null;
  } catch (e) {
    return `The client book could not be saved on this computer (${(e as Error).name}). Back it up to a file now from the Clients menu.`;
  }
}

export function loadRates(): ShopRates {
  try {
    const raw = JSON.parse(appStore().get(RATES_KEY) ?? 'null');
    if (raw && typeof raw === 'object') return { ...DEFAULT_RATES, ...raw };
  } catch {
    /* unreadable: defaults */
  }
  return { ...DEFAULT_RATES };
}

export function storeRates(r: ShopRates) {
  try {
    appStore().set(RATES_KEY, JSON.stringify(r));
  } catch {
    /* rates are a convenience; a failed save only loses the defaults */
  }
}
