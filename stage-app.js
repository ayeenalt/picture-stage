const $ = (selector) => document.querySelector(selector);
const stagePanels = { a: $('#stage-a') };
const cardTray = $('#shape-tray') || $('#card-tray');
const tabBar = $('#category-tabs');
const statusText = $('#connection-status');
const toast = $('#toast');
const teacherLockButton = $('#teacher-lock');
const teacherClearButton = $('#teacher-clear');
const teacherModeButton = $('#teacher-mode');
const shapeStudio = Boolean(window.SHAPE_STUDIO);
const firebaseConfig = window.FIREBASE_CONFIG || {};
let teacherLoginEmail = firebaseConfig.teacherEmail || '';
sessionStorage.removeItem('picture-stage-teacher-email');

const defaultCategories = [
  { id: 'Places & Things', label: 'Places & Things', icon: '⌖', color: '#3786e8' },
  { id: 'People', label: 'People', icon: '♙', color: '#f39a3c' },
  { id: 'Describing Words', label: 'Describing Words', icon: '✦', color: '#e9b72e' },
  { id: 'Food and Drinks', label: 'Food and Drinks', icon: '◒', color: '#e85d5d' },
  { id: 'Taste & Impressions', label: 'Taste & Impressions', icon: '☺', color: '#47a879' },
  { id: 'Sentence starters', label: 'Sentence starters', icon: 'Aa', color: '#8a69c7' }
];
const sentenceStarters = [
  'I live in _____.', 'We have _____.', "It's _____.", 'I like ____.',
  'She is my _____.', 'He is my _____.', 'He is _____.', 'She is _____.'
].map((text) => ({ name: text, text, group: 'Sentence starters', kind: 'prompt' }));
const categories = window.STAGE_CATEGORIES || defaultCategories;

const tastes = new Set(['bitter', 'sweet', 'salty', 'sour', 'spicy', 'delicious', 'soft', 'hard', 'cold', 'hot']);
const catalog = window.CARD_CATALOG || [];
const stageId = window.STAGE_ID || firebaseConfig.experimentalStageId || 'classroom-35';
const stageLockId = stageId === 'main' ? 'stage' : stageId;
const groups = window.STAGE_GROUPS || [];
const templateGroup = { id: 'template-stage', number: 'T', name: 'Teacher Template' };
let teacherUserActive = false;
let stageItemCounts = {};
const stageItems = new Map();
const firebaseConfigured = ['apiKey', 'authDomain', 'projectId', 'appId']
  .every((key) => typeof firebaseConfig[key] === 'string' && firebaseConfig[key].trim());
const previewAuthorId = getOrCreateLocalId();
let activeCategory = categories[0].id;
let authorId = previewAuthorId;
let firestore;
let firebaseAuth;
let stageCollection;
let unsubscribeStage;
let unsubscribeLock;
let dragState = null;
let toastTimeout;
let teacherMode = false;
let stageLocked = false;
let teacherEditApp;
let teacherEditAuth;
let teacherEditCollection;
let selectedShapeId = null;
let selectedFill = (window.SHAPE_COLORS && window.SHAPE_COLORS[0].value) || '#3786e8';
let authFlowStarted = false;
let guestExpired = false;
let guestExpiryTimer;
let guestJoinTimeout;
let currentGuestLink = '';
let currentGuestLinkExpiresAt = 0;
let guestLinkExpiryTimer;
let stageConfig = {};
let unsubscribeStageConfig;
let unsubscribeStageOverview;
const pageParams = new URLSearchParams(window.location.search);
const guestLink = pageParams.has('guest');
const allStagesGuestLink = guestLink && pageParams.get('scope') === 'all';
let activeGroupId = pageParams.get('group') || '';
const activePanel = 'a';
if (guestLink) {
  $('#app-access-screen h2').textContent = 'Joining as a guest...';
  $('#app-access-screen p').textContent = 'Connecting you to the shared stages. Please wait.';
} else {
  $('#app-access-screen h2').textContent = 'Teacher sign-in required';
  $('#app-access-screen p').textContent = 'Teacher: sign in to open the stages. Guests: use the link created by the teacher.';
  $('#host-sign-in-start').hidden = false;
  $('#host-email').value = teacherLoginEmail;
}

function getOrCreateLocalId() {
  const key = 'picture-stage-author-id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = `preview-${createId()}`;
    localStorage.setItem(key, id);
  }
  return id;
}

function createId() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    return window.crypto.randomUUID();
  }
  const values = new Uint8Array(16);
  window.crypto.getRandomValues(values);
  return Array.from(values, (value) => value.toString(16).padStart(2, '0')).join('');
}

function cardsFor(categoryId) {
  if (categoryId === 'Sentence starters') return sentenceStarters;
  return catalog.filter((card) => card.group === categoryId);
}

function renderTabs() {
  if (shapeStudio && tabBar) { tabBar.hidden = true; return; }
  tabBar.replaceChildren();
  categories.forEach((category) => {
    const button = document.createElement('button');
    button.className = 'category-tab';
    button.type = 'button';
    button.dataset.category = category.id;
    button.style.setProperty('--tab-color', category.color);
    button.setAttribute('aria-pressed', String(category.id === activeCategory));
    button.innerHTML = `<span class="tab-icon" aria-hidden="true">${category.icon}</span><span>${category.label}</span>`;
    button.addEventListener('click', () => {
      activeCategory = category.id;
      renderTabs();
      renderCardTray();
    });
    tabBar.append(button);
  });
}

function renderCardTray() {
  cardTray.replaceChildren();
  const cards = cardsFor(activeCategory);
  if (!cards.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-tray';
    empty.textContent = 'More picture cards can be added here.';
    cardTray.append(empty);
    return;
  }
  cards.forEach((card) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `picture-choice${shapeStudio ? ' shape-choice' : ''}`;
    button.disabled = stageLocked && !teacherMode;
    button.title = button.disabled ? 'The teacher has locked the stage' : `Add ${card.name} to the stage`;
    if (card.kind === 'prompt') {
      const prompt = document.createElement('span');
      prompt.className = 'prompt-choice';
      prompt.textContent = card.text;
      button.append(prompt);
    } else {
      const image = document.createElement('img');
      image.src = shapeStudio ? window.shapeSvg(card.shape, selectedFill) : card.src;
      image.alt = '';
      image.draggable = false;
      image.addEventListener('error', () => {
        button.disabled = true;
        button.title = `Could not load ${card.name}`;
      });
      button.append(image);
    }
    const label = document.createElement('span');
    label.textContent = card.name;
    button.append(label);
    button.addEventListener('click', () => addCard(card));
    cardTray.append(button);
  });
}

