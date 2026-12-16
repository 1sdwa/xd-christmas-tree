(() => {
  'use strict';

  const MAX_PHOTOS = 24;
  const MAX_EDGE = 1400;
  const TARGET_BYTES = 350 * 1024;
  const DRAFT_KEY = ['xd', 'tree', 'builder', 'draft', 'v1'].join('-');
  const DEFAULT_SUBTITLE = '愿这棵树，替我把祝福慢慢说给你听';
  const PAY_CONFIG_URL = './pay.config.json';
  const DEFAULT_PAY_CONFIG = {
    price: 5.2,
    wechatQr: './assets/pay-wechat.png',
    alipayQr: './assets/pay-alipay.png',
    payee: '',
    demo: true,
    note: '虚拟内容，生成后不支持退款；支付遇到问题请联系店主',
  };
  const FAVICON =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%23050b14'/%3E%3Ctext x='32' y='45' font-size='36' text-anchor='middle' fill='%23f3c96b'%3E%E2%9C%A6%3C/text%3E%3C/svg%3E";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const els = {
    form: $('#builder-form'),
    recipient: $('#recipient'),
    title: $('#title'),
    subtitle: $('#subtitle'),
    message: $('#message'),
    signature: $('#signature'),
    intro: $('#intro'),
    themeButtons: $$('.theme'),
    photoGrid: $('#photo-grid'),
    photoAdd: $('#photo-add'),
    photoInput: $('#photo-input'),
    photoHint: $('#photo-hint'),
    photoLayout: $('#photo-layout'),
    photoAutoLayout: $('#photo-auto-layout'),
    photoStage: $('#photo-stage'),
    photoLayoutControls: $('#photo-layout-controls'),
    photoLayoutThumb: $('#photo-layout-thumb'),
    photoLayoutName: $('#photo-layout-name'),
    photoLayoutNote: $('#photo-layout-note'),
    photoAngle: $('#photo-angle'),
    photoAngleValue: $('#photo-angle-value'),
    photoHeight: $('#photo-height'),
    photoHeightValue: $('#photo-height-value'),
    previewBtn: $('#btn-preview'),
    generateBtn: $('#btn-generate'),
    generateLabel: $('#btn-generate-label'),
    resetBtn: $('#btn-reset'),
    result: $('#result'),
    resultMeta: $('#result-meta'),
    resultTip: $('#result-tip'),
    downloadAgain: $('#btn-download-again'),
    preview: $('#preview'),
    previewFrame: $('#preview-frame'),
    closePreview: $('#btn-close-preview'),
    openPreview: $('#btn-open-preview'),
    previewStatus: $('#preview-status'),
    previewStatusTitle: $('#preview-status-title'),
    previewStatusText: $('#preview-status-text'),
    previewRetry: $('#preview-retry'),
    previewStatusOpen: $('#preview-status-open'),
    pay: $('#pay'),
    payStepMethod: $('#pay-step-method'),
    payStepConfirm: $('#pay-step-confirm'),
    payMethodButtons: $$('[data-method]'),
    payBack: $('#btn-pay-back'),
    payQr: $('#pay-qr'),
    payQrStatus: $('#pay-qr-status'),
    payInstruction: $('#pay-instruction'),
    payPayee: $('#pay-payee'),
    payNote: $('#pay-note'),
    payNoteConfirm: $('#pay-note-confirm'),
    payPaid: $('#btn-paid'),
    payPaidText: $('#pay-paid-text'),
    priceNodes: $$('[data-price]'),
    toast: $('#toast'),
  };

  const state = {
    theme: 0,
    photos: [],
    photoSeq: 0,
    selectedPhotoId: '',
    titleTouched: false,
    lastAutoTitle: '',
    busy: false,
    template: null,
    templatePromise: null,
    previewUrl: '',
    previewHtml: '',
    previewMode: '',
    previewTimer: 0,
    previewResizeTimer: 0,
    previewLoadHandler: null,
    resultBlob: null,
    resultName: '',
    payConfig: DEFAULT_PAY_CONFIG,
    payStep: 'method',
    payMethod: '',
    payQrToken: 0,
    payConfirming: false,
    pendingConfig: null,
    pendingHash: '',
    paidHash: '',
  };

  let toastTimer = 0;
  let draftTimer = 0;
  let photoDrag = null;

  const headerSafe = (value) => String(value).replace(/[\\/:*?"<>|\r\n]/g, '').trim();

  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function priceText(value) {
    const number = Number(value);
    return `¥${(Number.isFinite(number) && number >= 0 ? number : DEFAULT_PAY_CONFIG.price).toFixed(2)}`;
  }

  function hashConfig(config) {
    const text = JSON.stringify(config);
    let hash = 0x811c9dc5;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return `${hash.toString(16)}-${text.length}`;
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(message) {
    els.toast.textContent = message;
    els.toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove('is-visible'), 2800);
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  }

  function dataUrlBytes(dataUrl) {
    const comma = dataUrl.indexOf(',');
    if (comma < 0) return 0;
    return Math.round(((dataUrl.length - comma - 1) * 3) / 4);
  }

  function updateCounter(input) {
    const counter = document.querySelector(`[data-count-for="${input.id}"]`);
    if (!counter) return;
    const max = Number(input.getAttribute('maxlength')) || 0;
    const value = input.value.length;
    counter.textContent = `${value} / ${max}`;
    counter.classList.toggle('is-full', max > 0 && value >= max);
  }

  function updateAllCounters() {
    [els.recipient, els.title, els.subtitle, els.message, els.signature].forEach(updateCounter);
  }

  function setTheme(theme, { persist = true } = {}) {
    state.theme = theme;
    document.body.dataset.theme = String(theme);
    els.themeButtons.forEach((button) => {
      const active = Number(button.dataset.theme) === theme;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-checked', String(active));
    });
    if (persist) scheduleDraft();
  }

  function autoTitleFor(recipient) {
    return recipient ? `献给${recipient}的圣诞树` : '';
  }

  function syncAutoTitle() {
    const name = els.recipient.value.trim();
    if (!state.titleTouched || els.title.value === state.lastAutoTitle) {
      state.lastAutoTitle = autoTitleFor(name);
      els.title.value = state.lastAutoTitle;
      updateCounter(els.title);
    }
  }

  function readDraft() {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      return null;
    }
  }

  function scheduleDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(saveDraft, 450);
  }

  function saveDraft() {
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          recipient: els.recipient.value,
          title: els.title.value,
          subtitle: els.subtitle.value,
          message: els.message.value,
          signature: els.signature.value,
          intro: els.intro.checked,
          theme: state.theme,
          titleTouched: state.titleTouched,
        })
      );
    } catch (error) {
      /* 草稿保存失败不影响生成 */
    }
  }

  function restoreDraft() {
    const draft = readDraft();
    if (!draft) return false;
    const hasContent = [draft.recipient, draft.title, draft.subtitle, draft.message, draft.signature]
      .some((value) => typeof value === 'string' && value.trim());
    els.recipient.value = typeof draft.recipient === 'string' ? draft.recipient : '';
    els.title.value = typeof draft.title === 'string' ? draft.title : '';
    els.subtitle.value = typeof draft.subtitle === 'string' ? draft.subtitle : '';
    els.message.value = typeof draft.message === 'string' ? draft.message : '';
    els.signature.value = typeof draft.signature === 'string' ? draft.signature : '';
    els.intro.checked = draft.intro !== false;
    state.titleTouched = Boolean(draft.titleTouched);
    state.lastAutoTitle = autoTitleFor(els.recipient.value.trim());
    const theme = Number(draft.theme);
    setTheme(Number.isInteger(theme) && theme >= 0 && theme <= 2 ? theme : 0, { persist: false });
    updateAllCounters();
    return hasContent;
  }

  async function decodePhoto(file) {
    if ('createImageBitmap' in window) {
      try {
        const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
        return {
          width: bitmap.width,
          height: bitmap.height,
          draw(context, width, height) {
            context.drawImage(bitmap, 0, 0, width, height);
          },
          close() {
            if (bitmap.close) bitmap.close();
          },
        };
      } catch (error) {
        /* 某些浏览器不支持带参数的 createImageBitmap，走 Image 兜底 */
      }
    }

    const url = URL.createObjectURL(file);
    try {
      const image = await new Promise((resolve, reject) => {
        const node = new Image();
        node.onload = () => resolve(node);
        node.onerror = () => reject(new Error('图片解码失败'));
        node.src = url;
      });
      return {
        width: image.naturalWidth,
        height: image.naturalHeight,
        draw(context, width, height) {
          context.drawImage(image, 0, 0, width, height);
        },
        close() {
          URL.revokeObjectURL(url);
        },
      };
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
  }

  async function compressPhoto(file) {
    const source = await decodePhoto(file);
    try {
      if (!source.width || !source.height) throw new Error('图片尺寸异常');
      const attempts = [
        [MAX_EDGE, 0.82],
        [1200, 0.76],
        [1000, 0.7],
        [900, 0.64],
      ];
      let best = '';
      for (const [edge, quality] of attempts) {
        const scale = Math.min(1, edge / Math.max(source.width, source.height));
        const width = Math.max(1, Math.round(source.width * scale));
        const height = Math.max(1, Math.round(source.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d', { alpha: false });
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, width, height);
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = 'high';
        source.draw(context, width, height);
        best = canvas.toDataURL('image/jpeg', quality);
        if (dataUrlBytes(best) <= TARGET_BYTES) break;
      }
      return best;
    } finally {
      source.close();
    }
  }

  const clampNumber = (value, min, max) => Math.min(max, Math.max(min, value));

  function autoPhotoPosition(index, count) {
    if (count <= 6) {
      const spread = count === 1 ? 0 : Math.min(2.55, 0.55 * (count - 1) + 1.1);
      const angle = (count === 1 ? 0 : -spread / 2 + (spread * index) / (count - 1)) - 0.12;
      const anchorY = 1.62 + (index % 2 ? 0.14 : 0) + Math.sin(index * 2.1) * 0.06;
      return {
        angle: Math.round(clampNumber((angle * 180) / Math.PI, -90, 90)),
        height: Math.round(clampNumber(((anchorY - 0.62) / 3.3) * 100, 0, 100)),
      };
    }

    const tiers = count <= 12 ? 2 : 3;
    const perRow = Math.ceil(count / tiers);
    const row = Math.floor(index / perRow);
    const rowCount = Math.min(perRow, count - row * perRow);
    const rowIndex = index - row * perRow;
    const span = count <= 12 ? 136 : 144;
    const baseHeights = count <= 12 ? [27, 71] : [16, 50, 82];
    const angle = rowCount === 1 ? 0 : -span / 2 + (span * rowIndex) / (rowCount - 1);
    return {
      angle: Math.round(clampNumber(angle, -90, 90)),
      height: Math.round(clampNumber(baseHeights[row] + Math.sin(index * 2.1) * 1.5, 0, 100)),
    };
  }

  function applyAutoPhotoPositions(force = false) {
    const positions = state.photos.map((_photo, index) =>
      autoPhotoPosition(index, state.photos.length)
    );
    state.photos.forEach((photo, index) => {
      if (force || !photo.manual) {
        photo.angle = positions[index].angle;
        photo.height = positions[index].height;
        photo.manual = false;
      }
    });
  }

  function selectedPhoto() {
    return state.photos.find((photo) => photo.id === state.selectedPhotoId) || null;
  }

  function ensureSelectedPhoto() {
    if (!selectedPhoto()) {
      state.selectedPhotoId = state.photos[0]?.id || '';
    }
    return selectedPhoto();
  }

  function angleLabel(angle) {
    if (angle === 0) return '正面';
    return angle < 0 ? `偏左 ${Math.abs(angle)}°` : `偏右 ${angle}°`;
  }

  function heightLabel(height) {
    if (height < 34) return `低段 ${height}`;
    if (height > 67) return `高段 ${height}`;
    return `中段 ${height}`;
  }

  function positionNote(photo) {
    return `${angleLabel(photo.angle)} · ${heightLabel(photo.height)}`;
  }

  function updatePhotoPin(pin) {
    const photo = state.photos.find((item) => item.id === pin.dataset.photoId);
    if (!photo) return;
    const index = state.photos.indexOf(photo);
    pin.style.left = `${8 + ((clampNumber(photo.angle, -90, 90) + 90) / 180) * 84}%`;
    pin.style.top = `${9 + (1 - clampNumber(photo.height, 0, 100) / 100) * 82}%`;
    pin.classList.toggle('is-selected', photo.id === state.selectedPhotoId);
    pin.setAttribute('aria-pressed', String(photo.id === state.selectedPhotoId));
    pin.setAttribute(
      'aria-label',
      `第 ${index + 1} 张照片，${positionNote(photo)}。拖动调整，方向键微调`
    );
    pin.title = `照片 ${index + 1} · ${positionNote(photo)}`;
  }

  function updatePhotoLayoutPins() {
    els.photoStage.querySelectorAll('.photo-pin').forEach(updatePhotoPin);
  }

  function updatePhotoLayoutControls() {
    const photo = ensureSelectedPhoto();
    if (!photo) {
      els.photoLayoutControls.hidden = true;
      return;
    }
    const index = state.photos.indexOf(photo);
    els.photoLayoutControls.hidden = false;
    els.photoLayoutThumb.src = photo.src;
    els.photoLayoutThumb.alt = `照片 ${index + 1}`;
    els.photoLayoutName.textContent = `照片 ${index + 1}`;
    els.photoLayoutNote.textContent = positionNote(photo);
    els.photoAngle.value = String(photo.angle);
    els.photoAngleValue.textContent = angleLabel(photo.angle);
    els.photoHeight.value = String(photo.height);
    els.photoHeightValue.textContent = heightLabel(photo.height);
  }

  function renderPhotoLayout() {
    const hasPhotos = state.photos.length > 0;
    els.photoLayout.hidden = !hasPhotos;
    els.photoStage.classList.toggle('is-dense', state.photos.length > 6);
    els.photoStage.classList.toggle('is-very-dense', state.photos.length > 12);
    els.photoStage.querySelectorAll('.photo-pin').forEach((pin) => pin.remove());
    if (!hasPhotos) {
      state.selectedPhotoId = '';
      els.photoLayoutControls.hidden = true;
      return;
    }

    ensureSelectedPhoto();
    const fragment = document.createDocumentFragment();
    state.photos.forEach((photo, index) => {
      const pin = document.createElement('button');
      pin.type = 'button';
      pin.className = 'photo-pin';
      pin.dataset.photoId = photo.id;
      pin.dataset.index = String(index);

      const image = document.createElement('img');
      image.src = photo.src;
      image.alt = '';
      image.draggable = false;
      const number = document.createElement('span');
      number.textContent = String(index + 1);
      pin.append(image, number);
      updatePhotoPin(pin);
      fragment.appendChild(pin);
    });
    els.photoStage.appendChild(fragment);
    els.photoLayoutControls.hidden = false;
    updatePhotoLayoutControls();
  }

  function selectPhoto(photoId) {
    if (!state.photos.some((photo) => photo.id === photoId)) return;
    state.selectedPhotoId = photoId;
    updatePhotoLayoutPins();
    updatePhotoLayoutControls();
  }

  function setPhotoPosition(photoId, angle, height, { manual = true } = {}) {
    const photo = state.photos.find((item) => item.id === photoId);
    if (!photo) return;
    photo.angle = Math.round(clampNumber(Number(angle), -90, 90));
    photo.height = Math.round(clampNumber(Number(height), 0, 100));
    if (manual) photo.manual = true;
    state.selectedPhotoId = photo.id;
    updatePhotoLayoutPins();
    updatePhotoLayoutControls();
  }

  function photoTile(photo, index) {
    const node = document.createElement('div');
    node.className = 'photo';
    node.dataset.index = String(index);

    const media = document.createElement('div');
    media.className = 'photo-media';

    const image = document.createElement('img');
    image.alt = `照片 ${index + 1}`;
    image.src = photo.src;
    media.appendChild(image);

    const tools = document.createElement('div');
    tools.className = 'photo-tools';

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'photo-btn photo-del';
    remove.dataset.action = 'remove';
    remove.setAttribute('aria-label', '删除这张照片');
    remove.textContent = '×';

    const order = document.createElement('div');
    order.className = 'photo-order';

    const left = document.createElement('button');
    left.type = 'button';
    left.className = 'photo-btn';
    left.dataset.action = 'left';
    left.setAttribute('aria-label', '向前移动');
    left.textContent = '‹';
    left.disabled = index === 0;

    const right = document.createElement('button');
    right.type = 'button';
    right.className = 'photo-btn';
    right.dataset.action = 'right';
    right.setAttribute('aria-label', '向后移动');
    right.textContent = '›';
    right.disabled = index === state.photos.length - 1;

    order.append(left, right);
    tools.append(remove, order);
    media.appendChild(tools);

    const caption = document.createElement('input');
    caption.type = 'text';
    caption.className = 'photo-caption';
    caption.maxLength = 16;
    caption.placeholder = '配一句话';
    caption.value = photo.caption;
    caption.dataset.action = 'caption';
    caption.setAttribute('aria-label', `第 ${index + 1} 张照片的说明`);

    node.append(media, caption);
    return node;
  }

  function updatePhotoHint() {
    const count = state.photos.length;
    els.photoAdd.disabled = count >= MAX_PHOTOS;
    if (els.photoHint.classList.contains('is-busy')) return;
    els.photoHint.textContent =
      count >= MAX_PHOTOS
        ? `已放满 ${MAX_PHOTOS} 张。照片会在本机压缩后直接写进页面。`
        : `已添加 ${count} / ${MAX_PHOTOS} 张。照片只在这台设备上处理，不会上传。`;
  }

  function renderPhotos() {
    const fragment = document.createDocumentFragment();
    state.photos.forEach((photo, index) => fragment.appendChild(photoTile(photo, index)));
    fragment.appendChild(els.photoAdd);
    els.photoGrid.replaceChildren(fragment);
    updatePhotoHint();
    renderPhotoLayout();
  }

  async function addFiles(fileList) {
    const files = Array.from(fileList || []);
    const remaining = MAX_PHOTOS - state.photos.length;
    if (remaining <= 0) {
      toast(`最多只能放 ${MAX_PHOTOS} 张照片`);
      return;
    }
    const accepted = files.filter((file) => file.type.startsWith('image/')).slice(0, remaining);
    if (!accepted.length) {
      toast('请选择图片文件');
      return;
    }
    if (files.length > remaining) toast(`最多 ${MAX_PHOTOS} 张，已取前 ${remaining} 张`);

    els.photoHint.classList.add('is-busy');
    let failed = 0;
    for (let index = 0; index < accepted.length; index += 1) {
      els.photoHint.textContent = `正在压缩第 ${index + 1} / ${accepted.length} 张照片…`;
      try {
        const src = await compressPhoto(accepted[index]);
        state.photos.push({
          id: `photo-${(state.photoSeq += 1)}`,
          src,
          caption: '',
          angle: 0,
          height: 45,
          manual: false,
        });
        state.selectedPhotoId = state.photos[state.photos.length - 1].id;
        applyAutoPhotoPositions();
        renderPhotos();
      } catch (error) {
        failed += 1;
      }
    }
    els.photoHint.classList.remove('is-busy');
    renderPhotos();
    if (failed) toast(`${failed} 张照片无法读取，请换 JPG 或 PNG 再试`);
  }

  function buildConfig() {
    const recipient = els.recipient.value.trim();
    const title = els.title.value.trim() || autoTitleFor(recipient);
    const subtitle = els.subtitle.value.trim() || DEFAULT_SUBTITLE;
    const message = els.message.value.trim() || `圣诞快乐，${recipient}。`;
    const signature = els.signature.value.trim() || `To ${recipient}`;
    return {
      recipient,
      title,
      subtitle,
      message,
      signature,
      fileName: `给${recipient}的圣诞树`,
      theme: state.theme,
      intro: els.intro.checked,
      photos: state.photos.map((photo) => ({
        src: photo.src,
        caption: photo.caption.trim(),
        angle: Math.round(clampNumber(photo.angle, -90, 90)),
        height: Math.round(clampNumber(photo.height, 0, 100)),
      })),
    };
  }

  function validate() {
    $$('.field', els.form).forEach((field) => field.classList.remove('is-invalid'));
    const recipient = els.recipient.value.trim();
    if (!recipient) {
      els.recipient.closest('.field').classList.add('is-invalid');
      els.recipient.focus();
      toast('先填一下 TA 的称呼吧');
      return false;
    }
    return true;
  }

  function applyPayConfig(config) {
    const merged = { ...DEFAULT_PAY_CONFIG, ...(config || {}) };
    const price = Number(merged.price);
    merged.price = Number.isFinite(price) && price >= 0 ? price : DEFAULT_PAY_CONFIG.price;
    merged.demo = merged.demo === true;
    merged.wechatQr = typeof merged.wechatQr === 'string' ? merged.wechatQr : '';
    merged.alipayQr = typeof merged.alipayQr === 'string' ? merged.alipayQr : '';
    merged.payee = typeof merged.payee === 'string' ? merged.payee.trim() : '';
    merged.note = typeof merged.note === 'string' && merged.note.trim() ? merged.note.trim() : DEFAULT_PAY_CONFIG.note;

    state.payConfig = merged;
    const amount = priceText(merged.price);
    els.generateLabel.textContent = `${amount} 生成圣诞树`;
    els.priceNodes.forEach((node) => {
      node.textContent = amount;
    });
    els.payNote.textContent = merged.note;
    els.payNoteConfirm.textContent = merged.note;
  }

  async function loadPayConfig() {
    applyPayConfig(DEFAULT_PAY_CONFIG);
    try {
      const response = await fetch(PAY_CONFIG_URL, { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const config = await response.json();
      applyPayConfig(config);
    } catch (error) {
      /* 支付配置加载失败时保留默认演示配置，页面仍可测试 */
    }
  }

  async function loadTemplate() {
    if (state.template) return state.template;
    if (state.templatePromise) return state.templatePromise;
    const params = new URLSearchParams(location.search);
    const url = params.get('template') || './template.html';
    state.templatePromise = (async () => {
      let response;
      try {
        response = await fetch(url, { cache: 'no-store' });
      } catch (error) {
        throw new Error('生成器需要通过网址打开，不能直接双击本地文件');
      }
      if (!response.ok) throw new Error(`模板加载失败（HTTP ${response.status}）`);
      const html = await response.text();
      if (!/id=["']gift-config["']/.test(html)) {
        throw new Error('模板版本不匹配：缺少配置入口，请联系店主更新');
      }
      state.template = html;
      return html;
    })();
    try {
      return await state.templatePromise;
    } catch (error) {
      state.templatePromise = null;
      throw error;
    }
  }

  async function buildGift(configOverride) {
    if (!configOverride && !validate()) return null;
    const config = configOverride || buildConfig();
    const template = await loadTemplate();
    const json = JSON.stringify(config).replace(/</g, '\\u003c');
    const tag = /<script\b[^>]*\bid=["']gift-config["'][^>]*>[\s\S]*?<\/script>/i;
    if (!tag.test(template)) throw new Error('模板版本不匹配：缺少配置入口');
    let html = template.replace(
      tag,
      () => `<script id="gift-config" type="application/json">${json}</script>`
    );
    if (!/rel=["']icon["']/.test(html)) {
      html = html.replace(/<\/head>/i, () => `<link rel="icon" href="${FAVICON}" />\n</head>`);
    }
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    return { blob, config, html };
  }

  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

  async function waitFrames(count) {
    for (let index = 0; index < count; index += 1) await nextFrame();
  }

  function inspectPreview() {
    const frame = els.previewFrame;
    let doc;
    try {
      doc = frame.contentDocument;
    } catch (error) {
      return { ok: false, ready: false, width: 0, height: 0, blocked: true };
    }
    if (!doc) return { ok: false, ready: false, width: 0, height: 0 };
    const canvas = doc.querySelector('#scene') || doc.querySelector('canvas');
    const ready = Boolean(doc.body && doc.body.classList.contains('ready'));
    const intro = doc.querySelector('#intro');
    const introVisible = Boolean(intro && !intro.classList.contains('opening'));
    const width = canvas ? canvas.width : 0;
    const height = canvas ? canvas.height : 0;
    return {
      ok: width > 100 && height > 100 && (ready || introVisible),
      ready,
      introVisible,
      width,
      height,
      canvas: Boolean(canvas),
    };
  }

  function setPreviewStatus(kind, title, text, { retry = false } = {}) {
    if (kind === 'hidden') {
      els.previewStatus.hidden = true;
      return;
    }
    els.previewStatus.hidden = false;
    els.previewStatus.dataset.kind = kind;
    els.previewStatusTitle.textContent = title || '';
    els.previewStatusText.textContent = text || '';
    els.previewRetry.hidden = !retry;
    els.previewStatusOpen.hidden = !(kind === 'error' && state.previewUrl);
  }

  function openPreviewInNewTab() {
    if (!state.previewUrl) {
      toast('预览还在准备，请稍等');
      return;
    }
    window.open(state.previewUrl, '_blank');
  }

  function clearPreviewTimers() {
    clearTimeout(state.previewTimer);
    clearTimeout(state.previewResizeTimer);
    state.previewTimer = 0;
    state.previewResizeTimer = 0;
  }

  function onPreviewFrameLoad() {
    if (els.preview.hidden) return;
    clearTimeout(state.previewResizeTimer);
    state.previewResizeTimer = setTimeout(() => {
      try {
        const win = els.previewFrame.contentWindow;
        if (!win) return;
        win.dispatchEvent(new win.Event('resize'));
      } catch (error) {
        /* 跨域或内核限制时忽略，交给画布健康检查兜底 */
      }
    }, 220);
  }

  function showPreviewFailure() {
    clearPreviewTimers();
    setPreviewStatus(
      'error',
      '预览没有正常显示',
      '这台手机的浏览器限制了内嵌预览。可以点「新窗口打开」查看完整效果，或直接生成后发送给 TA。',
      { retry: true }
    );
  }

  function watchPreview(mode) {
    clearTimeout(state.previewTimer);
    const started = Date.now();
    const tick = () => {
      const info = inspectPreview();
      if (info.ok) {
        setPreviewStatus('hidden');
        return;
      }
      const elapsed = Date.now() - started;
      const deadline = info.ready ? 3800 : 6200;
      if (elapsed > deadline) {
        if (mode === 'srcdoc' && state.previewUrl) {
          state.previewMode = 'blob';
          setPreviewStatus('loading', '正在换一种方式加载…', '');
          els.previewFrame.removeAttribute('srcdoc');
          els.previewFrame.src = state.previewUrl;
          watchPreview('blob');
          return;
        }
        showPreviewFailure();
        return;
      }
      state.previewTimer = setTimeout(tick, 320);
    };
    state.previewTimer = setTimeout(tick, 260);
  }

  function startPreviewFromScratch() {
    clearPreviewTimers();
    state.previewMode = 'srcdoc';
    els.previewFrame.removeAttribute('src');
    els.previewFrame.srcdoc = state.previewHtml;
    setPreviewStatus('loading', '正在准备预览…', '第一次加载会稍慢一点');
    watchPreview('srcdoc');
  }

  async function handlePreview() {
    if (state.busy) return;
    setBusy(true);
    try {
      const result = await buildGift();
      if (!result) return;

      clearPreviewTimers();
      els.previewFrame.removeAttribute('srcdoc');
      els.previewFrame.removeAttribute('src');
      if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);

      state.previewHtml = result.html;
      state.previewUrl = URL.createObjectURL(result.blob);
      els.openPreview.disabled = false;

      els.preview.hidden = false;
      document.body.style.overflow = 'hidden';
      setPreviewStatus('loading', '正在准备预览…', '第一次加载会稍慢一点');

      await waitFrames(2);
      for (
        let index = 0;
        index < 12 && (els.previewFrame.clientWidth < 2 || els.previewFrame.clientHeight < 2);
        index += 1
      ) {
        await nextFrame();
      }
      void els.previewFrame.offsetHeight;
      startPreviewFromScratch();
    } catch (error) {
      toast(error.message || '预览失败，请稍后再试');
    } finally {
      setBusy(false);
    }
  }

  function setPayStep(step) {
    state.payStep = step;
    els.payStepMethod.hidden = step !== 'method';
    els.payStepConfirm.hidden = step !== 'confirm';
  }

  function resetPayButton() {
    state.payConfirming = false;
    els.payPaid.classList.remove('is-confirming');
    els.payPaid.disabled = true;
    els.payPaidText.textContent = '正在确认支付…';
  }

  function openPay(config) {
    state.payQrToken += 1;
    state.pendingConfig = config;
    state.pendingHash = hashConfig(config);
    state.payMethod = '';
    resetPayButton();
    setPayStep('method');
    els.pay.hidden = false;
    document.body.style.overflow = 'hidden';
    setTimeout(() => {
      const first = els.payMethodButtons[0];
      if (first && !els.pay.hidden) first.focus({ preventScroll: true });
    }, 80);
  }

  function closePay() {
    state.payQrToken += 1;
    state.payConfirming = false;
    state.payMethod = '';
    state.pendingConfig = null;
    state.pendingHash = '';
    els.pay.hidden = true;
    els.payQr.removeAttribute('src');
    els.payQr.hidden = true;
    els.payQrStatus.hidden = false;
    els.payQrStatus.classList.remove('is-warn');
    els.payQrStatus.textContent = '正在加载收款码…';
    resetPayButton();
    setPayStep('method');
    if (els.preview.hidden && els.result.hidden) document.body.style.overflow = '';
  }

  async function probeQr(url) {
    if (!url) return 'missing';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
      if (!response.ok) return 'missing';
      const type = response.headers.get('content-type') || '';
      return !type || type.startsWith('image/') ? 'ok' : 'missing';
    } catch (error) {
      return 'missing';
    } finally {
      clearTimeout(timer);
    }
  }

  async function loadPayQr(method) {
    const token = (state.payQrToken += 1);
    const isAlipay = method === 'alipay';
    const url = isAlipay ? state.payConfig.alipayQr : state.payConfig.wechatQr;
    const label = isAlipay ? '支付宝' : '微信';

    els.payInstruction.textContent = `请使用${label}扫码支付`;
    els.payQr.hidden = true;
    els.payQr.removeAttribute('src');
    els.payQrStatus.hidden = false;
    els.payQrStatus.classList.remove('is-warn');
    els.payQrStatus.textContent = '正在加载收款码…';
    els.payPaid.disabled = true;

    if (state.payConfig.payee) {
      els.payPayee.textContent = `收款人：${state.payConfig.payee}`;
      els.payPayee.hidden = false;
    } else {
      els.payPayee.hidden = true;
      els.payPayee.textContent = '';
    }

    if (state.payConfig.demo) {
      els.payQrStatus.hidden = false;
      els.payQrStatus.classList.add('is-warn');
      els.payQrStatus.textContent = '演示模式：收款码待配置';
      els.payPaid.disabled = false;
      return;
    }

    const result = await probeQr(url);
    if (token !== state.payQrToken || els.pay.hidden || state.payMethod !== method) return;

    if (result === 'ok') {
      els.payQr.src = url;
      els.payQr.hidden = false;
      els.payQrStatus.hidden = true;
      els.payPaid.disabled = false;
      return;
    }

    els.payQrStatus.hidden = false;
    els.payQrStatus.classList.add('is-warn');
    els.payQrStatus.textContent = '收款码未配置，请联系店主后再支付';
    els.payPaid.disabled = true;
  }

  function selectPayMethod(method) {
    if (state.payConfirming || !['wechat', 'alipay'].includes(method)) return;
    state.payMethod = method;
    state.payQrToken += 1;
    resetPayButton();
    setPayStep('confirm');
    loadPayQr(method).catch(() => {
      els.payQrStatus.hidden = false;
      els.payQrStatus.classList.add('is-warn');
      els.payQrStatus.textContent = '收款码未配置，请联系店主后再支付';
      els.payPaid.disabled = true;
    });
  }

  async function handlePaid() {
    if (state.payConfirming || els.payPaid.disabled) return;
    const config = state.pendingConfig;
    const hash = state.pendingHash;
    if (!config || !hash) return;

    state.payConfirming = true;
    els.payPaid.classList.add('is-confirming');
    els.payPaid.disabled = true;
    els.payPaidText.textContent = '正在确认支付…';

    await delay(1100);
    if (!state.payConfirming || els.pay.hidden) return;
    els.payPaidText.textContent = '已确认，开始生成';

    await delay(350);
    if (!state.payConfirming || els.pay.hidden) return;

    state.paidHash = hash;
    closePay();
    toast('已确认，开始生成');
    await runGeneration(config);
  }

  function setBusy(busy) {
    state.busy = busy;
    els.generateBtn.classList.toggle('is-busy', busy);
    els.generateBtn.disabled = busy;
    els.previewBtn.disabled = busy;
  }

  function showResult(blob, config) {
    state.resultBlob = blob;
    state.resultName = `${headerSafe(config.fileName) || '圣诞树'}.html`;
    els.resultMeta.textContent = `${formatBytes(blob.size)} · 送给 ${config.recipient}`;
    const large = blob.size > 6 * 1024 * 1024;
    els.resultTip.textContent = large
      ? '文件偏大，部分聊天软件可能发送失败。可以少放几张照片，或把文件上传到网盘后发送链接。'
      : '如果没有自动下载，请点“重新下载”，或用系统浏览器打开本页。';
    els.result.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeResult() {
    els.result.hidden = true;
    if (els.preview.hidden) document.body.style.overflow = '';
  }

  async function runGeneration(config) {
    if (state.busy) return;
    setBusy(true);
    try {
      const result = await buildGift(config);
      if (!result) return;
      downloadBlob(result.blob, `${headerSafe(result.config.fileName) || '圣诞树'}.html`);
      showResult(result.blob, result.config);
      saveDraft();
    } catch (error) {
      toast(error.message || '生成失败，请稍后再试');
    } finally {
      setBusy(false);
    }
  }

  function handleGenerate() {
    if (state.busy) return;
    if (!validate()) return;
    const config = buildConfig();
    const hash = hashConfig(config);
    if (state.paidHash && state.paidHash === hash) {
      void runGeneration(config);
      return;
    }
    openPay(config);
  }

  function closePreview() {
    clearPreviewTimers();
    els.preview.hidden = true;
    els.previewFrame.removeAttribute('srcdoc');
    els.previewFrame.src = 'about:blank';
    if (state.previewUrl) {
      URL.revokeObjectURL(state.previewUrl);
      state.previewUrl = '';
    }
    state.previewHtml = '';
    state.previewMode = '';
    els.openPreview.disabled = true;
    setPreviewStatus('hidden');
    if (els.result.hidden) document.body.style.overflow = '';
  }

  function resetAll() {
    if (!window.confirm('清空当前填写的内容和照片？')) return;
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch (error) {
      /* ignore */
    }
    els.form.reset();
    state.photos = [];
    state.photoSeq = 0;
    state.selectedPhotoId = '';
    state.titleTouched = false;
    state.lastAutoTitle = '';
    renderPhotos();
    setTheme(0, { persist: false });
    updateAllCounters();
    toast('已经清空，可以重新开始');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function bindEvents() {
    [els.recipient, els.title, els.subtitle, els.message, els.signature].forEach((input) => {
      input.addEventListener('input', () => {
        updateCounter(input);
        scheduleDraft();
      });
    });

    els.recipient.addEventListener('input', () => {
      syncAutoTitle();
      els.recipient.closest('.field').classList.remove('is-invalid');
    });

    els.title.addEventListener('input', () => {
      state.titleTouched = els.title.value !== state.lastAutoTitle;
      els.title.closest('.field').classList.remove('is-invalid');
    });

    els.intro.addEventListener('change', scheduleDraft);

    els.themeButtons.forEach((button) => {
      button.addEventListener('click', () => {
        setTheme(Number(button.dataset.theme));
      });
    });

    els.photoAdd.addEventListener('click', () => els.photoInput.click());
    els.photoInput.addEventListener('change', async () => {
      const files = Array.from(els.photoInput.files || []);
      els.photoInput.value = '';
      await addFiles(files);
    });

    els.photoGrid.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-action]');
      if (!button) return;
      const tile = button.closest('.photo');
      if (!tile) return;
      const index = Number(tile.dataset.index);
      const action = button.dataset.action;
      if (action === 'remove') {
        const removedId = state.photos[index]?.id;
        state.photos.splice(index, 1);
        if (state.selectedPhotoId === removedId) {
          state.selectedPhotoId =
            state.photos[index]?.id || state.photos[index - 1]?.id || '';
        }
        applyAutoPhotoPositions();
        renderPhotos();
        return;
      }
      if (action === 'left' && index > 0) {
        [state.photos[index - 1], state.photos[index]] = [state.photos[index], state.photos[index - 1]];
        applyAutoPhotoPositions();
        renderPhotos();
        return;
      }
      if (action === 'right' && index < state.photos.length - 1) {
        [state.photos[index + 1], state.photos[index]] = [state.photos[index], state.photos[index + 1]];
        applyAutoPhotoPositions();
        renderPhotos();
      }
    });

    els.photoGrid.addEventListener('input', (event) => {
      const input = event.target.closest('input[data-action="caption"]');
      if (!input) return;
      const tile = input.closest('.photo');
      if (!tile) return;
      const index = Number(tile.dataset.index);
      if (state.photos[index]) state.photos[index].caption = input.value;
    });

    els.photoAutoLayout.addEventListener('click', () => {
      applyAutoPhotoPositions(true);
      renderPhotos();
      toast('已按照片数量自动错落排布');
    });

    els.photoStage.addEventListener('focusin', (event) => {
      const pin = event.target.closest('.photo-pin');
      if (pin) selectPhoto(pin.dataset.photoId);
    });

    els.photoStage.addEventListener('pointerdown', (event) => {
      const pin = event.target.closest('.photo-pin');
      if (!pin || (event.pointerType === 'mouse' && event.button !== 0)) return;
      selectPhoto(pin.dataset.photoId);
      const rect = pin.getBoundingClientRect();
      photoDrag = {
        photoId: pin.dataset.photoId,
        pointerId: event.pointerId,
        offsetX: event.clientX - (rect.left + rect.width / 2),
        offsetY: event.clientY - (rect.top + rect.height / 2),
      };
      try {
        pin.setPointerCapture(event.pointerId);
      } catch (error) {
        /* 某些内置浏览器不支持 pointer capture，继续用当前事件坐标拖动 */
      }
      event.preventDefault();
    });

    els.photoStage.addEventListener('pointermove', (event) => {
      if (!photoDrag || event.pointerId !== photoDrag.pointerId) return;
      const rect = els.photoStage.getBoundingClientRect();
      const padX = rect.width * 0.08;
      const padY = rect.height * 0.09;
      const innerWidth = Math.max(rect.width - padX * 2, 1);
      const innerHeight = Math.max(rect.height - padY * 2, 1);
      const x = clampNumber(
        (event.clientX - photoDrag.offsetX - rect.left - padX) / innerWidth,
        0,
        1
      );
      const y = clampNumber(
        (event.clientY - photoDrag.offsetY - rect.top - padY) / innerHeight,
        0,
        1
      );
      setPhotoPosition(photoDrag.photoId, -90 + x * 180, (1 - y) * 100);
    });

    const finishPhotoDrag = (event) => {
      if (!photoDrag || event.pointerId !== photoDrag.pointerId) return;
      const pin = els.photoStage.querySelector(`[data-photo-id="${photoDrag.photoId}"]`);
      try {
        pin?.releasePointerCapture(event.pointerId);
      } catch (error) {
        /* 指针已由浏览器释放 */
      }
      photoDrag = null;
    };
    els.photoStage.addEventListener('pointerup', finishPhotoDrag);
    els.photoStage.addEventListener('pointercancel', finishPhotoDrag);

    els.photoStage.addEventListener('keydown', (event) => {
      const pin = event.target.closest('.photo-pin');
      if (!pin) return;
      const photo = state.photos.find((item) => item.id === pin.dataset.photoId);
      if (!photo) return;
      const step = event.shiftKey ? 10 : 3;
      if (event.key === 'ArrowLeft') {
        setPhotoPosition(photo.id, photo.angle - step, photo.height);
      } else if (event.key === 'ArrowRight') {
        setPhotoPosition(photo.id, photo.angle + step, photo.height);
      } else if (event.key === 'ArrowUp') {
        setPhotoPosition(photo.id, photo.angle, photo.height + step);
      } else if (event.key === 'ArrowDown') {
        setPhotoPosition(photo.id, photo.angle, photo.height - step);
      } else {
        return;
      }
      event.preventDefault();
    });

    els.photoAngle.addEventListener('input', () => {
      const photo = selectedPhoto();
      if (photo) setPhotoPosition(photo.id, els.photoAngle.value, photo.height);
    });

    els.photoHeight.addEventListener('input', () => {
      const photo = selectedPhoto();
      if (photo) setPhotoPosition(photo.id, photo.angle, els.photoHeight.value);
    });

    els.generateBtn.addEventListener('click', handleGenerate);
    els.previewBtn.addEventListener('click', handlePreview);
    els.resetBtn.addEventListener('click', resetAll);
    els.payMethodButtons.forEach((button) => {
      button.addEventListener('click', () => selectPayMethod(button.dataset.method));
    });
    els.payBack.addEventListener('click', () => {
      if (state.payConfirming) return;
      state.payQrToken += 1;
      state.payMethod = '';
      resetPayButton();
      setPayStep('method');
    });
    els.payPaid.addEventListener('click', handlePaid);
    $$('[data-close-pay]').forEach((node) => node.addEventListener('click', closePay));
    els.downloadAgain.addEventListener('click', () => {
      if (!state.resultBlob) return;
      downloadBlob(state.resultBlob, state.resultName);
    });

    $$('[data-close-result]').forEach((node) => node.addEventListener('click', closeResult));
    els.closePreview.addEventListener('click', closePreview);
    els.openPreview.addEventListener('click', openPreviewInNewTab);
    els.previewStatusOpen.addEventListener('click', openPreviewInNewTab);
    els.previewRetry.addEventListener('click', () => {
      if (!state.previewHtml) return;
      startPreviewFromScratch();
    });
    state.previewLoadHandler = onPreviewFrameLoad;
    els.previewFrame.addEventListener('load', state.previewLoadHandler);

    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (!els.pay.hidden) closePay();
      else if (!els.preview.hidden) closePreview();
      else if (!els.result.hidden) closeResult();
    });

    window.addEventListener('pagehide', () => {
      clearPreviewTimers();
      if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
    });
  }

  function init() {
    applyPayConfig(DEFAULT_PAY_CONFIG);
    void loadPayConfig();
    const restored = restoreDraft();
    renderPhotos();
    updateAllCounters();
    bindEvents();
    setTheme(state.theme, { persist: false });
    if (!els.title.value && els.recipient.value.trim()) syncAutoTitle();
    if (restored) setTimeout(() => toast('已恢复上次填写的内容'), 500);
    loadTemplate().catch(() => {
      /* 生成时再给出具体错误，避免页面一打开就弹错 */
    });
  }

  init();
})();
