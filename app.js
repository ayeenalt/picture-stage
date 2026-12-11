const $ = (selector) => document.querySelector(selector);
const board = $('#board');
const selectionMarquee = $('#selection-marquee');
const welcome = $('#board-welcome');
const toolbar = $('#object-toolbar');
const categoryIcons = { 'Places & Things': '⌖', People: '♧', 'Describing Words': '✦', 'Food and Drinks': '♨', 'Taste & Impressions': '♡', 'Sentence starters': 'T' };
const prompts = [
  { name: 'I live in _____.', group: 'Sentence starters', text: 'I live in _____.', kind: 'prompt' },
  { name: 'We have _____.', group: 'Sentence starters', text: 'We have _____.', kind: 'prompt' },
  { name: "It's _____.", group: 'Sentence starters', text: "It's _____.", kind: 'prompt' },
  { name: 'I like ____.', group: 'Sentence starters', text: 'I like ____.', kind: 'prompt' },
  { name: 'She is my _____.', group: 'Sentence starters', text: 'She is my _____.', kind: 'prompt' },
  { name: 'He is my _____.', group: 'Sentence starters', text: 'He is my _____.', kind: 'prompt' },
  { name: 'He is _____.', group: 'Sentence starters', text: 'He is _____.', kind: 'prompt' },
  { name: 'She is _____.', group: 'Sentence starters', text: 'She is _____.', kind: 'prompt' }
];

let catalog = [];
let activeCategory = 'Places & Things';
let objects = [];
let selectedIds = [];
let undoStack = [];
let redoStack = [];
let nextId = 1;
let snapEnabled = false;
let drag = null;
let toastTimer;

catalog = window.CARD_CATALOG || [];
buildCategories();
renderPalette();
$('#item-count').textContent = String(catalog.length);

function groups() {
  return ['Places & Things', 'People', 'Describing Words', 'Food and Drinks', 'Taste & Impressions', 'Sentence starters'];
}

function buildCategories() {
  const nav = $('#categories');
  nav.replaceChildren();
  for (const group of groups()) {
    const total = group === 'Sentence starters' ? prompts.length : catalog.filter((item) => item.group === group).length;
    const button = document.createElement('button');
    button.className = `category-button${group === activeCategory ? ' active' : ''}`;
    button.type = 'button';
    button.innerHTML = `<span class="category-emoji" aria-hidden="true">${categoryIcons[group]}</span><span>${group}</span><span class="category-total">${total}</span>`;
    button.addEventListener('click', () => {
      activeCategory = group;
      nav.querySelectorAll('.category-button').forEach((node) => node.classList.toggle('active', node === button));
      renderPalette();
    });
    nav.append(button);
  }
}

function renderPalette() {
  const query = $('#search').value.trim().toLocaleLowerCase();
  const source = activeCategory === 'Sentence starters' ? prompts : catalog.filter((item) => item.group === activeCategory);
  const filtered = source.filter((item) => item.name.toLocaleLowerCase().includes(query));
  const grid = $('#card-grid');
  grid.replaceChildren();
  if (!filtered.length) {
    const empty = document.createElement('p');
    empty.className = 'no-results';
    empty.textContent = 'No cards found. Try another search.';
    grid.append(empty);
    return;
  }
  for (const item of filtered) {
    const button = document.createElement('button');
    button.className = `palette-card${item.kind === 'prompt' ? ' prompt-card' : ''}`;
    button.type = 'button';
    button.title = `Add ${item.name} to the board`;
    if (item.src) {
      const image = document.createElement('img');
      image.src = item.src;
      image.alt = '';
      image.draggable = false;
      button.append(image);
    } else {
      const mark = document.createElement('span');
      mark.textContent = 'T  ↗';
      mark.style.cssText = 'font-size:20px;color:#bd9950;padding:9px 0';
      button.append(mark);
    }
    const label = document.createElement('span');
    label.textContent = item.name;
    button.append(label);
    button.addEventListener('click', () => addFromPalette(item));
    grid.append(button);
  }
}

function snapshot() {
  undoStack.push(JSON.stringify({ objects, selectedIds }));
  if (undoStack.length > 100) undoStack.shift();
  redoStack = [];
  updateHistoryButtons();
}