function renderStage() {
  Object.values(stagePanels).forEach((panel) => panel.querySelectorAll('.stage-piece').forEach((piece) => piece.remove()));
  const ordered = Array.from(stageItems.values()).sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
  ordered.forEach((item) => {
    const itemPanel = stagePanels.a;
    const piece = document.createElement('div');
    const mine = item.authorId === authorId;
    const canEdit = teacherMode || (mine && !stageLocked);
    piece.className = `stage-piece${canEdit ? ' is-mine' : ' is-locked'}${shapeStudio && selectedShapeId === item.id ? ' is-selected' : ''}`;
    piece.dataset.id = item.id;
    piece.style.left = `${item.x}%`;
    piece.style.top = `${item.y}%`;
    piece.style.width = `${item.width}%`;
    piece.setAttribute('aria-label', `${item.name}${mine ? ', yours; movable' : teacherMode ? ', teacher editable' : ', view only'}`);

    let image;
    if (item.kind === 'prompt') {
      image = document.createElement('span');
      image.className = 'stage-prompt';
      image.textContent = item.text || item.name;
    } else {
      image = document.createElement('img');
      image.src = item.src;
      image.alt = item.name;
      image.draggable = false;
      if (shapeStudio) image.style.transform = `rotate(${item.rotation || 0}deg)`;
    }
    piece.append(image);

    if (shapeStudio) {
      piece.addEventListener('pointerdown', (event) => {
        selectedShapeId = item.id;
        updateShapeToolState();
        if (canEdit && (event.target === piece || event.target === image)) beginDrag(event, item, 'move');
        else renderStage();
      });
    } else if (canEdit) {
      if (mine) {
      const deleteButton = document.createElement('button');
      deleteButton.type = 'button';
      deleteButton.className = 'piece-delete';
      deleteButton.setAttribute('aria-label', `${teacherMode && !mine ? 'Teacher remove' : 'Remove'} ${item.name}`);
      deleteButton.textContent = 'x';
      deleteButton.addEventListener('pointerdown', (event) => event.stopPropagation());
      deleteButton.addEventListener('click', (event) => {
        event.stopPropagation();
        removeItem(item.id);
      });
      piece.append(deleteButton);
      }

      const resizeHandle = document.createElement('button');
      resizeHandle.type = 'button';
      resizeHandle.className = 'piece-resize';
      resizeHandle.setAttribute('aria-label', `Resize ${item.name}`);
      resizeHandle.title = 'Drag to resize';
      resizeHandle.addEventListener('pointerdown', (event) => beginDrag(event, item, 'resize'));
      piece.append(resizeHandle);
      piece.addEventListener('pointerdown', (event) => {
        if (event.target === piece || event.target === image) beginDrag(event, item, 'move');
      });
    }
    itemPanel.append(piece);
  });
  Object.entries(stagePanels).forEach(([panelId, panel]) => {
    const empty = $(`#stage-empty-${panelId}`);
    empty.hidden = ordered.length > 0;
    panel.dataset.active = 'true';
  });
  if (shapeStudio) updateShapeToolState();
}

async function addCard(card) {
  const offset = (stageItems.size % 7) * 2.2;
  const writeUser = stageCollection && window.firebase ? firebase.auth().currentUser : null;
  if (stageCollection && !writeUser) {
    showToast('Your session ended. Reload the page and reopen the guest link.');
    return;
  }
  const item = {
    name: card.name,
    src: card.kind === 'prompt' ? '' : (shapeStudio ? window.shapeSvg(card.shape, selectedFill) : card.src),
    ...(card.kind === 'prompt' ? { kind: 'prompt', text: card.text } : {}),
    ...(shapeStudio ? { shape: card.shape, fill: selectedFill, rotation: 0 } : {}),
    x: Math.max(2, Math.min(78, 35 + offset)),
    y: Math.max(3, Math.min(72, 31 + offset)),
    width: 18,
    authorId: writeUser ? writeUser.uid : authorId,
    groupId: activeGroupId,
    panel: activePanel
  };
  try {
    const collection = stageCollection;
    if (collection) {
      const reference = collection.doc();
      await reference.set({ ...item, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
      if (shapeStudio) selectedShapeId = reference.id;
    } else {
      item.id = `local-${createId()}`;
      item.createdAtMs = Date.now();
      stageItems.set(item.id, item);
      savePreviewGroup();
      if (shapeStudio) selectedShapeId = item.id;
      renderStage();
      setStatus('Preview only · Firebase setup needed', 'preview');
    }
  } catch (error) {
    showToast(`Could not add picture: ${error.message}`);
    console.error('Could not add picture to the stage.', error);
  }
}

function beginDrag(event, item, mode) {
  if (event.button !== undefined && event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();
  const panel = event.currentTarget.closest('.panel-stage');
  if (!panel) return;
  const rect = panel.getBoundingClientRect();
  dragState = {
    id: item.id,
    pointerId: event.pointerId,
    mode,
    startX: event.clientX,
    startY: event.clientY,
    startLeft: item.x,
    startTop: item.y,
    startWidth: item.width,
    stageWidth: rect.width,
    stageHeight: rect.height,
    element: event.currentTarget.closest('.stage-piece')
  };
  event.currentTarget.setPointerCapture(event.pointerId);
  event.currentTarget.addEventListener('pointermove', movePiece);
  event.currentTarget.addEventListener('pointerup', endDrag, { once: true });
  event.currentTarget.addEventListener('pointercancel', endDrag, { once: true });
}

function movePiece(event) {
  if (!dragState || event.pointerId !== dragState.pointerId) return;
  const item = stageItems.get(dragState.id);
  if (!item) return;
  const dx = (event.clientX - dragState.startX) / dragState.stageWidth * 100;
  const dy = (event.clientY - dragState.startY) / dragState.stageHeight * 100;
  if (dragState.mode === 'resize') {
    item.width = Math.round(Math.max(8, Math.min(36, dragState.startWidth + dx)) * 10) / 10;
  } else {
    item.x = Math.round(Math.max(0, Math.min(100 - item.width, dragState.startLeft + dx)) * 10) / 10;
    item.y = Math.round(Math.max(0, Math.min(88, dragState.startTop + dy)) * 10) / 10;
  }
  const element = dragState.element;
  element.style.left = `${item.x}%`;
  element.style.top = `${item.y}%`;
  element.style.width = `${item.width}%`;
}

async function endDrag(event) {
  if (!dragState || event.pointerId !== dragState.pointerId) return;
  const { id, element } = dragState;
  dragState = null;
  element.removeEventListener('pointermove', movePiece);
  const item = stageItems.get(id);
  const collection = teacherMode && teacherEditCollection ? teacherEditCollection : stageCollection;
  if (!item || !collection) return;
  try {
    await collection.doc(id).update({ x: item.x, y: item.y, width: item.width });
  } catch (error) {
    showToast(`Could not save picture position: ${error.message}`);
    console.error('Could not save picture position.', error);
  }
}

async function removeItem(id) {
  const item = stageItems.get(id);
  if (!item || (item.authorId !== authorId && !teacherMode)) return;
  const collection = teacherMode && teacherEditCollection ? teacherEditCollection : stageCollection;
  try {
    if (collection) {
      await collection.doc(id).delete();
    } else {
      stageItems.delete(id);
      renderStage();
    }
    if (selectedShapeId === id) selectedShapeId = null;
  } catch (error) {
    showToast(`Could not remove picture: ${error.message}`);
    console.error('Could not remove picture from the stage.', error);
  }
}

function selectedShape() {
  const item = selectedShapeId ? stageItems.get(selectedShapeId) : null;
  if (!item) return null;
  return teacherMode || (item.authorId === authorId && !stageLocked) ? item : null;
}

function updateShapeToolState() {
  if (!shapeStudio) return;
  const enabled = Boolean(selectedShape());
  ['shape-smaller', 'shape-bigger', 'shape-left', 'shape-right', 'shape-duplicate', 'shape-delete']
    .forEach((id) => { const button = $(`#${id}`); if (button) button.disabled = !enabled; });
  document.querySelectorAll('.color-choice').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.color === selectedFill));
  });
}

