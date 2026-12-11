const $ = (selector) => document.querySelector(selector);
const stage = $('#stage');
const cardTray = $('#shape-tray') || $('#card-tray');
const tabBar = $('#category-tabs');
const statusText = $('#connection-status');
const toast = $('#toast');
const teacherLockButton = $('#teacher-lock');
const teacherClearButton = $('#teacher-clear');
const teacherModeButton = $('#teacher-mode');
const shapeStudio = Boolean(window.SHAPE_STUDIO);

const defaultCategories = [
  { id: 'places', label: 'Places', icon: '🏫', color: '#3786e8' },
  { id: 'family', label: 'Family', icon: '👨‍👩‍👧‍👦', color: '#f39a3c' },
  { id: 'personality', label: 'Personality', icon: '😊', color: '#e9b72e' },
  { id: 'food', label: 'Food, Drinks & Taste', icon: '🍓', color: '#e85d5d' },
  { id: 'comments', label: 'Comments & Impression', icon: '💬', color: '#47a879' }
];
const categories = window.STAGE_CATEGORIES || defaultCategories;

const tastes = new Set(['bitter', 'sweet', 'salty', 'sour', 'spicy', 'delicious', 'soft', 'hard', 'cold', 'hot']);
const catalog = window.CARD_CATALOG || [];
const stageId = window.STAGE_ID || 'main';
const stageLockId = stageId === 'main' ? 'stage' : stageId;
const stageItems = new Map();
const firebaseConfig = window.FIREBASE_CONFIG || {};
const firebaseConfigured = ['apiKey', 'authDomain', 'projectId', 'appId']
  .every((key) => typeof firebaseConfig[key] === 'string' && firebaseConfig[key].trim());
const previewAuthorId = getOrCreateLocalId();
let activeCategory = categories[0].id;
let authorId = previewAuthorId;
let firestore;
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
  if (window.STAGE_CATEGORIES) return catalog.filter((card) => card.category === categoryId);
  if (categoryId === 'places') return catalog.filter((card) => card.group === 'Places & Things');
  if (categoryId === 'family') return catalog.filter((card) => card.group === 'People');
  if (categoryId === 'personality') return catalog.filter((card) => card.group === 'Describing Words');
  if (categoryId === 'food') {
    const food = catalog.filter((card) => card.group === 'Food and Drinks').slice(0, 20);
    const taste = catalog.filter((card) => card.group === 'Taste & Impressions' && tastes.has(card.name.toLowerCase())).slice(0, 5);
    return food.concat(taste);
  }
  return catalog.filter((card) => card.group === 'Taste & Impressions' && !tastes.has(card.name.toLowerCase()));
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
    const image = document.createElement('img');
    image.src = shapeStudio ? window.shapeSvg(card.shape, selectedFill) : card.src;
    image.alt = '';
    image.draggable = false;
    image.addEventListener('error', () => {
      button.disabled = true;
      button.title = `Could not load ${card.name}`;
    });
    const label = document.createElement('span');
    label.textContent = card.name;
    button.append(image, label);
    button.addEventListener('click', () => addCard(card));
    cardTray.append(button);
  });
}

function renderStage() {
  stage.querySelectorAll('.stage-piece').forEach((piece) => piece.remove());
  const ordered = Array.from(stageItems.values()).sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
  ordered.forEach((item) => {
    const piece = document.createElement('div');
    const mine = item.authorId === authorId;
    const canEdit = teacherMode || (mine && !stageLocked);
    piece.className = `stage-piece${canEdit ? ' is-mine' : ' is-locked'}${shapeStudio && selectedShapeId === item.id ? ' is-selected' : ''}`;
    piece.dataset.id = item.id;
    piece.style.left = `${item.x}%`;
    piece.style.top = `${item.y}%`;
    piece.style.width = `${item.width}%`;
    piece.setAttribute('aria-label', `${item.name}${mine ? ', yours; movable' : teacherMode ? ', teacher editable' : ', view only'}`);

    const image = document.createElement('img');
    image.src = item.src;
    image.alt = item.name;
    image.draggable = false;
    if (shapeStudio) image.style.transform = `rotate(${item.rotation || 0}deg)`;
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
      deleteButton.textContent = '×';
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
    stage.append(piece);
  });
  $('#stage-empty').hidden = stageItems.size > 0;
  if (shapeStudio) updateShapeToolState();
}