function restore(stackFrom, stackTo) {
  if (!stackFrom.length) return;
  stackTo.push(JSON.stringify({ objects, selectedIds }));
  const state = JSON.parse(stackFrom.pop());
  objects = state.objects;
  selectedIds = state.selectedIds.filter((id) => objects.some((object) => object.id === id));
  nextId = Math.max(0, ...objects.map((object) => Number(object.id) || 0)) + 1;
  renderObjects();
  updateHistoryButtons();
  setStatus('Changes restored');
}

function updateHistoryButtons() {
  $('#undo').disabled = undoStack.length === 0;
  $('#redo').disabled = redoStack.length === 0;
}

function makeObject(data) {
  return { id: nextId++, x: 0.5, y: 0.5, w: 126, h: 116, rotation: 0, locked: false, ...data };
}

function addFromPalette(item) {
  snapshot();
  const boardRect = board.getBoundingClientRect();
  const offset = (objects.length % 6) * 18;
  let object;
  if (item.kind === 'prompt') {
    object = makeObject({ type: 'text', text: item.text, x: Math.max(.08, .37 + offset / boardRect.width), y: Math.max(.08, .38 + offset / boardRect.height), w: 240, h: 66, color: 'ruled' });
  } else {
    object = makeObject({ type: 'image', name: item.name, src: item.src, x: Math.max(.06, .37 + offset / boardRect.width), y: Math.max(.06, .38 + offset / boardRect.height) });
  }
  objects.push(object);
  selectedIds = [object.id];
  renderObjects();
  setStatus(`${item.name} added`);
}

function addText(text = '') {
  const value = text || window.prompt('Write a sentence, label, or note:');
  if (!value || !value.trim()) return;
  snapshot();
  const object = makeObject({ type: 'text', text: value.trim(), x: .5, y: .46, w: 220, h: 72, color: 'yellow' });
  objects.push(object);
  selectedIds = [object.id];
  renderObjects();
  setStatus('Text added · double-click it to edit');
}

function renderObjects() {
  board.querySelectorAll('.board-object').forEach((node) => node.remove());
  objects.forEach((object, index) => {
    const node = document.createElement('div');
    node.className = `board-object ${object.type === 'text' ? `text-card${object.color === 'ruled' ? ' ruled-card' : ''}` : 'image-card'}${object.type === 'upload' ? ' uploaded' : ''}${selectedIds.includes(object.id) ? ' is-selected' : ''}${object.locked ? ' is-locked' : ''}`;
    node.dataset.id = object.id;
    node.setAttribute('role', 'button');
    node.setAttribute('aria-label', `${object.type === 'text' ? 'Text: ' + object.text : object.name}${object.locked ? ', locked' : ''}`);
    node.setAttribute('aria-pressed', selectedIds.includes(object.id) ? 'true' : 'false');
    node.style.left = `${object.x * 100}%`;
    node.style.top = `${object.y * 100}%`;
    node.style.width = `${object.w}px`;
    node.style.height = `${object.h}px`;
    node.style.transform = `translate(-50%, -50%) rotate(${object.rotation}deg)`;
    node.style.zIndex = String(index + 1);
    if (object.type === 'text') {
      node.textContent = object.text;
      node.title = 'Double-click to edit text';
      node.addEventListener('dblclick', (event) => {
        event.stopPropagation();
        const edited = window.prompt('Edit text:', object.text);
        if (edited !== null && edited.trim()) {
          snapshot(); object.text = edited.trim(); renderObjects();
        }
      });
    } else {
      const image = document.createElement('img');
      image.src = object.src;
      image.alt = object.name;
      image.draggable = false;
      node.append(image);
      if (object.type !== 'upload') {
        const caption = document.createElement('span');
        caption.className = 'object-caption';
        caption.textContent = object.name;
        node.append(caption);
      } else {
        const caption = document.createElement('span');
        caption.className = 'object-caption';
        caption.textContent = object.name;
        node.append(caption);
      }
    }
    node.addEventListener('pointerdown', startObjectDrag);
    node.addEventListener('click', (event) => event.stopPropagation());
    board.append(node);
  });
  welcome.hidden = objects.length > 0;
  updateSelectionUI();
}