async function saveShapeChanges(item, changes) {
  const collection = teacherMode && teacherEditCollection ? teacherEditCollection : stageCollection;
  if (!item || !collection) return;
  Object.assign(item, changes);
  renderStage();
  try {
    await collection.doc(item.id).update(changes);
  } catch (error) {
    showToast(`Could not save shape change: ${error.message}`);
    console.error('Could not save shape changes.', error);
  }
}

function renderShapePalette() {
  const palette = $('#color-palette');
  if (!shapeStudio || !palette) return;
  palette.replaceChildren();
  (window.SHAPE_COLORS || []).forEach((color) => {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'color-choice'; button.dataset.color = color.value;
    button.style.backgroundColor = color.value; button.title = color.name; button.setAttribute('aria-label', color.name);
    button.addEventListener('click', () => {
      selectedFill = color.value;
      const item = selectedShape();
      updateShapeToolState();
      if (item) saveShapeChanges(item, { fill: color.value, src: window.shapeSvg(item.shape, color.value) });
      else renderCardTray();
    });
    palette.append(button);
  });
  const getSelected = selectedShape;
  $('#shape-smaller').addEventListener('click', () => { const item = getSelected(); if (item) saveShapeChanges(item, { width: Math.max(8, Math.round((item.width - 2) * 10) / 10) }); });
  $('#shape-bigger').addEventListener('click', () => { const item = getSelected(); if (item) saveShapeChanges(item, { width: Math.min(36, Math.round((item.width + 2) * 10) / 10) }); });
  $('#shape-left').addEventListener('click', () => { const item = getSelected(); if (item) saveShapeChanges(item, { rotation: ((item.rotation || 0) - 15 + 360) % 360 }); });
  $('#shape-right').addEventListener('click', () => { const item = getSelected(); if (item) saveShapeChanges(item, { rotation: ((item.rotation || 0) + 15) % 360 }); });
  $('#shape-delete').addEventListener('click', () => { if (selectedShape()) removeItem(selectedShapeId); });
  $('#shape-duplicate').addEventListener('click', async () => {
    const item = getSelected();
    if (!item) return;
    const teacherUser = teacherMode && teacherEditAuth ? teacherEditAuth.currentUser : null;
    const collection = teacherUser && teacherEditCollection ? teacherEditCollection : stageCollection;
    if (!collection) return;
    const copy = { name: item.name, shape: item.shape, fill: item.fill || selectedFill, src: item.src,
      x: Math.min(90, item.x + 4), y: Math.min(85, item.y + 4), width: item.width,
      rotation: item.rotation || 0, authorId: teacherUser ? teacherUser.uid : authorId,
      createdAt: firebase.firestore.FieldValue.serverTimestamp() };
    try { const reference = collection.doc(); await reference.set(copy); selectedShapeId = reference.id; }
    catch (error) { showToast(`Could not duplicate shape: ${error.message}`); }
  });
}

async function clearStage() {
  if (!firebaseConfigured || !firestore) {
    showToast('Connect Firebase before clearing the shared stage.');
    return;
  }
  const password = await requestTeacherPassword('Clear the shared stage?', 'Clear Stage');
  if (password === null) return;
  if (!password) {
    showToast('Enter the teacher password to continue.');
    return;
  }

  let teacherApp;
  try {
    teacherApp = firebase.apps.find((app) => app.name === 'teacher-clear')
      || firebase.initializeApp(firebaseConfig, 'teacher-clear');
    const teacherAuth = teacherApp.auth();
    await teacherAuth.signInWithEmailAndPassword(teacherLoginEmail, password);
    const teacherItems = teacherApp.firestore().collection('stages').doc(stageId).collection('items');
    let remaining = await teacherItems.where('groupId', '==', activeGroupId).get();
    while (!remaining.empty) {
      const batch = teacherApp.firestore().batch();
      remaining.docs.slice(0, 450).forEach((document) => batch.delete(document.ref));
      await batch.commit();
      remaining = await teacherItems.where('groupId', '==', activeGroupId).get();
    }
    await teacherAuth.signOut();
    showToast('Stage cleared for everyone.');
  } catch (error) {
    if (teacherApp) {
      try {
        await teacherApp.auth().signOut();
      } catch (signOutError) {
        console.error('Could not sign out the teacher session.', signOutError);
      }
    }
    showToast(error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential'
      ? 'That teacher password did not work.'
      : `Could not clear stage: ${error.message}`);
    console.error('Could not clear shared stage.', error);
  }
}

