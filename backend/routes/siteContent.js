const express = require('express');
const { randomUUID } = require('node:crypto');
const { SiteContent } = require('../persistence');
const { requireAdminSession } = require('../controllers/adminController');
const asyncHandler = require('../middleware/asyncHandler');
const httpError = require('../services/httpError');

const router = express.Router();
const admin = asyncHandler(requireAdminSession);
const safeAsset = /^[-a-zA-Z0-9_. ]+\.(?:avif|gif|jpe?g|png|webp)$/i;
const safeCard = /^(?:builtin-[a-z0-9-]{1,80}|[a-f0-9-]{36})$/;

function readText(value, max, required = false) {
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) {
    throw httpError(400, 'Check the required fields and their length.');
  }
  return value.trim();
}

function httpsLink(value, { required = true, allowAsset = false } = {}) {
  const input = readText(value, 1000, required);
  if (!input) return '';
  if (allowAsset && input.startsWith('/assets/images/')) {
    try {
      if (safeAsset.test(decodeURIComponent(input.slice('/assets/images/'.length)))) return input;
    } catch { /* Invalid encoded path. */ }
  }
  let url;
  try { url = new URL(input); } catch { throw httpError(400, 'Enter a valid HTTPS link.'); }
  if (url.protocol !== 'https:' || url.username || url.password) throw httpError(400, 'Enter a valid HTTPS link.');
  return url.href;
}

async function readSiteContent(res, includeHidden) {
  const records = await SiteContent.find({ kind: { $in: ['image', 'video', 'visitor', 'gallery'] } }).sort({ createdAt: 1, _id: 1 }).select('kind data').lean();
  res.json({ data: records.map(({ _id, kind, data }) => ({
    id: _id.slice(kind.length + 1), kind, ...(!includeHidden && data.hidden ? { hidden: true } : data),
  })) });
}

router.get('/', asyncHandler((req, res) => readSiteContent(res, false)));
router.get('/manage', admin, asyncHandler((req, res) => readSiteContent(res, true)));

router.put('/hero-video', admin, asyncHandler(async (req, res) => {
  const video = httpsLink(req.body?.video ?? '', { required: false });
  const filter = { _id: 'video:hero' };
  if (video) {
    await SiteContent.updateOne(filter, { $set: { kind: 'video', data: { video } } }, { upsert: true });
  } else {
    await SiteContent.deleteOne(filter);
  }
  res.sendStatus(204);
}));

router.put('/images/:id', admin, asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!safeAsset.test(id)) throw httpError(400, 'Invalid website image.');
  const image = httpsLink(req.body?.image ?? '', { required: false });
  if (image) {
    await SiteContent.updateOne({ _id: 'image:' + id }, { $set: { kind: 'image', data: { image } } }, { upsert: true });
  } else {
    await SiteContent.deleteOne({ _id: 'image:' + id });
  }
  res.sendStatus(204);
}));

function cardData(kind, body) {
  const hidden = body?.hidden === true;
  return {
    title: readText(body?.title, 100, true),
    description: readText(body?.description ?? '', 600),
    image: httpsLink(body?.image, { allowAsset: true }),
    place: kind === 'visitor' ? readText(body?.place ?? '', 100) : undefined,
    source: kind === 'visitor' ? httpsLink(body?.source ?? '', { required: false }) : undefined,
    hidden,
  };
}

for (const kind of ['visitor', 'gallery']) {
  router.post('/' + kind, admin, asyncHandler(async (req, res) => {
    const id = randomUUID();
    await SiteContent.create({ _id: kind + ':' + id, kind, data: cardData(kind, req.body) });
    res.status(201).json({ id });
  }));

  router.put('/' + kind + '/:id', admin, asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!safeCard.test(id)) throw httpError(400, 'Invalid card.');
    const result = await SiteContent.updateOne({ _id: kind + ':' + id }, { $set: { kind, data: cardData(kind, req.body) } },
      { upsert: id.startsWith('builtin-') });
    if (!result.matchedCount && !result.upsertedCount) throw httpError(404, 'Card not found.');
    res.sendStatus(204);
  }));

  router.delete('/' + kind + '/:id', admin, asyncHandler(async (req, res) => {
    if (!safeCard.test(req.params.id)) throw httpError(400, 'Invalid card.');
    await SiteContent.deleteOne({ _id: kind + ':' + req.params.id });
    res.sendStatus(204);
  }));
}

module.exports = router;