function updateSelectionUI() {
  const selected = objects.filter((object) => selectedIds.includes(object.id));
  toolbar.hidden = selected.length === 0;
  $('#selection-label').textContent = `${selected.length} selected`;
  const lockButton = toolbar.querySelector('[data-action="lock"]');
  if (selected.length && selected.every((object) => object.locked)) {
    lockButton.textContent = '♧'; lockButton.title = 'Unlock'; lockButton.setAttribute('aria-label', 'Unlock');
  } else {
    lockButton.textContent = '♙'; lockButton.title = 'Lock'; lockButton.setAttribute('aria-label', 'Lock');
  }
}

function startObjectDrag(event) {
  if (event.button !== undefined && event.button !== 0) return;
  const id = Number(event.currentTarget.dataset.id);
  const object = objects.find((item) => item.id === id);
  if (!object) return;
  if (event.shiftKey || event.ctrlKey || event.metaKey) {
    selectedIds = selectedIds.includes(id) ? selectedIds.filter((value) => value !== id) : [...selectedIds, id];
    renderObjects();
    if (!selectedIds.includes(id)) return;
  } else if (!selectedIds.includes(id)) {
    selectedIds = [id];
    renderObjects();
  }
  updateSelectionUI();
  if (selectedIds.includes(id) && selectedIds.some((selectedId) => objects.find((item) => item.id === selectedId)?.locked)) return;
  snapshot();
  const rect = board.getBoundingClientRect();
  const moving = objects.filter((item) => selectedIds.includes(item.id));
  drag = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, width: rect.width, height: rect.height, items: moving.map((item) => ({ id: item.id, x: item.x, y: item.y })) };
  event.currentTarget.setPointerCapture(event.pointerId);
  event.preventDefault();
  event.currentTarget.onpointermove = moveObjects;
  event.currentTarget.onpointerup = finishObjectDrag;
  event.currentTarget.onpointercancel = finishObjectDrag;
}

function moveObjects(event) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  const dx = (event.clientX - drag.startX) / drag.width;
  const dy = (event.clientY - drag.startY) / drag.height;
  for (const start of drag.items) {
    const object = objects.find((item) => item.id === start.id);
    if (!object) continue;
    object.x = Math.max(0, Math.min(1, start.x + dx));
    object.y = Math.max(0, Math.min(1, start.y + dy));
    const node = board.querySelector(`[data-id="${object.id}"]`);
    if (node) { node.style.left = `${object.x * 100}%`; node.style.top = `${object.y * 100}%`; }
  }
}

function finishObjectDrag(event) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  if (snapEnabled) {
    const rect = board.getBoundingClientRect();
    for (const start of drag.items) {
      const object = objects.find((item) => item.id === start.id);
      if (!object) continue;
      const px = Math.round(object.x * rect.width / 24) * 24;
      const py = Math.round(object.y * rect.height / 24) * 24;
      object.x = Math.max(0, Math.min(1, px / rect.width));
      object.y = Math.max(0, Math.min(1, py / rect.height));
    }
  }
  const node = event.currentTarget;
  node.onpointermove = null; node.onpointerup = null; node.onpointercancel = null;
  drag = null;
  renderObjects();
}

board.addEventListener('pointerdown', (event) => {
  if (event.target !== board) return;
  if (!event.shiftKey && !event.ctrlKey && !event.metaKey) {
    selectedIds = [];
    updateSelectionUI();
    renderObjects();
    return;
  }
  const rect = board.getBoundingClientRect();
  drag = { marquee: true, pointerId: event.pointerId, startX: event.clientX - rect.left, startY: event.clientY - rect.top, rect };
  selectionMarquee.hidden = false;
  selectionMarquee.style.left = `${drag.startX}px`; selectionMarquee.style.top = `${drag.startY}px`;
  selectionMarquee.style.width = '0'; selectionMarquee.style.height = '0';
  board.setPointerCapture(event.pointerId);
  event.preventDefault();
});
board.addEventListener('pointermove', (event) => {
  if (!drag?.marquee || event.pointerId !== drag.pointerId) return;
  const x = event.clientX - drag.rect.left, y = event.clientY - drag.rect.top;
  selectionMarquee.style.left = `${Math.min(x, drag.startX)}px`;
  selectionMarquee.style.top = `${Math.min(y, drag.startY)}px`;
  selectionMarquee.style.width = `${Math.abs(x - drag.startX)}px`;
  selectionMarquee.style.height = `${Math.abs(y - drag.startY)}px`;
});
board.addEventListener('pointerup', (event) => {
  if (!drag?.marquee || event.pointerId !== drag.pointerId) return;
  const box = selectionMarquee.getBoundingClientRect();
  const hits = [...board.querySelectorAll('.board-object')].filter((node) => {
    const r = node.getBoundingClientRect();
    return r.right >= box.left && r.left <= box.right && r.bottom >= box.top && r.top <= box.bottom;
  }).map((node) => Number(node.dataset.id));
  selectedIds = [...new Set([...selectedIds, ...hits])];
  selectionMarquee.hidden = true;
  drag = null;
  renderObjects();
});