async function toggleTeacherMode() {
  if (teacherMode) {
    try {
      await teacherEditAuth.signOut();
    } catch (error) {
      console.error('Could not end teacher mode cleanly.', error);
    }
    teacherMode = false;
    teacherEditCollection = null;
    teacherModeButton.textContent = 'Teacher mode';
    teacherModeButton.setAttribute('aria-pressed', 'false');
    teacherModeButton.classList.remove('is-active');
    renderStage();
    renderCardTray();
    showToast('Teacher mode is off.');
    return;
  }
  if (!firebaseConfigured || !window.firebase) {
    showToast('Connect Firebase before turning on teacher mode.');
    return;
  }

  const password = await requestTeacherPassword('Turn on teacher mode', 'Unlock');
  if (password === null) return;
  if (!password) {
    showToast('Enter the teacher password to continue.');
    return;
  }

  try {
    teacherEditApp = firebase.apps.find((app) => app.name === 'teacher-edit')
      || firebase.initializeApp(firebaseConfig, 'teacher-edit');
    teacherEditAuth = teacherEditApp.auth();
    await teacherEditAuth.setPersistence(firebase.auth.Auth.Persistence.NONE);
    await teacherEditAuth.signInWithEmailAndPassword(teacherLoginEmail, password);
    teacherEditCollection = teacherEditApp.firestore().collection('stages').doc(stageId).collection('items');
    teacherMode = true;
    teacherModeButton.textContent = 'Exit teacher mode';
    teacherModeButton.setAttribute('aria-pressed', 'true');
    teacherModeButton.classList.add('is-active');
    renderStage();
    renderCardTray();
    showToast('Teacher mode is on. You can organize every picture.');
  } catch (error) {
    if (teacherEditAuth) {
      try {
        await teacherEditAuth.signOut();
      } catch (signOutError) {
        console.error('Could not sign out after teacher mode failed.', signOutError);
      }
    }
    showToast(error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential'
      ? 'That teacher password did not work.'
      : `Could not turn on teacher mode: ${error.message}`);
    console.error('Could not turn on teacher mode.', error);
  }
}

async function toggleStageLock() {
  if (!firebaseConfigured || !firestore) {
    showToast('Connect Firebase before changing the stage lock.');
    return;
  }

  const nextLocked = !stageLocked;
  let actionAuth = teacherMode && teacherEditAuth && teacherEditAuth.currentUser ? teacherEditAuth : null;
  let actionApp = actionAuth ? teacherEditApp : null;
  let temporarySignIn = false;

  if (!actionAuth) {
    const password = await requestTeacherPassword(
      nextLocked ? 'Lock the shared stage?' : 'Unlock the shared stage?',
      nextLocked ? 'Lock Stage' : 'Unlock Stage'
    );
    if (password === null) return;
    if (!password) {
      showToast('Enter the teacher password to continue.');
      return;
    }
    try {
      actionApp = firebase.apps.find((app) => app.name === 'teacher-lock')
        || firebase.initializeApp(firebaseConfig, 'teacher-lock');
      actionAuth = actionApp.auth();
      await actionAuth.setPersistence(firebase.auth.Auth.Persistence.NONE);
      await actionAuth.signInWithEmailAndPassword(teacherLoginEmail, password);
      temporarySignIn = true;
    } catch (error) {
      if (actionAuth) await actionAuth.signOut().catch(() => {});
      showToast(error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential'
        ? 'That teacher password did not work.'
        : `Could not change stage lock: ${error.message}`);
      return;
    }
  }

  try {
    await actionApp.firestore().collection('settings').doc(stageLockId).set({
      locked: nextLocked,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    showToast(nextLocked ? 'Stage locked. Students can view but not change it.' : 'Stage unlocked for students.');
  } catch (error) {
    showToast(`Could not change stage lock: ${error.message}`);
    console.error('Could not change the shared stage lock.', error);
  } finally {
    if (temporarySignIn && actionAuth) {
      await actionAuth.signOut().catch((error) => console.error('Could not sign out after changing the stage lock.', error));
    }
  }
}

function updateLiveStageStatus() {
  teacherLockButton.textContent = stageLocked ? 'Unlock stage' : 'Lock stage';
  teacherLockButton.setAttribute('aria-pressed', String(stageLocked));
  teacherLockButton.title = stageLocked
    ? 'Students can view the stage but cannot change it'
    : 'Stop students from changing the stage';
  const count = stageItems.size;
  const pictures = `${count} picture${count === 1 ? '' : 's'}`;
  setStatus(stageLocked ? `Stage locked · ${pictures}` : `Live stage · ${pictures}`, stageLocked ? 'locked' : 'online');
}

function requestTeacherPassword(title, confirmLabel) {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'password-dialog';
    dialog.setAttribute('aria-labelledby', 'teacher-password-title');
    dialog.innerHTML = `
      <form class="password-dialog-form">
        <h2 id="teacher-password-title">${title}</h2>
        ${teacherLoginEmail ? '' : '<label for="teacher-email-input">Teacher account email</label><input id="teacher-email-input" name="email" type="email" autocomplete="username" required />'}
        <label for="teacher-password-input">Teacher account password</label>
        <input id="teacher-password-input" name="password" type="password" autocomplete="current-password" required />
        <div class="password-dialog-actions">
          <button class="password-cancel" type="button">Cancel</button>
          <button class="password-confirm" type="submit">${confirmLabel}</button>
        </div>
      </form>`;

    const input = dialog.querySelector('[name="password"]');
    dialog.querySelector('.password-cancel').addEventListener('click', () => dialog.close('cancel'));
    dialog.querySelector('form').addEventListener('submit', (event) => {
      event.preventDefault();
      const emailInput = dialog.querySelector('[name="email"]');
      if (emailInput) {
        teacherLoginEmail = emailInput.value.trim();
      }
      dialog.close('confirm');
    });
    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'confirm' ? input.value : null);
      dialog.remove();
    }, { once: true });

    document.body.append(dialog);
    dialog.showModal();
    input.focus();
  });
}

function setStatus(message, state) {
  statusText.textContent = message;
  statusText.dataset.state = state;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('visible');
  window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => toast.classList.remove('visible'), 3600);
}

function drawQrCode() {
  const qrContainer = $('#qr-code');
  qrContainer.replaceChildren();
  if (currentGuestLink && currentGuestLinkExpiresAt > Date.now()) {
    drawQrForUrl(currentGuestLink);
    $('#qr-label').textContent = 'All stages · expires in 1 hour';
    return;
  }
  if (activeGroupId === templateGroup.id) {
    $('#qr-label').textContent = 'Teacher-only template';
    qrContainer.textContent = 'Private';
  } else {
    $('#qr-label').textContent = 'All-stages guest QR';
    qrContainer.textContent = 'Click New 1-hour link for all stages';
  }
}