async function addCard(card) {
  const offset = (stageItems.size % 7) * 2.2;
  const teacherUser = teacherMode && teacherEditAuth ? teacherEditAuth.currentUser : null;
  const item = {
    name: card.name,
    src: shapeStudio ? window.shapeSvg(card.shape, selectedFill) : card.src,
    ...(shapeStudio ? { shape: card.shape, fill: selectedFill, rotation: 0 } : {}),
    x: Math.max(2, Math.min(78, 35 + offset)),
    y: Math.max(3, Math.min(72, 31 + offset)),
    width: 18,
    authorId: teacherUser ? teacherUser.uid : authorId
  };
  try {
    const collection = teacherUser && teacherEditCollection ? teacherEditCollection : stageCollection;
    if (collection) {
      const reference = collection.doc();
      await reference.set({ ...item, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
      if (shapeStudio) selectedShapeId = reference.id;
    } else {
      item.id = `local-${createId()}`;
      item.createdAtMs = Date.now();
      stageItems.set(item.id, item);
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
  const rect = stage.getBoundingClientRect();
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
  if (!firebaseConfig.teacherEmail) {
    showToast('Set the teacher account email in firebase-config.js first.');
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
    await teacherAuth.signInWithEmailAndPassword(firebaseConfig.teacherEmail, password);
    const teacherItems = teacherApp.firestore().collection('stages').doc(stageId).collection('items');
    let remaining = await teacherItems.get();
    while (!remaining.empty) {
      const batch = teacherApp.firestore().batch();
      remaining.docs.slice(0, 450).forEach((document) => batch.delete(document.ref));
      await batch.commit();
      remaining = await teacherItems.get();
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
    await teacherEditAuth.signInWithEmailAndPassword(firebaseConfig.teacherEmail, password);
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
    if (!firebaseConfig.teacherEmail) {
      showToast('Set the teacher account email in firebase-config.js first.');
      return;
    }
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
      await actionAuth.signInWithEmailAndPassword(firebaseConfig.teacherEmail, password);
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
  setStatus(stageLocked ? 'Stage locked · view only' : 'Live stage · everyone is connected', stageLocked ? 'locked' : 'online');
}

function requestTeacherPassword(title, confirmLabel) {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'password-dialog';
    dialog.setAttribute('aria-labelledby', 'teacher-password-title');
    dialog.innerHTML = `
      <form class="password-dialog-form">
        <h2 id="teacher-password-title">${title}</h2>
        <label for="teacher-password-input">Teacher account password</label>
        <input id="teacher-password-input" name="password" type="password" autocomplete="current-password" />
        <div class="password-dialog-actions">
          <button class="password-cancel" type="button">Cancel</button>
          <button class="password-confirm" type="submit">${confirmLabel}</button>
        </div>
      </form>`;

    const input = dialog.querySelector('input');
    dialog.querySelector('.password-cancel').addEventListener('click', () => dialog.close('cancel'));
    dialog.querySelector('form').addEventListener('submit', (event) => {
      event.preventDefault();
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
  if (!/^https?:$/.test(window.location.protocol)) {
    qrContainer.textContent = 'Publish to GitHub Pages to make your QR code';
    return;
  }
  if (typeof window.QRCode !== 'function') {
    qrContainer.textContent = 'QR code library did not load';
    return;
  }
  qrContainer.replaceChildren();
  new window.QRCode(qrContainer, {
    text: window.location.href.split('#')[0],
    width: 104,
    height: 104,
    colorDark: '#21352c',
    colorLight: '#ffffff',
    correctLevel: window.QRCode.CorrectLevel.M
  });
}

function startFirebase() {
  if (!firebaseConfigured) {
    setStatus('Preview only · Firebase setup needed', 'preview');
    return;
  }
  if (!window.firebase || !firebase.apps || !window.FIREBASE_CONFIG) {
    setStatus('Firebase SDK did not load', 'error');
    showToast('Reload the page when you have an internet connection.');
    return;
  }
  try {
    const app = firebase.initializeApp(firebaseConfig);
    const auth = app.auth();
    firestore = app.firestore();
    auth.onAuthStateChanged((user) => {
      if (!user) {
        auth.signInAnonymously().catch((error) => {
          setStatus('Could not connect to Firebase', 'error');
          showToast(`Firebase sign-in failed: ${error.message}`);
          console.error('Anonymous Firebase sign-in failed.', error);
        });
        return;
      }
      authorId = user.uid;
      try {
        localStorage.setItem('picture-stage-author-id', authorId);
      } catch (error) {
        setStatus('Browser storage is unavailable', 'error');
        showToast('Enable local storage so this device can manage its own pictures.');
        console.error('Could not save the anonymous author ID.', error);
        return;
      }
      stageCollection = firestore.collection('stages').doc(stageId).collection('items');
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
      if (unsubscribeStage) unsubscribeStage();
      unsubscribeStage = stageCollection.onSnapshot((snapshot) => {
        stageItems.clear();
        snapshot.forEach((document) => {
          const data = document.data();
          stageItems.set(document.id, {
            id: document.id,
            name: data.name,
            src: data.src,
            x: data.x,
            y: data.y,
            width: data.width,
            shape: data.shape || null,
            fill: data.fill || null,
            rotation: data.rotation || 0,
            authorId: data.authorId,
            createdAtMs: data.createdAt && typeof data.createdAt.toMillis === 'function' ? data.createdAt.toMillis() : 0
          });
        });
        renderStage();
        updateLiveStageStatus();
      }, (error) => {
        setStatus('Could not read the shared stage', 'error');
        showToast(`Firestore error: ${error.message}`);
        console.error('Firestore stage subscription failed.', error);
      });
    }, (error) => {
      setStatus('Could not connect to Firebase', 'error');
      showToast(`Firebase authentication error: ${error.message}`);
      console.error('Firebase authentication state failed.', error);
    });
  } catch (error) {
    setStatus('Firebase setup is incomplete', 'error');
    showToast(`Firebase setup error: ${error.message}`);
    console.error('Firebase initialization failed.', error);
  }
}

renderTabs();
renderCardTray();
renderShapePalette();
drawQrCode();
if (window.STAGE_TITLE) {
  document.title = window.STAGE_TITLE;
  $('.brand-title').textContent = window.STAGE_TITLE;
}
teacherModeButton.addEventListener('click', toggleTeacherMode);
teacherLockButton.addEventListener('click', toggleStageLock);
teacherClearButton.addEventListener('click', clearStage);
startFirebase();