function operate(action) {
  const selected = objects.filter((object) => selectedIds.includes(object.id));
  if (!selected.length) return;
  snapshot();
  const rect = board.getBoundingClientRect();
  if (action === 'enlarge' || action === 'shrink') {
    const factor = action === 'enlarge' ? 1.12 : .89;
    selected.forEach((object) => { object.w = Math.max(45, Math.min(500, object.w * factor)); object.h = Math.max(35, Math.min(450, object.h * factor)); });
  } else if (action === 'rotate-left' || action === 'rotate-right') {
    const amount = action === 'rotate-left' ? -15 : 15;
    selected.forEach((object) => { object.rotation = (object.rotation + amount) % 360; });
  } else if (action.startsWith('align-')) {
    alignObjects(action.slice(6), selected, rect);
  } else if (action === 'duplicate') {
    const copies = selected.map((object) => ({ ...object, id: nextId++, x: Math.min(.98, object.x + .025), y: Math.min(.98, object.y + .03), locked: false }));
    objects.push(...copies); selectedIds = copies.map((object) => object.id);
  } else if (action === 'delete') {
    objects = objects.filter((object) => !selectedIds.includes(object.id)); selectedIds = [];
  } else if (action === 'lock') {
    const shouldLock = !selected.every((object) => object.locked);
    selected.forEach((object) => { object.locked = shouldLock; });
  } else if (action === 'forward' || action === 'backward') {
    const moving = objects.filter((object) => selectedIds.includes(object.id));
    const rest = objects.filter((object) => !selectedIds.includes(object.id));
    objects = action === 'forward' ? [...rest, ...moving] : [...moving, ...rest];
  }
  renderObjects();
  setStatus(action === 'delete' ? 'Selection removed' : 'Board updated');
}

function alignObjects(direction, selected, rect) {
  if (selected.length === 1) {
    const object = selected[0];
    if (direction === 'left') object.x = object.w / 2 / rect.width;
    if (direction === 'right') object.x = 1 - object.w / 2 / rect.width;
    if (direction === 'center') object.x = .5;
    if (direction === 'top') object.y = object.h / 2 / rect.height;
    if (direction === 'middle') object.y = .5;
    if (direction === 'bottom') object.y = 1 - object.h / 2 / rect.height;
    return;
  }
  const coords = selected.map((object) => ({ object, x: object.x * rect.width, y: object.y * rect.height, halfW: object.w / 2, halfH: object.h / 2 }));
  const left = Math.min(...coords.map((item) => item.x - item.halfW));
  const right = Math.max(...coords.map((item) => item.x + item.halfW));
  const top = Math.min(...coords.map((item) => item.y - item.halfH));
  const bottom = Math.max(...coords.map((item) => item.y + item.halfH));
  const centerX = coords.reduce((sum, item) => sum + item.x, 0) / coords.length;
  const centerY = coords.reduce((sum, item) => sum + item.y, 0) / coords.length;
  coords.forEach(({ object, halfW, halfH }) => {
    if (direction === 'left') object.x = (left + halfW) / rect.width;
    if (direction === 'right') object.x = (right - halfW) / rect.width;
    if (direction === 'center') object.x = centerX / rect.width;
    if (direction === 'top') object.y = (top + halfH) / rect.height;
    if (direction === 'middle') object.y = centerY / rect.height;
    if (direction === 'bottom') object.y = (bottom - halfH) / rect.height;
  });
}