function drawQrForUrl(url) {
  const qrContainer = $('#qr-code');
  qrContainer.replaceChildren();
  if (typeof window.QRCode !== 'function') {
    qrContainer.textContent = 'QR library unavailable';
    return;
  }
  new window.QRCode(qrContainer, {
    text: url,
    width: 104,
    height: 104,
    colorDark: '#21352c',
    colorLight: '#ffffff',
    correctLevel: window.QRCode.CorrectLevel.M
  });
}

async function createGuestLink() {
  if (!firebase || !firebase.firestore || !window.crypto?.getRandomValues) {
    showToast('Firebase Firestore and a secure browser are required to create guest links.');
    return;
  }
  const teacher = firebase.auth().currentUser;
  if (!teacher || teacher.uid !== 'aJsMBdPE5oNrk7m3EwM9FwiIzhR2') {
    showToast('Sign in as the teacher to create a guest link.');
    return;
  }
  if (activeGroupId === templateGroup.id) {
    showToast('The teacher template is private. Open the stage list to make a guest link for Stages 1 to 35.');
    return;
  }
  const isAllStages = true;
  try {
    const bytes = new Uint8Array(32);
    window.crypto.getRandomValues(bytes);
    const token = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    const expiresAt = Date.now() + 60 * 60 * 1000;
    const linkGroupId = isAllStages ? 'all-stages' : activeGroupId;
    const opened = await firestore.runTransaction(async (transaction) => {
      const settingsRef = firestore.collection('settings').doc('stage-groups');
      const settingsSnapshot = await transaction.get(settingsRef);
      const currentGroups = settingsSnapshot.exists ? (settingsSnapshot.data().groups || {}) : {};
      const nextGroups = { ...currentGroups };
      if (isAllStages) {
        groups.forEach((group) => {
          const saved = currentGroups[group.id] || {};
          nextGroups[group.id] = {
            ...saved,
            name: saved.name || group.name,
            active: true,
            generation: (Number(saved.generation) || 0) + (saved.active === false ? 1 : 0)
          };
        });
      } else {
        const group = groups.find((item) => item.id === activeGroupId);
        if (!group) throw new Error('Choose one of Stages 1 to 35, or return to the stage list for an all-stage link.');
        const saved = currentGroups[activeGroupId] || stageConfig[activeGroupId] || {};
        nextGroups[activeGroupId] = {
          ...saved,
          name: saved.name || group.name,
          active: true,
          generation: (Number(saved.generation) || 0) + (saved.active === false ? 1 : 0)
        };
      }
      transaction.set(settingsRef, { groups: nextGroups });
      return nextGroups;
    });
    stageConfig = opened;
    renderGroupGrid();
    const linkGeneration = isAllStages ? 0 : opened[activeGroupId].generation || 0;
    const linkGenerations = isAllStages
      ? Object.fromEntries(groups.map((group) => [group.id, Number(opened[group.id]?.generation) || 0]))
      : null;
    await firestore.collection('guestLinks').doc(token).set({
      stageId,
      groupId: linkGroupId,
      panel: 'a',
      generation: linkGeneration,
      ...(isAllStages ? { generations: linkGenerations } : {}),
      expiresAt: firebase.firestore.Timestamp.fromMillis(expiresAt),
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      createdBy: teacher.uid
    });
    const url = new URL(window.location.href);
    url.search = '';
    url.searchParams.set('guest', token);
    url.searchParams.set('expires', String(expiresAt));
    if (isAllStages) url.searchParams.set('scope', 'all');
    else url.searchParams.set('group', activeGroupId);
    const link = url.toString();
    currentGuestLink = link;
    currentGuestLinkExpiresAt = expiresAt;
    $('#guest-link-url').value = link;
    $('#guest-link-banner').hidden = false;
    if (guestLinkExpiryTimer) window.clearTimeout(guestLinkExpiryTimer);
    guestLinkExpiryTimer = window.setTimeout(() => {
      currentGuestLink = '';
      currentGuestLinkExpiresAt = 0;
      $('#guest-link-banner').hidden = true;
      drawQrCode();
    }, Math.max(0, expiresAt - Date.now()));
    drawQrForUrl(link);
    $('#qr-label').textContent = 'All stages · expires in 1 hour';
    try {
      await navigator.clipboard.writeText(link);
      showToast(isAllStages
        ? 'All-stage guest link created, copied, and shown as a QR code.'
        : 'Stage guest link created, copied, and shown as a QR code.');
    } catch {
      showToast('Guest link created and shown as a QR code. Copy the address from the browser if needed.');
    }
  } catch (error) {
    showToast(`Could not create guest link: ${error.message}`);
    console.error('Guest link creation failed.', error);
  }
}

function renderGroupGrid() {
  const grid = $('#group-grid');
  if (!grid) return;
  grid.replaceChildren();
  groups.forEach((group) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'group-card';
    button.setAttribute('aria-label', `Open stage ${group.number}, ${group.name}`);
    button.disabled = guestLink && stageConfig[group.id]?.active === false;
    const number = document.createElement('span');
    number.className = 'group-number';
    number.textContent = group.number;
    const name = document.createElement('span');
    name.className = 'group-name';
    name.textContent = stageConfig[group.id]?.name || group.name;
    const availability = document.createElement('span');
    availability.className = 'stage-availability';
    const stageIsOpen = stageConfig[group.id]?.active !== false;
    availability.textContent = stageIsOpen ? 'Open' : 'Closed';
    availability.dataset.active = String(stageIsOpen);
    button.append(number, name, availability);
    if (teacherUserActive) {
      const count = document.createElement('span');
      count.className = 'stage-count';
      const pictureCount = stageItemCounts[group.id] || 0;
      count.textContent = stageItemCounts[group.id] === undefined
        ? 'Picture count loading...'
        : `${pictureCount} picture${pictureCount === 1 ? '' : 's'}`;
      button.append(count);
    }
    button.addEventListener('click', () => selectGroup(group.id));
    grid.append(button);
  });
  if (teacherUserActive) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'group-card template-group-card';
    button.setAttribute('aria-label', 'Open the private teacher template stage');
    const badge = document.createElement('span');
    badge.className = 'group-number';
    badge.textContent = 'T';
    const name = document.createElement('span');
    name.className = 'group-name';
    name.textContent = templateGroup.name;
    const availability = document.createElement('span');
    availability.className = 'stage-availability';
    availability.textContent = 'Host only';
    button.append(badge, name, availability);
    button.addEventListener('click', () => selectGroup(templateGroup.id));
    grid.append(button);
  }
}

