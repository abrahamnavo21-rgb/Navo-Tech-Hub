// First guesses from the country in the browser's language setting. People can change both, and their last choice is remembered.
const EURO = 'AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK ME XK';
const MONEY = { USD: 'US EC SV PR LR ZW', GBP: 'GB', CAD: 'CA', AUD: 'AU', NZD: 'NZ', JPY: 'JP', CNY: 'CN', INR: 'IN', PKR: 'PK', BDT: 'BD', LKR: 'LK', NPR: 'NP', IDR: 'ID', MYR: 'MY', SGD: 'SG',
  THB: 'TH', VND: 'VN', PHP: 'PH', KRW: 'KR', HKD: 'HK', TWD: 'TW', AED: 'AE', SAR: 'SA', QAR: 'QA', KWD: 'KW', OMR: 'OM', BHD: 'BH', JOD: 'JO', ILS: 'IL', TRY: 'TR', EGP: 'EG', MAD: 'MA', DZD: 'DZ',
  TND: 'TN', NGN: 'NG', GHS: 'GH', KES: 'KE', UGX: 'UG', TZS: 'TZ', RWF: 'RW', ETB: 'ET', ZAR: 'ZA', ZMW: 'ZM', SLE: 'SL', GMD: 'GM', GNF: 'GN', XOF: 'BJ BF CI GW ML NE SN TG', XAF: 'CM CF TD CG GA GQ',
  CHF: 'CH LI', SEK: 'SE', NOK: 'NO', DKK: 'DK', PLN: 'PL', CZK: 'CZ', HUF: 'HU', RON: 'RO', RSD: 'RS', UAH: 'UA', RUB: 'RU', KZT: 'KZ', GEL: 'GE', MXN: 'MX', BRL: 'BR', ARS: 'AR', CLP: 'CL', COP: 'CO', PEN: 'PE' };

export const currencies = Intl.supportedValuesOf?.('currency') ?? ['EUR', ...Object.keys(MONEY)];

export function defaults() {
  try {
    const last = JSON.parse(localStorage.getItem('car-defaults'));
    if (last) return last;
  } catch { /* storage is blocked: guess instead */ }
  let country = '';
  try { country = new Intl.Locale(navigator.language).maximize().region; } catch { /* unknown language */ }
  const currency = EURO.split(' ').includes(country) ? 'EUR' : Object.keys(MONEY).find((k) => MONEY[k].split(' ').includes(country)) ?? 'USD';
  return { currency, unit: ['US', 'GB', 'LR'].includes(country) ? 'miles' : 'km' };
}

export function remember({ currency, unit }) {
  try { localStorage.setItem('car-defaults', JSON.stringify({ currency, unit })); } catch { /* storage is blocked */ }
}