$('#object-toolbar').addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (button) operate(button.dataset.action);
});
$('#undo').addEventListener('click', () => restore(undoStack, redoStack));
$('#redo').addEventListener('click', () => restore(redoStack, undoStack));
$('#add-text').addEventListener('click', () => addText());
$('#search').addEventListener('input', renderPalette);
$('#paper-style').addEventListener('change', (event) => {
  board.className = `board paper-${event.target.value}`;
  renderObjects();
});
$('#snap-toggle').addEventListener('click', (event) => {
  snapEnabled = !snapEnabled;
  event.currentTarget.setAttribute('aria-pressed', String(snapEnabled));
  setStatus(snapEnabled ? 'Grid snapping on · 24 px' : 'Grid snapping off');
});

$('#upload-image').addEventListener('click', () => $('#image-input').click());
$('#image-input').addEventListener('change', (event) => {
  const files = [...event.target.files];
  if (!files.length) return;
  let remaining = files.length;
  snapshot();
  for (const file of files) {
    if (!file.type.startsWith('image/')) { remaining--; continue; }
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const ratio = image.naturalWidth / image.naturalHeight || 1;
        const w = Math.min(180, image.naturalWidth), h = Math.max(50, Math.min(180, w / ratio));
        const object = makeObject({ type: 'upload', name: file.name, src: reader.result, w, h, x: .5, y: .5 });
        objects.push(object); selectedIds = [object.id];
        if (--remaining === 0) renderObjects();
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  }
  if (!files.some((file) => file.type.startsWith('image/'))) setToast('Choose an image file to add it.');
  event.target.value = '';
});

function saveBoard() {
  const payload = { format: 'sentence-board', version: 1, savedAt: new Date().toISOString(), objects, paper: $('#paper-style').value };
  try { localStorage.setItem('places-people-food-board', JSON.stringify(payload)); } catch { /* The downloaded copy still works if browser storage is full. */ }
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = 'my-sentence-board.json'; link.click();
  URL.revokeObjectURL(url);
  setToast('Board saved to this device and downloaded.');
}

function loadBoardData(payload) {
  if (!payload || payload.format !== 'sentence-board' || !Array.isArray(payload.objects)) throw new Error('This file is not a saved sentence board.');
  snapshot();
  objects = payload.objects.filter((item) => item && ['text', 'image', 'upload'].includes(item.type) && typeof item.x === 'number' && typeof item.y === 'number');
  selectedIds = [];
  if (['dots', 'grid', 'ruled', 'plain'].includes(payload.paper)) {
    $('#paper-style').value = payload.paper;
    board.className = `board paper-${payload.paper}`;
  }
  nextId = Math.max(0, ...objects.map((item) => Number(item.id) || 0)) + 1;
  renderObjects();
  setToast('Saved board loaded.');
}

$('#save-board').addEventListener('click', saveBoard);
$('#load-board').addEventListener('click', () => $('#load-input').click());
$('#load-input').addEventListener('change', async (event) => {
  const file = event.target.files[0]; if (!file) return;
  try { loadBoardData(JSON.parse(await file.text())); }
  catch (error) { setToast(error.message || 'Could not load this board.'); }
  event.target.value = '';
});
$('#clear-board').addEventListener('click', () => {
  if (!objects.length || !window.confirm('Clear every object from this board? This can be undone.')) return;
  snapshot(); objects = []; selectedIds = []; renderObjects(); setToast('Board cleared.');
});

document.addEventListener('keydown', (event) => {
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); restore(undoStack, redoStack); }
  else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); restore(redoStack, undoStack); }
  else if (!typing && (event.key === 'Delete' || event.key === 'Backspace')) operate('delete');
  else if (event.key === 'Escape' && selectedIds.length) { selectedIds = []; renderObjects(); }
});

function setStatus(text) { $('#status-text').textContent = text; }
function setToast(text) {
  const toast = $('#toast'); toast.textContent = text; toast.classList.add('visible');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('visible'), 2600);
}

updateHistoryButtons();
renderObjects();