function renderStageAdmin() {
  const list = $('#stage-admin-list');
  if (!list) return;
  list.replaceChildren();
  groups.forEach((group) => {
    const saved = stageConfig[group.id] || {};
    const row = document.createElement('div');
    row.className = 'stage-admin-row';
    const title = document.createElement('label');
    title.className = 'stage-admin-name';
    title.textContent = `Stage ${group.number} name`;
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 48;
    input.value = saved.name || group.name;
    input.setAttribute('aria-label', `Name for stage ${group.number}`);
    title.append(input);
    const activeLabel = document.createElement('label');
    activeLabel.className = 'stage-admin-active';
    const active = document.createElement('input');
    active.type = 'checkbox';
    active.checked = saved.active !== false;
    activeLabel.append(active, document.createTextNode('Open to guests'));
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'stage-admin-save';
    save.textContent = 'Save';
    save.addEventListener('click', async () => {
      const user = firebase.auth().currentUser;
      if (!user || user.uid !== 'aJsMBdPE5oNrk7m3EwM9FwiIzhR2') {
        showToast('Sign in as the teacher to manage stages.');
        return;
      }
      try {
        const wasActive = saved.active !== false;
        const nextActive = active.checked;
        const entry = {
          name: input.value.trim() || group.name,
          active: nextActive,
          generation: (Number(saved.generation) || 0) + (nextActive && !wasActive ? 1 : 0)
        };
        await firestore.collection('settings').doc('stage-groups').set({
          groups: { [group.id]: entry }
        }, { merge: true });
        stageConfig[group.id] = entry;
        renderStageAdmin();
        renderGroupGrid();
        showToast(`Stage ${group.number} settings saved.`);
      } catch (error) {
        showToast(`Could not save stage settings: ${error.message}`);
      }
    });
    row.append(title, activeLabel, save);
    list.append(row);
  });
}

function subscribeToStageConfig(db, user) {
  const host = user && user.uid === 'aJsMBdPE5oNrk7m3EwM9FwiIzhR2';
  teacherUserActive = Boolean(host);
  $('#manage-stages').hidden = !host;
  if (!host) {
    if (guestLink) {
      if (unsubscribeStageConfig) unsubscribeStageConfig();
      unsubscribeStageConfig = db.collection('settings').doc('stage-groups').onSnapshot((document) => {
        stageConfig = document.exists ? (document.data().groups || {}) : {};
        renderGroupGrid();
      }, (error) => {
        console.error('Guest stage list could not load.', error);
        showToast('Could not load the open stages. Ask the teacher for a new guest link.');
      });
    }
    renderGroupGrid();
    return;
  }
  if (unsubscribeStageConfig) unsubscribeStageConfig();
  unsubscribeStageConfig = db.collection('settings').doc('stage-groups').onSnapshot((document) => {
    stageConfig = document.exists ? (document.data().groups || {}) : {};
    renderStageAdmin();
    renderGroupGrid();
    if (activeGroupId) {
      const selected = groups.find((group) => group.id === activeGroupId);
      if (selected) $('#active-group-title').textContent = `Stage ${selected.number} | ${stageConfig[selected.id]?.name || selected.name}`;
    }
  }, (error) => {
    console.error('Stage settings subscription failed.', error);
    showToast(`Could not load stage settings: ${error.message}`);
  });
}

function savePreviewGroup() {
  if (!activeGroupId) return;
  try {
    const all = JSON.parse(localStorage.getItem('picture-stage-group-preview') || '{}');
    all[activeGroupId] = Array.from(stageItems.values());
    localStorage.setItem('picture-stage-group-preview', JSON.stringify(all));
  } catch (error) {
    console.error('Could not save the local group preview.', error);
  }
}

function subscribeToStageOverview() {
  if (!teacherUserActive || !stageCollection || activeGroupId) return;
  if (unsubscribeStageOverview) unsubscribeStageOverview();
  unsubscribeStageOverview = stageCollection.onSnapshot((snapshot) => {
    const nextCounts = {};
    snapshot.forEach((document) => {
      const groupId = document.data().groupId;
      if (groupId) nextCounts[groupId] = (nextCounts[groupId] || 0) + 1;
    });
    stageItemCounts = nextCounts;
    renderGroupGrid();
  }, (error) => {
    console.error('Teacher stage overview could not load.', error);
    showToast(`Could not load stage picture counts: ${error.message}`);
  });
}

function restorePreviewGroup() {
  stageItems.clear();
  try {
    const all = JSON.parse(localStorage.getItem('picture-stage-group-preview') || '{}');
    (all[activeGroupId] || []).forEach((item) => stageItems.set(item.id, item));
  } catch (error) {
    console.error('Could not restore the local group preview.', error);
  }
  renderStage();
}

function subscribeToActiveGroup() {
  if (!activeGroupId || !stageCollection) return;
  if (unsubscribeStage) unsubscribeStage();
  stageItems.clear();
  renderStage();
  const stageQuery = teacherUserActive
    ? stageCollection
    : stageCollection.where('groupId', '==', activeGroupId);
  unsubscribeStage = stageQuery.onSnapshot((snapshot) => {
    stageItems.clear();
    const nextCounts = {};
    snapshot.forEach((document) => {
      const data = document.data();
      if (teacherUserActive && data.groupId) {
        nextCounts[data.groupId] = (nextCounts[data.groupId] || 0) + 1;
      }
      if (data.groupId !== activeGroupId) return;
      stageItems.set(document.id, {
        id: document.id,
        name: data.name,
        src: data.src,
        kind: data.kind || null,
        text: data.text || null,
        x: data.x,
        y: data.y,
        width: data.width,
        shape: data.shape || null,
        fill: data.fill || null,
        rotation: data.rotation || 0,
        authorId: data.authorId,
        groupId: data.groupId,
        panel: 'a',
        createdAtMs: data.createdAt && typeof data.createdAt.toMillis === 'function' ? data.createdAt.toMillis() : 0
      });
    });
    if (teacherUserActive) {
      stageItemCounts = nextCounts;
      renderGroupGrid();
    }
    renderStage();
    updateLiveStageStatus();
  }, (error) => {
    if (error.code === 'permission-denied' && guestLink) expireGuestSession(firebase.auth());
    else {
      setStatus('Could not read this group stage', 'error');
      showToast(`Firestore error: ${error.message}`);
    }
    console.error('Firestore group stage subscription failed.', error);
  });
}

