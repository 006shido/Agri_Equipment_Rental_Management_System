import { extractRequest, indiaDate } from './request.mjs';

export const machines = [
  { id: 'SD-01', type: 'seed drill', rate: 900, unit: 'acre' },
  { id: 'SD-02', type: 'seed drill', rate: 900, unit: 'acre' },
  { id: 'TR-01', type: 'tractor + rotavator', rate: 1000, unit: 'hour' },
  { id: 'CH-01', type: 'combine harvester', rate: 2000, unit: 'acre' },
];
export const defaultSettings = { name:'Dharti Agri Rentals', welcome:'नमस्ते! Dharti Agri Rentals में आपका स्वागत है।', menu:'मशीन चुनें: 1. Seed Drill, 2. Tractor + Rotavator, 3. Combine Harvester' };
export function getSettings(state) { return { ...defaultSettings, ...(state.settings || {}) }; }
export function freshState() {
  return { sessions: {}, bookings: [], messages: [], processed: {}, settings: { ...defaultSettings } };
}
const types = ['seed drill', 'tractor + rotavator', 'combine harvester'];

function validDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0,10) === s;
}
function parseDate(input) {
  const local = input.match(/^(\d{2})[ \/.-](\d{2})[ \/.-](\d{4})$/);
  const iso = local ? local[3] + '-' + local[2] + '-' + local[1] : input;
  return validDate(iso) ? iso : null;
}
export function checkAvailability(state, type, date) {
  const candidates = (state.equipment || machines).filter(m => m.type === type);
  const dateLabel = date.split('-').reverse().join(' ');
  const issues = [];
  for (const m of candidates) {
    if (m.status && m.status !== 'available') {
      issues.push({ kind:m.status === 'maintenance' ? 'maintenance' : 'unavailable', id:m.id, detail:m.issue || '' });
      continue;
    }
    const block = (state.blocks || []).find(b => b.machineId === m.id && b.date === date);
    if (block) { issues.push({ kind:'maintenance', id:m.id, detail:block.reason || '' }); continue; }
    const booked = state.bookings.some(b => b.machineId === m.id && b.date === date && b.status !== 'cancelled');
    if (booked) { issues.push({ kind:'date_conflict', id:m.id, detail:'' }); continue; }
    return { machine:m };
  }
  let message;
  if (!candidates.length) message = 'यह मशीन उपलब्ध नहीं है। दूसरी मशीन चुनें।';
  else if (issues.every(i => i.kind === 'date_conflict')) {
    message = 'तारीख ' + dateLabel + ' को ' + type + ' की सभी मशीनें पहले से बुक हैं। दूसरी तारीख भेजें।';
  } else {
    const reasons = issues.map(i => i.id + ' — ' +
      (i.kind === 'date_conflict' ? dateLabel + ' को पहले से बुक' :
       i.kind === 'maintenance' ? 'रखरखाव में' : 'अनुपलब्ध') +
      (i.detail ? ' (' + i.detail + ')' : ''));
    message = type + ' अभी उपलब्ध नहीं है। ' + reasons.join('; ') + '। दूसरी तारीख या मशीन चुनें।';
  }
  return { machine:null, message, issues };
}
const datePrompt = 'तारीख DD MM YYYY में भेजें। उदाहरण 25 12 2026।';

function advanceDraft(state, session) {
  const draft = session.draft;
  if (draft.quantity === undefined) {
    session.step = 'area';
    const unit = draft.type === types[1] ? 'घंटे' : 'एकड़';
    return 'कितने ' + unit + ' चाहिए? केवल संख्या भेजें।';
  }
  if (!draft.date) {
    session.step = 'date';
    return datePrompt;
  }
  const availability = checkAvailability(state, draft.type, draft.date);
  if (!availability.machine) {
    session.step = 'date';
    return availability.message;
  }
  session.step = 'confirm';
  const machine = availability.machine;
  const dateLabel = draft.date.split('-').reverse().join(' ');
  return 'बुकिंग विवरण: ' + draft.type + ', गाँव ' + draft.village + ', ' + draft.quantity + ' ' + machine.unit + ', ' + dateLabel + '। अनुमानित राशि ₹' + (draft.quantity * machine.rate) + '। पुष्टि के लिए YES भेजें या cancel लिखें।';
}

