const { AsyncLocalStorage } = require('node:async_hooks');
const tourismDestinations = require('../../shared/tourism/destinations.json').filter((item) => item.published && item.photos.length);
const tourismPackages = require('../../shared/tourism/packages.json').filter((item) => item.enabled || item.quoteOnly);

const workersAi = new AsyncLocalStorage();
const MODEL = '@cf/google/gemma-4-26b-a4b-it';
const REFERENCE_CATEGORIES = new Set(['Ritual Knowledge', 'Historical/Religious Context', 'Pitru Paksha Specifics']);
const COMMON_WORDS = new Set(['about', 'does', 'from', 'have', 'hain', 'kahan', 'kaise', 'kaun', 'kya', 'liye', 'mein', 'tell', 'that', 'their', 'there', 'what', 'when', 'where', 'which', 'will', 'with']);
const GUIDE = [
  'You are the MokshaYatra visitor guide for pilgrimages in Gaya, Bihar.',
  'Answer briefly in the visitor’s language, including Hindi or Hinglish. Use only the site facts and relevant reference notes. If they lack the answer, point to the Contact section.',
  'Pind Daan honours ancestors. Tarpan is an offering of water for ancestors. The exact rites, offerings and schedule vary by family tradition and should be confirmed with the officiating priest.',
  'Gaya Ji pilgrimage places include Vishnupad Temple, the Falgu River, Sita Kund, Akshay Vat, Mangla Gauri Temple and Pretshila. The Location section has a map for Sita Kund.',
  'Bodh Gaya is a separate nearby destination with Mahabodhi Temple and the Great Buddha Statue. Check the itinerary to see whether a sightseeing stop is included.',
  'Tourism and Pind Daan packages are separate. For tourism, recommend only a documented itinerary, and direct visitors to Request a quote after signing in.',
  'Silver, Gold and Platinum packages differ in accommodation and transport. For current prices and inclusions, refer to Packages. For a recommendation, use the package suggestion button.',
  'Travellers sign in to book. If manual payment is enabled, use the instructions in the booking and submit the transfer reference there. The admin checks the transfer before approving it. The booking dashboard shows verified advances, the balance and confirmed trip details.',
  'Never ask for or repeat personal or payment details. Never provide account numbers, UPI IDs, payment links, guaranteed availability, or unverified prices, hotel stays, timings or itineraries.',
  'Describe religious beliefs as traditions. Use the reference notes for cultural background only. Omit specific dates for annual festivals and ask visitors to confirm them with the team.',
].join('\n');

function keywords(text) {
  return new Set((text.toLowerCase().match(/[\p{L}\p{M}]+/gu) || [])
    .filter((word) => word.length >= 3 && !COMMON_WORDS.has(word)));
}

function indexKnowledge(csv) {
  return csv.trim().split(/\r?\n/).slice(1).flatMap((row) => {
    const fields = row.match(/"(?:[^"]|"")*"|[^,]+/g) || [];
    const [, category, question, answer] = fields.map((value) => value.replace(/^"|"$/g, '').replace(/""/g, '"'));
    if (!REFERENCE_CATEGORIES.has(category) || !question || !answer) return [];
    return [{ terms: keywords(question), note: `${question} ${answer}`.slice(0, 460) }];
  });
}

function findNotes(index, question) {
  const terms = [...keywords(question)];
  return index.map(({ terms: referenceTerms, note }) => ({
    note, score: terms.filter((term) => referenceTerms.has(term)).length,
  })).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score)
    .slice(0, 3).map(({ note }) => note).join('\n');
}

const tourismNotes = [
  ...tourismDestinations.map((item) => ({
    terms: keywords(`${item.title} ${item.aliases.join(' ')} ${item.area} ${item.category}`),
    note: `${item.title} (${item.area}): ${item.summary} ${item.hours} ${item.accessibility} Page: /destinations/${item.id}`,
  })),
  ...tourismPackages.map((item) => ({
    terms: keywords(`${item.title} ${item.duration} ${item.summary}`),
    note: `${item.title}, ${item.duration}. ${item.summary} Request a quote: /travel-packages/${item.id}`,
  })),
];

function scrub(text) {
  return text
    .replace(/[\w.+-]+@[\w.-]+/g, '[redacted]')
    .replace(/(?:\+?\d[ ()-]*){10,}/g, '[redacted]')
    .replace(/\b(?:MY|MYT|TOUR)-[A-Z0-9]+\b/gi, '[redacted]');
}

async function answerWithWorkersAi({ binding, knowledge }, body) {
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  if (!message || message.length > 1000) return null;

  const turns = Array.isArray(body.history) ? body.history.slice(-4) : [];
  const history = turns
    .filter((turn) => ['user', 'assistant'].includes(turn?.role) && typeof turn.content === 'string')
    .map((turn) => ({ role: turn.role, content: scrub(turn.content.slice(0, 600)) }));

  const isTourism = /tour|sightsee|itinerar|monaster|destination|airport|elderly|places to visit|घूम|मठ|टूर/i.test(message);
  const notes = findNotes(isTourism ? tourismNotes : knowledge, message);
  const result = await binding.run(MODEL, {
    messages: [
      { role: 'system', content: notes ? `${GUIDE}\nReference notes:\n${notes}` : GUIDE },
      ...history,
      { role: 'user', content: scrub(message) },
    ],
    max_completion_tokens: 320,
    chat_template_kwargs: { enable_thinking: false },
    temperature: 0.2,
  });
  const answer = result?.choices?.[0]?.message?.content ?? result?.response;
  if (typeof answer !== 'string' || !answer.trim()) {
    console.warn('Workers AI returned an empty answer', { finish: result?.choices?.[0]?.finish_reason });
    throw new Error('Workers AI returned an empty answer.');
  }
  return { answer: scrub(answer.trim()).slice(0, 2000), sources: [], recommendation: null, conversation_state: null };
}

module.exports = { workersAi, answerWithWorkersAi, indexKnowledge };