function selectGroup(groupId) {
  const group = groupId === templateGroup.id ? templateGroup : groups.find((item) => item.id === groupId);
  if (!group) return;
  activeGroupId = group.id;
  if (unsubscribeStageOverview) {
    unsubscribeStageOverview();
    unsubscribeStageOverview = null;
  }
  $('#create-guest-link').hidden = !teacherUserActive || group.id === templateGroup.id;
  $('#create-guest-link').textContent = 'New 1-hour link for all stages';
  drawQrCode();
  $('#active-group-title').textContent = `Stage ${group.number} | ${stageConfig[group.id]?.name || group.name}`;
  $('#group-browser').hidden = true;
  $('#group-workspace').hidden = false;
  $('.picture-panel').hidden = false;
  if (guestLink && !allStagesGuestLink) {
    $('#group-back').hidden = true;
  }
  renderStage();
  if (stageCollection) subscribeToActiveGroup();
  else restorePreviewGroup();
  const url = new URL(window.location.href);
  if (!guestLink || allStagesGuestLink) {
    url.searchParams.set('group', activeGroupId);
    history.replaceState({}, '', url);
  }
}

function initializeStageSession(user, firestore, auth) {
  if (!user || guestExpired) return;
  const isGuestLink = new URLSearchParams(window.location.search).has('guest');
  $('#create-guest-link').hidden = user.uid !== 'aJsMBdPE5oNrk7m3EwM9FwiIzhR2';
  if (isGuestLink) {
    const expiresAt = Number(new URLSearchParams(window.location.search).get('expires') || 0);
    if (expiresAt <= Date.now()) return expireGuestSession(auth);
    guestExpiryTimer = window.setTimeout(() => expireGuestSession(auth), expiresAt - Date.now());
  }
  if (guestJoinTimeout) window.clearTimeout(guestJoinTimeout);
  $('#app-access-screen').hidden = true;
  authorId = user.uid;
  subscribeToStageConfig(firestore, user);
  $('#teacher-sign-out').hidden = user.uid !== 'aJsMBdPE5oNrk7m3EwM9FwiIzhR2';
  localStorage.setItem('picture-stage-author-id', authorId);
  stageCollection = firestore.collection('stages').doc(stageId).collection('items');
  if (activeGroupId) selectGroup(activeGroupId);
  else subscribeToStageOverview();
  if (unsubscribeLock) unsubscribeLock();
  unsubscribeLock = firestore.collection('settings').doc(stageLockId).onSnapshot((document) => {
    stageLocked = document.exists && document.data().locked === true;
    updateLiveStageStatus();
    renderStage();
    renderCardTray();
  }, (error) => {
    console.error('Stage lock subscription failed.', error);
    showToast(`Could not read the stage lock: ${error.message}`);
  });
  if (!activeGroupId) {
    setStatus('Choose a group stage', 'preview');
    return;
  }
}

function expireGuestSession(auth) {
  if (guestExpired) return;
  guestExpired = true;
  if (guestExpiryTimer) window.clearTimeout(guestExpiryTimer);
  stageItems.clear();
  renderStage();
  $('#access-blocked').hidden = false;
  $('#create-guest-link').hidden = true;
  setStatus('Stage access ended', 'error');
  auth.signOut();
}

async function endClassAndSignOut() {
  if (!window.confirm('Close all 35 stages and end the teacher session? Existing guest links will stop working.')) return;
  try {
    const settingsRef = firestore.collection('settings').doc('stage-groups');
    await firestore.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(settingsRef);
      const currentGroups = snapshot.exists ? (snapshot.data().groups || {}) : {};
      const closedGroups = {};
      Object.entries(currentGroups).forEach(([groupId, group]) => {
        closedGroups[groupId] = {
          ...group,
          active: false,
          generation: (Number(group.generation) || 0) + (group.active === true ? 1 : 0)
        };
      });
      transaction.set(settingsRef, { groups: closedGroups }, { merge: true });
    });
    if (teacherEditAuth) await teacherEditAuth.signOut();
    await firebase.auth().signOut();
    window.location.replace('/');
  } catch (error) {
    showToast(error.message || 'Could not end the teacher session.');
  }
}

function startFirebase() {
  if (!firebaseConfigured) {
    setStatus('Preview only · Firebase setup needed', 'preview');
    $('#host-sign-in-start').hidden = true;
    return;
  }
  if (!window.firebase || !firebase.apps || !window.FIREBASE_CONFIG) {
    setStatus('Firebase SDK did not load', 'error');
    $('#app-access-screen h2').textContent = 'Firebase could not load';
    $('#app-access-screen p').textContent = 'Check your internet connection, then reload this page to sign in.';
    $('#host-sign-in-start').hidden = true;
    return;
  }
  try {
    const app = firebase.initializeApp(firebaseConfig);
    const auth = app.auth();
    firebaseAuth = auth;
    firestore = app.firestore();
    const handleAuthState = (user) => {
      const guestToken = new URLSearchParams(window.location.search).get('guest');
      if (guestToken) {
        if (authFlowStarted) return;
        authFlowStarted = true;
        $('#app-access-screen h2').textContent = 'Joining as a guest...';
        $('#app-access-screen p').textContent = 'Connecting you to the shared stages. Please wait.';
        guestJoinTimeout = window.setTimeout(() => {
          if ($('#app-access-screen').hidden) return;
          $('#app-access-screen h2').textContent = 'Guest sign-in is taking too long';
          $('#app-access-screen p').textContent = 'Check your internet connection, then reload this guest link.';
        }, 20000);

        const establishGuestSession = async () => {
          const expiresAt = Number(new URLSearchParams(window.location.search).get('expires') || 0);
          if (!/^[a-f0-9]{64}$/.test(guestToken) || expiresAt <= Date.now()) {
            throw new Error('This guest link is invalid or expired.');
          }
          if (auth.currentUser) await auth.signOut();
          await auth.setPersistence(firebase.auth.Auth.Persistence.NONE);
          await auth.signInAnonymously();
          await firestore.collection('guestSessions').doc(auth.currentUser.uid).set({
            linkId: guestToken,
            expiresAt: firebase.firestore.Timestamp.fromMillis(expiresAt)
          });
        };
        establishGuestSession().catch((error) => {
          guestExpired = true;
          $('#app-access-screen').hidden = true;
          $('#access-blocked h2').textContent = 'Could not join as a guest';
          $('#access-blocked p').textContent = error.code === 'auth/unauthorized-domain'
            ? 'This site address is not authorized for guest sign-in. Ask the teacher to check Firebase Authentication settings.'
            : error.message || 'The guest link may be expired. Ask the teacher for a new all-stages link.';
          $('#access-blocked').hidden = false;
          $('#create-guest-link').hidden = true;
          setStatus('Could not join as a guest', 'error');
        }).then(() => {
          if (auth.currentUser) initializeStageSession(auth.currentUser, firestore, auth);
        });
        return;
      }

      if (user && user.uid === 'aJsMBdPE5oNrk7m3EwM9FwiIzhR2') {
        if (authFlowStarted) return;
        authFlowStarted = true;
        $('#app-access-screen').hidden = true;
        initializeStageSession(user, firestore, auth);
        return;
      }

      authFlowStarted = false;
      if (user) {
        auth.signOut().catch((error) => console.error('Could not sign out the non-teacher account.', error));
      }
      $('#app-access-screen').hidden = false;
      $('#app-access-screen h2').textContent = 'Teacher sign-in required';
      $('#app-access-screen p').textContent = 'Teacher: sign in to open the stages. Guests: use the link created by the teacher.';
      if ($('#host-login-form').hidden) $('#host-sign-in-start').hidden = false;
    };
    let authStateFallbackTimer = window.setTimeout(() => {
      handleAuthState(auth.currentUser);
    }, 3000);
    auth.onAuthStateChanged((user) => {
      if (authStateFallbackTimer) window.clearTimeout(authStateFallbackTimer);
      authStateFallbackTimer = null;
      handleAuthState(user);
    });
  } catch (error) {
    setStatus('Firebase setup is incomplete', 'error');
    $('#app-access-screen h2').textContent = 'Firebase setup is incomplete';
    $('#app-access-screen p').textContent = error.message || 'Reload this page and try again.';
    $('#host-sign-in-start').hidden = true;
    console.error('Firebase initialization failed.', error);
  }
}