export function handleMessage(state, { id, from, text }, now = new Date()) {
  if (!id || !from || typeof text !== 'string' || !text.trim()) throw new Error('Invalid message');
  if (Object.hasOwn(state.processed, id)) return { reply: state.processed[id], duplicate: true };
  const { welcome, menu } = getSettings(state);
  const input = text.trim();
  const key = input.toLowerCase();
  // Only synthetic demo identities are accepted by the local server.
  if (!Object.hasOwn(state.sessions, from)) state.sessions[from] = { step: 'start' };
  const session = state.sessions[from];
  const request = ['start', 'machine'].includes(session.step) ? extractRequest(input, now) : null;
  let reply;
  if (['cancel','रद्द','reset'].includes(key)) {
    session.step = 'start'; session.draft = {};
    reply = 'बुकिंग रद्द कर दी गई। नई बुकिंग के लिए hi भेजें।';
  } else if (request) {
    session.draft = { type: types[request.machineIndex] };
    if (request.quantity > 0 && request.quantity <= 1000) session.draft.quantity = request.quantity;
    const date = request.date && parseDate(request.date);
    if (date && date >= indiaDate(now)) session.draft.date = date;
    session.step = 'village';
    reply = 'आपका गाँव कौन सा है?';
  } else if (session.step === 'start' || ['hi','hello','नमस्ते','book'].includes(key)) {
    session.step = 'machine'; session.draft = {};
    reply = welcome + '\n' + menu;
  } else if (session.step === 'machine') {
    const index = ['1','2','3'].indexOf(key);
    const type = index >= 0 ? types[index] : types.find(t => t === key);
    if (!type) reply = menu;
    else {
      session.draft.type = type; session.step = 'village';
      reply = 'आपका गाँव कौन सा है?';
    }
  } else if (session.step === 'village') {
    if (input.length > 80) reply = 'कृपया गाँव का छोटा नाम भेजें।';
    else { session.draft.village = input; reply = advanceDraft(state, session); }
  } else if (session.step === 'area') {
    const n = Number(input);
    if (!Number.isFinite(n) || n <= 0 || n > 1000) reply = 'कृपया 0 से बड़ी और 1000 तक की संख्या भेजें।';
    else { session.draft.quantity = n; reply = advanceDraft(state, session); }
  } else if (session.step === 'date') {
    const date = parseDate(input);
    if (!date || date < indiaDate(now)) reply = 'आज या आगे की सही तारीख DD MM YYYY में भेजें। उदाहरण 25 12 2026।';
    else {
      session.draft.date = date;
      reply = advanceDraft(state, session);
    }
  } else if (session.step === 'confirm') {
    if (!['yes','हाँ','हां','confirm'].includes(key)) reply = 'पुष्टि के लिए YES भेजें या cancel लिखें।';
    else {
      const d = session.draft;
      // Recheck at confirmation because availability may have changed since the quote.
      const availability = checkAvailability(state, d.type, d.date);
      const m = availability.machine;
      if (!m) { session.step = 'date'; reply = availability.message; }
      else {
        const booking = { ...d, id: 'BK-' + String(state.bookings.length + 1).padStart(3,'0'), farmer: from, machineId: m.id, amount: d.quantity * m.rate, unit: m.unit, status: 'confirmed' };
        state.bookings.push(booking); session.step = 'start'; session.draft = {};
        reply = 'बुकिंग ' + booking.id + ' की पुष्टि हो गई। मशीन ' + m.id + '। तारीख: ' + booking.date.split('-').reverse().join(' ') + '। कुल अनुमानित राशि ₹' + booking.amount + '।';
      }
    }
  } else throw new Error('Invalid session state');
  state.messages.push({ id, from, text: input, reply, at: now.toISOString() });
  state.processed[id] = reply;
  return { reply, duplicate: false };
}