renderTabs();
renderCardTray();
renderShapePalette();
renderGroupGrid();
drawQrCode();
$('#create-guest-link').textContent = 'New 1-hour link for all stages';
if (window.STAGE_TITLE) {
  document.title = window.STAGE_TITLE;
  $('.brand-title').textContent = window.STAGE_TITLE;
}
teacherModeButton.addEventListener('click', toggleTeacherMode);
teacherLockButton.addEventListener('click', toggleStageLock);
teacherClearButton.addEventListener('click', clearStage);
$('#create-guest-link').addEventListener('click', createGuestLink);
$('#copy-guest-link').addEventListener('click', async () => {
  const input = $('#guest-link-url');
  if (!input.value) return showToast('Create a guest link first.');
  try {
    await navigator.clipboard.writeText(input.value);
    showToast('Guest link copied.');
  } catch {
    input.focus();
    input.select();
    document.execCommand('copy');
    showToast('Guest link copied.');
  }
});
$('#teacher-sign-out').addEventListener('click', endClassAndSignOut);
$('#host-sign-in-start').addEventListener('click', () => {
  $('#host-sign-in-start').hidden = true;
  $('#host-login-form').hidden = false;
  $('#host-email').focus();
});
$('#toggle-teacher-email').addEventListener('click', () => {
  const emailInput = $('#host-email');
  const showEmail = !emailInput.classList.contains('email-visible');
  emailInput.classList.toggle('email-visible', showEmail);
  $('#toggle-teacher-email').textContent = showEmail ? 'Hide email' : 'Show email';
  $('#toggle-teacher-email').setAttribute('aria-pressed', String(showEmail));
});
$('#host-login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const emailInput = $('#host-email');
  const passwordInput = $('#host-password');
  const submitButton = $('#host-login-submit');
  const errorMessage = $('#host-login-error');
  if (!firebaseAuth) {
    errorMessage.textContent = 'Firebase is still connecting. Please wait a moment and try again.';
    errorMessage.hidden = false;
    return;
  }
  submitButton.disabled = true;
  errorMessage.hidden = true;
  try {
    const email = emailInput.value.trim();
    const credential = await firebaseAuth.signInWithEmailAndPassword(email, passwordInput.value);
    if (credential.user.uid !== 'aJsMBdPE5oNrk7m3EwM9FwiIzhR2') {
      await firebaseAuth.signOut();
      throw new Error('This account does not have teacher access.');
    }
    teacherLoginEmail = email;
    passwordInput.value = '';
    emailInput.value = '';
    $('#app-access-screen').hidden = true;
    if (!authFlowStarted) {
      authFlowStarted = true;
      initializeStageSession(credential.user, firestore, firebaseAuth);
    }
  } catch (error) {
    passwordInput.value = '';
    errorMessage.textContent = ['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email'].includes(error.code)
      ? 'That email and password did not match the teacher account. Check them and try again.'
      : error.message || 'Sign-in failed. Check the email and password, then try again.';
    errorMessage.hidden = false;
    console.error('Teacher sign-in failed.', error);
  } finally {
    submitButton.disabled = false;
  }
});
$('#open-all-stages').addEventListener('click', async () => {
  const user = firebase.auth().currentUser;
  if (!user || user.uid !== 'aJsMBdPE5oNrk7m3EwM9FwiIzhR2') {
    showToast('Sign in as the teacher to manage stages.');
    return;
  }
  try {
    const settingsRef = firestore.collection('settings').doc('stage-groups');
    const openedGroups = await firestore.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(settingsRef);
      const currentGroups = snapshot.exists ? (snapshot.data().groups || {}) : {};
      const nextGroups = { ...currentGroups };
      groups.forEach((group) => {
        const saved = currentGroups[group.id] || {};
        nextGroups[group.id] = {
          ...saved,
          name: saved.name || group.name,
          active: true,
          generation: (Number(saved.generation) || 0) + (saved.active === false ? 1 : 0)
        };
      });
      transaction.set(settingsRef, { groups: nextGroups });
      return nextGroups;
    });
    stageConfig = openedGroups;
    renderStageAdmin();
    renderGroupGrid();
    showToast('All 35 stages are open. Select a stage, then create its guest link.');
  } catch (error) {
    showToast(`Could not open all stages: ${error.message}`);
  }
});
$('#manage-stages').addEventListener('click', () => {
  $('#stage-admin').hidden = !$('#stage-admin').hidden;
  $('#manage-stages').textContent = $('#stage-admin').hidden ? 'Manage stages' : 'Close stage manager';
});
$('#group-back').addEventListener('click', () => {
  if (guestLink && !allStagesGuestLink) return;
  if (unsubscribeStage) unsubscribeStage();
  stageItems.clear();
  $('#group-workspace').hidden = true;
  $('#group-browser').hidden = false;
  $('.picture-panel').hidden = true;
  activeGroupId = '';
  subscribeToStageOverview();
  $('#create-guest-link').textContent = 'New 1-hour link for all stages';
  if (teacherUserActive) $('#create-guest-link').hidden = false;
  const url = new URL(window.location.href);
  url.searchParams.delete('group');
  history.replaceState({}, '', url);
});
startFirebase();


