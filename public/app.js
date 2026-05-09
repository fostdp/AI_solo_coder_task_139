const SUITS = ['hearts', 'diamonds', 'clubs', 'spades'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUIT_SYMBOLS = {
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
  spades: '♠'
};
const RANK_VALUES = {
  'A': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7,
  '8': 8, '9': 9, '10': 10, 'J': 11, 'Q': 12, 'K': 13
};

const CARD_WIDTH = 75;
const CARD_HEIGHT = 110;
const TABLEAU_OFFSET = 25;
const TABLEAU_OFFSET_BACK = 12;

let currentGameType = 'klondike';
let isDailyChallenge = false;

let gameState = {
  deck: [],
  stock: [],
  waste: [],
  foundations: [],
  tableau: [],
  freecells: [],
  moves: 0,
  startTime: null,
  timerInterval: null,
  sessionId: null
};

let dragState = {
  isDragging: false,
  cards: [],
  sourceType: null,
  sourceIndex: null,
  cardIndex: null,
  startX: 0,
  startY: 0,
  offsetX: 0,
  offsetY: 0
};

let currentHint = null;

const GAME_CONFIG = {
  klondike: {
    tableauCount: 7,
    foundationCount: 4,
    stockCount: 24,
    freecellCount: 0,
    tableauDeal: [1, 2, 3, 4, 5, 6, 7],
    alternatingColor: true,
    sameSuitFoundation: true,
    name: '克朗代克接龙'
  },
  spider: {
    tableauCount: 10,
    foundationCount: 8,
    stockCount: 50,
    freecellCount: 0,
    tableauDeal: [5, 5, 5, 5, 5, 5, 5, 5, 6, 6],
    alternatingColor: false,
    sameSuitFoundation: true,
    name: '蜘蛛纸牌'
  },
  freecell: {
    tableauCount: 8,
    foundationCount: 4,
    stockCount: 0,
    freecellCount: 4,
    tableauDeal: [7, 7, 7, 7, 6, 6, 6, 6],
    alternatingColor: true,
    sameSuitFoundation: true,
    name: '自由接龙'
  }
};

function getConfig() {
  return GAME_CONFIG[currentGameType];
}

function createDeck(multiplier = 1) {
  const deck = [];
  for (let m = 0; m < multiplier; m++) {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        deck.push({
          suit,
          rank,
          id: `${rank}_${suit}_${m}`,
          faceUp: false
        });
      }
    }
  }
  return deck;
}

function shuffleDeck(deck) {
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function seededShuffle(deck, seed) {
  const shuffled = [...deck];
  for (let i = shuffled.length - 1; i > 0; i--) {
    seed = (seed * 9301 + 49297) % 233280;
    const j = Math.floor((seed / 233280) * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

function getCardColor(suit) {
  return (suit === 'hearts' || suit === 'diamonds') ? 'red' : 'black';
}

function initGameState() {
  const config = getConfig();
  gameState = {
    deck: [],
    stock: [],
    waste: [],
    foundations: Array(config.foundationCount).fill(null).map(() => []),
    tableau: Array(config.tableauCount).fill(null).map(() => []),
    freecells: Array(config.freecellCount).fill(null).map(() => []),
    moves: 0,
    startTime: null,
    timerInterval: null,
    sessionId: null
  };
}

function dealCards(seed = null) {
  const config = getConfig();
  initGameState();
  
  let deck;
  if (currentGameType === 'spider') {
    deck = createDeck(2);
  } else {
    deck = createDeck(1);
  }
  
  if (seed !== null) {
    deck = seededShuffle(deck, seed);
  } else {
    shuffleDeck(deck);
  }
  
  for (let i = 0; i < config.tableauCount; i++) {
    const count = config.tableauDeal[i];
    for (let j = 0; j < count; j++) {
      const card = deck.pop();
      card.faceUp = (j === count - 1);
      gameState.tableau[i].push(card);
    }
  }
  
  gameState.stock = deck;
}

function canMoveToTableau(card, targetPile, cardsToMove = [card]) {
  const config = getConfig();
  
  if (targetPile.length === 0) {
    if (currentGameType === 'spider') {
      return true;
    }
    return card.rank === 'K';
  }
  
  const topCard = targetPile[targetPile.length - 1];
  if (!topCard.faceUp) return false;
  
  if (config.alternatingColor) {
    const differentColor = getCardColor(card.suit) !== getCardColor(topCard.suit);
    if (!differentColor) return false;
  }
  
  const lowerRank = RANK_VALUES[card.rank] === RANK_VALUES[topCard.rank] - 1;
  return lowerRank;
}

function canMoveToFoundation(card, foundationIndex) {
  const foundation = gameState.foundations[foundationIndex];
  if (foundation.length === 0) {
    return card.rank === 'A';
  }
  const topCard = foundation[foundation.length - 1];
  const sameSuit = card.suit === topCard.suit;
  const higherRank = RANK_VALUES[card.rank] === RANK_VALUES[topCard.rank] + 1;
  return sameSuit && higherRank;
}

function canMoveToFreecell(freecellIndex) {
  return gameState.freecells[freecellIndex].length === 0;
}

function isValidTableauSequence(cards) {
  const config = getConfig();
  if (cards.length <= 1) return true;
  
  for (let i = 1; i < cards.length; i++) {
    const prevCard = cards[i - 1];
    const currCard = cards[i];
    
    if (config.alternatingColor) {
      if (getCardColor(prevCard.suit) === getCardColor(currCard.suit)) {
        return false;
      }
    }
    
    if (RANK_VALUES[currCard.rank] !== RANK_VALUES[prevCard.rank] - 1) {
      return false;
    }
  }
  return true;
}

function findAutoFoundationMove(card) {
  for (let i = 0; i < getConfig().foundationCount; i++) {
    if (canMoveToFoundation(card, i)) {
      return i;
    }
  }
  return -1;
}

function checkAndAutoComplete() {
  if (gameState.stock.length > 0 || gameState.waste.length > 0) {
    return;
  }
  
  for (const pile of gameState.tableau) {
    for (const card of pile) {
      if (!card.faceUp) return;
    }
  }
  
  let moved = true;
  let maxIterations = 100;
  let iterations = 0;
  
  while (moved && iterations < maxIterations) {
    moved = false;
    iterations++;
    
    if (gameState.waste.length > 0) {
      const card = gameState.waste[gameState.waste.length - 1];
      const foundationIndex = findAutoFoundationMove(card);
      if (foundationIndex !== -1) {
        gameState.foundations[foundationIndex].push(gameState.waste.pop());
        moved = true;
        continue;
      }
    }
    
    for (let i = 0; i < getConfig().tableauCount; i++) {
      const pile = gameState.tableau[i];
      if (pile.length > 0) {
        const card = pile[pile.length - 1];
        if (card.faceUp) {
          const foundationIndex = findAutoFoundationMove(card);
          if (foundationIndex !== -1) {
            gameState.foundations[foundationIndex].push(pile.pop());
            if (pile.length > 0 && !pile[pile.length - 1].faceUp) {
              pile[pile.length - 1].faceUp = true;
            }
            moved = true;
            break;
          }
        }
      }
    }
  }
  
  if (iterations > 1) {
    renderGame();
    checkWin();
  }
}

function createCardElement(card, index, totalOffset = 0) {
  const div = document.createElement('div');
  div.className = 'card';
  div.dataset.id = card.id;
  div.dataset.index = index;
  
  if (card.faceUp) {
    const color = getCardColor(card.suit);
    div.classList.add(color);
    const symbol = SUIT_SYMBOLS[card.suit];
    div.innerHTML = `
      <div class="top-left">
        <span>${card.rank}</span>
        <span>${symbol}</span>
      </div>
      <div class="center">${symbol}</div>
      <div class="bottom-right">
        <span>${card.rank}</span>
        <span>${symbol}</span>
      </div>
    `;
  } else {
    div.classList.add('back');
  }
  
  return div;
}

function getElementPrefix() {
  if (currentGameType === 'spider') return 'spider-';
  if (currentGameType === 'freecell') return 'fc-';
  return '';
}

function renderGame() {
  const prefix = getElementPrefix();
  
  document.querySelectorAll('.game-layout').forEach(el => el.classList.remove('active'));
  
  if (currentGameType === 'spider') {
    document.getElementById('spider-board').classList.add('active');
  } else if (currentGameType === 'freecell') {
    document.getElementById('freecell-board').classList.add('active');
  } else {
    document.getElementById('klondike-board').classList.add('active');
  }
  
  if (currentGameType !== 'freecell') {
    renderStock(prefix);
    renderWaste(prefix);
  }
  
  renderFoundations(prefix);
  
  if (currentGameType === 'freecell') {
    renderFreecells();
  }
  
  renderTableau(prefix);
  updateUI();
}

function renderStock(prefix) {
  const stockPile = document.getElementById(prefix + 'stock-pile');
  if (!stockPile) return;
  
  stockPile.innerHTML = '';
  stockPile.classList.toggle('empty', gameState.stock.length === 0);
  
  if (gameState.stock.length > 0) {
    const card = gameState.stock[gameState.stock.length - 1];
    const cardEl = createCardElement(card, gameState.stock.length - 1);
    cardEl.style.left = '0px';
    cardEl.style.top = '0px';
    stockPile.appendChild(cardEl);
  }
}

function renderWaste(prefix) {
  const wastePile = document.getElementById(prefix + 'waste-pile');
  if (!wastePile) return;
  
  wastePile.innerHTML = '';
  
  if (gameState.waste.length > 0) {
    const card = gameState.waste[gameState.waste.length - 1];
    const cardEl = createCardElement(card, gameState.waste.length - 1);
    cardEl.style.left = '0px';
    cardEl.style.top = '0px';
    cardEl.dataset.source = 'waste';
    wastePile.appendChild(cardEl);
    setupCardEvents(cardEl);
  }
}

function renderFoundations(prefix) {
  const config = getConfig();
  
  for (let i = 0; i < config.foundationCount; i++) {
    const pile = document.getElementById(prefix + `foundation-${i}`);
    if (!pile) continue;
    
    pile.innerHTML = '';
    
    if (gameState.foundations[i].length > 0) {
      const card = gameState.foundations[i][gameState.foundations[i].length - 1];
      const cardEl = createCardElement(card, gameState.foundations[i].length - 1);
      cardEl.style.left = '0px';
      cardEl.style.top = '0px';
      cardEl.dataset.source = 'foundation';
      cardEl.dataset.sourceIndex = i;
      pile.appendChild(cardEl);
      setupCardEvents(cardEl);
    }
  }
}

function renderFreecells() {
  for (let i = 0; i < 4; i++) {
    const pile = document.getElementById(`freecell-${i}`);
    if (!pile) continue;
    
    pile.innerHTML = '';
    
    if (gameState.freecells[i].length > 0) {
      const card = gameState.freecells[i][0];
      const cardEl = createCardElement(card, 0);
      cardEl.style.left = '0px';
      cardEl.style.top = '0px';
      cardEl.dataset.source = 'freecell';
      cardEl.dataset.sourceIndex = i;
      pile.appendChild(cardEl);
      setupCardEvents(cardEl);
    }
  }
}

function renderTableau(prefix) {
  const config = getConfig();
  
  for (let i = 0; i < config.tableauCount; i++) {
    const pile = document.getElementById(prefix + `tableau-${i}`);
    if (!pile) continue;
    
    pile.innerHTML = '';
    
    const cards = gameState.tableau[i];
    let topOffset = 0;
    
    cards.forEach((card, index) => {
      const cardEl = createCardElement(card, index);
      cardEl.style.left = '0px';
      cardEl.style.top = `${topOffset}px`;
      cardEl.style.zIndex = index + 1;
      cardEl.dataset.source = 'tableau';
      cardEl.dataset.sourceIndex = i;
      pile.appendChild(cardEl);
      
      if (card.faceUp) {
        setupCardEvents(cardEl);
        topOffset += TABLEAU_OFFSET;
      } else {
        topOffset += TABLEAU_OFFSET_BACK;
      }
    });
  }
}

function setupCardEvents(cardEl) {
  cardEl.addEventListener('mousedown', handleMouseDown);
  cardEl.addEventListener('touchstart', handleTouchStart, { passive: false });
}

function handleMouseDown(e) {
  startDrag(e, e.clientX, e.clientY);
}

function handleTouchStart(e) {
  e.preventDefault();
  const touch = e.touches[0];
  startDrag(e, touch.clientX, touch.clientY);
}

function startDrag(e, clientX, clientY) {
  clearHint();
  
  const cardEl = e.target.closest('.card');
  if (!cardEl || cardEl.classList.contains('back')) return;
  
  const source = cardEl.dataset.source;
  const sourceIndex = parseInt(cardEl.dataset.sourceIndex);
  const cardIndex = parseInt(cardEl.dataset.index);
  
  let cards = [];
  
  if (source === 'waste') {
    if (gameState.waste.length === 0) return;
    cards = [gameState.waste[gameState.waste.length - 1]];
  } else if (source === 'foundation') {
    if (gameState.foundations[sourceIndex].length === 0) return;
    cards = [gameState.foundations[sourceIndex][gameState.foundations[sourceIndex].length - 1]];
  } else if (source === 'freecell') {
    if (gameState.freecells[sourceIndex].length === 0) return;
    cards = [gameState.freecells[sourceIndex][0]];
  } else if (source === 'tableau') {
    cards = gameState.tableau[sourceIndex].slice(cardIndex);
    if (cards.some(c => !c.faceUp)) return;
    
    if (!isValidTableauSequence(cards)) {
      return;
    }
  }
  
  dragState = {
    isDragging: true,
    cards: cards,
    sourceType: source,
    sourceIndex: sourceIndex,
    cardIndex: cardIndex,
    startX: clientX,
    startY: clientY,
    offsetX: 0,
    offsetY: 0
  };
  
  createDragElements(cardEl, cards);
  
  document.addEventListener('mousemove', handleMouseMove);
  document.addEventListener('mouseup', handleMouseUp);
  document.addEventListener('touchmove', handleTouchMove, { passive: false });
  document.addEventListener('touchend', handleTouchEnd);
}

function createDragElements(sourceCardEl, cards) {
  const rect = sourceCardEl.getBoundingClientRect();
  
  cards.forEach((card, i) => {
    const dragEl = document.createElement('div');
    dragEl.className = 'card dragging ' + getCardColor(card.suit);
    dragEl.dataset.dragIndex = i;
    const symbol = SUIT_SYMBOLS[card.suit];
    dragEl.innerHTML = `
      <div class="top-left">
        <span>${card.rank}</span>
        <span>${symbol}</span>
      </div>
      <div class="center">${symbol}</div>
      <div class="bottom-right">
        <span>${card.rank}</span>
        <span>${symbol}</span>
      </div>
    `;
    dragEl.style.left = `${rect.left}px`;
    dragEl.style.top = `${rect.top + i * TABLEAU_OFFSET}px`;
    dragEl.style.zIndex = 1000 + i;
    dragEl.classList.add('drag-helper');
    document.body.appendChild(dragEl);
  });
}

function handleMouseMove(e) {
  if (!dragState.isDragging) return;
  moveDragElements(e.clientX, e.clientY);
  highlightValidTargets(e.clientX, e.clientY);
}

function handleTouchMove(e) {
  e.preventDefault();
  if (!dragState.isDragging) return;
  const touch = e.touches[0];
  moveDragElements(touch.clientX, touch.clientY);
  highlightValidTargets(touch.clientX, touch.clientY);
}

function moveDragElements(clientX, clientY) {
  dragState.offsetX = clientX - dragState.startX;
  dragState.offsetY = clientY - dragState.startY;
  
  const dragElements = document.querySelectorAll('.drag-helper');
  dragElements.forEach(el => {
    el.style.transform = `translate(${dragState.offsetX}px, ${dragState.offsetY}px)`;
  });
}

function highlightValidTargets(clientX, clientY) {
  document.querySelectorAll('.pile').forEach(pile => pile.classList.remove('highlight'));
  
  const dragCard = dragState.cards[0];
  const elements = document.elementsFromPoint(clientX, clientY);
  
  for (const el of elements) {
    if (el.classList.contains('foundation-pile')) {
      const index = parseInt(el.dataset.foundation);
      if (dragState.cards.length === 1 && canMoveToFoundation(dragCard, index)) {
        el.classList.add('highlight');
      }
      break;
    }
    if (el.classList.contains('tableau-pile')) {
      const index = parseInt(el.dataset.tableau);
      if (canMoveToTableau(dragCard, gameState.tableau[index], dragState.cards)) {
        el.classList.add('highlight');
      }
      break;
    }
    if (el.classList.contains('freecell-pile')) {
      const index = parseInt(el.dataset.freecell);
      if (dragState.cards.length === 1 && canMoveToFreecell(index)) {
        el.classList.add('highlight');
      }
      break;
    }
  }
}

function handleMouseUp(e) {
  endDrag(e.clientX, e.clientY);
}

function handleTouchEnd(e) {
  if (!dragState.isDragging) return;
  const touch = e.changedTouches[0];
  endDrag(touch.clientX, touch.clientY);
}

function endDrag(clientX, clientY) {
  if (!dragState.isDragging) return;
  
  document.removeEventListener('mousemove', handleMouseMove);
  document.removeEventListener('mouseup', handleMouseUp);
  document.removeEventListener('touchmove', handleTouchMove);
  document.removeEventListener('touchend', handleTouchEnd);
  
  let moved = false;
  const dragCard = dragState.cards[0];
  const elements = document.elementsFromPoint(clientX, clientY);
  
  for (const el of elements) {
    if (el.classList.contains('foundation-pile')) {
      const index = parseInt(el.dataset.foundation);
      if (dragState.cards.length === 1 && canMoveToFoundation(dragCard, index)) {
        moveCardsToFoundation(index);
        moved = true;
      }
      break;
    }
    if (el.classList.contains('tableau-pile')) {
      const index = parseInt(el.dataset.tableau);
      if (canMoveToTableau(dragCard, gameState.tableau[index], dragState.cards)) {
        moveCardsToTableau(index);
        moved = true;
      }
      break;
    }
    if (el.classList.contains('freecell-pile')) {
      const index = parseInt(el.dataset.freecell);
      if (dragState.cards.length === 1 && canMoveToFreecell(index)) {
        moveCardsToFreecell(index);
        moved = true;
      }
      break;
    }
  }
  
  if (!moved && Math.abs(dragState.offsetX) < 5 && Math.abs(dragState.offsetY) < 5) {
    handleClickMove();
  }
  
  document.querySelectorAll('.drag-helper').forEach(el => el.remove());
  document.querySelectorAll('.pile').forEach(pile => pile.classList.remove('highlight'));
  dragState = { isDragging: false, cards: [], sourceType: null, sourceIndex: null, cardIndex: null };
}

function handleClickMove() {
  const card = dragState.cards[0];
  
  if (dragState.sourceType === 'tableau') {
    const pile = gameState.tableau[dragState.sourceIndex];
    const cardIndex = pile.findIndex(c => c.id === card.id);
    const cardsToMove = pile.slice(cardIndex);
    
    if (!isValidTableauSequence(cardsToMove)) return;
    
    if (cardsToMove.length === 1) {
      const foundationIndex = findAutoFoundationMove(card);
      if (foundationIndex !== -1) {
        moveCardsToFoundation(foundationIndex);
        return;
      }
    }
    
    for (let i = 0; i < getConfig().tableauCount; i++) {
      if (i !== dragState.sourceIndex && canMoveToTableau(card, gameState.tableau[i], cardsToMove)) {
        if (cardsToMove.length > 1 || cardsToMove[0].rank !== 'K' || gameState.tableau[i].length === 0) {
          moveCardsToTableau(i);
          return;
        }
      }
    }
  } else if (dragState.sourceType === 'waste') {
    const foundationIndex = findAutoFoundationMove(card);
    if (foundationIndex !== -1) {
      moveCardsToFoundation(foundationIndex);
      return;
    }
    
    for (let i = 0; i < getConfig().tableauCount; i++) {
      if (canMoveToTableau(card, gameState.tableau[i], [card])) {
        moveCardsToTableau(i);
        return;
      }
    }
  } else if (dragState.sourceType === 'foundation' || dragState.sourceType === 'freecell') {
    for (let i = 0; i < getConfig().tableauCount; i++) {
      if (canMoveToTableau(card, gameState.tableau[i], [card])) {
        moveCardsToTableau(i);
        return;
      }
    }
  }
}

function moveCardsToFoundation(foundationIndex) {
  if (dragState.sourceType === 'waste') {
    const card = gameState.waste.pop();
    gameState.foundations[foundationIndex].push(card);
  } else if (dragState.sourceType === 'foundation') {
    const card = gameState.foundations[dragState.sourceIndex].pop();
    gameState.foundations[foundationIndex].push(card);
  } else if (dragState.sourceType === 'tableau') {
    const pile = gameState.tableau[dragState.sourceIndex];
    const card = pile.pop();
    gameState.foundations[foundationIndex].push(card);
    if (pile.length > 0 && !pile[pile.length - 1].faceUp) {
      pile[pile.length - 1].faceUp = true;
    }
  } else if (dragState.sourceType === 'freecell') {
    const card = gameState.freecells[dragState.sourceIndex].pop();
    gameState.foundations[foundationIndex].push(card);
  }
  
  gameState.moves++;
  updateUI();
  renderGame();
  saveGameState();
  checkWin();
  checkAndAutoComplete();
}

function moveCardsToTableau(tableauIndex) {
  let cardsToMove = [];
  
  if (dragState.sourceType === 'waste') {
    cardsToMove = [gameState.waste.pop()];
  } else if (dragState.sourceType === 'foundation') {
    cardsToMove = [gameState.foundations[dragState.sourceIndex].pop()];
  } else if (dragState.sourceType === 'freecell') {
    cardsToMove = [gameState.freecells[dragState.sourceIndex].pop()];
  } else if (dragState.sourceType === 'tableau') {
    const pile = gameState.tableau[dragState.sourceIndex];
    cardsToMove = pile.splice(dragState.cardIndex);
    if (pile.length > 0 && !pile[pile.length - 1].faceUp) {
      pile[pile.length - 1].faceUp = true;
    }
  }
  
  gameState.tableau[tableauIndex].push(...cardsToMove);
  gameState.moves++;
  updateUI();
  renderGame();
  saveGameState();
  checkWin();
  checkAndAutoComplete();
}

function moveCardsToFreecell(freecellIndex) {
  let card;
  
  if (dragState.sourceType === 'waste') {
    card = gameState.waste.pop();
  } else if (dragState.sourceType === 'foundation') {
    card = gameState.foundations[dragState.sourceIndex].pop();
  } else if (dragState.sourceType === 'tableau') {
    const pile = gameState.tableau[dragState.sourceIndex];
    card = pile.pop();
    if (pile.length > 0 && !pile[pile.length - 1].faceUp) {
      pile[pile.length - 1].faceUp = true;
    }
  }
  
  gameState.freecells[freecellIndex].push(card);
  gameState.moves++;
  updateUI();
  renderGame();
  saveGameState();
}

function drawFromStock() {
  const config = getConfig();
  
  if (currentGameType === 'spider') {
    if (gameState.stock.length > 0) {
      for (let i = 0; i < config.tableauCount && gameState.stock.length > 0; i++) {
        const card = gameState.stock.pop();
        card.faceUp = true;
        gameState.tableau[i].push(card);
      }
    }
  } else {
    if (gameState.stock.length > 0) {
      const card = gameState.stock.pop();
      card.faceUp = true;
      gameState.waste.push(card);
    } else if (gameState.waste.length > 0) {
      while (gameState.waste.length > 0) {
        const card = gameState.waste.pop();
        card.faceUp = false;
        gameState.stock.push(card);
      }
    } else {
      return;
    }
  }
  
  gameState.moves++;
  updateUI();
  renderGame();
  saveGameState();
}

function checkWin() {
  let totalCards = 52;
  if (currentGameType === 'spider') totalCards = 104;
  
  const totalFoundationCards = gameState.foundations.reduce((sum, pile) => sum + pile.length, 0);
  
  if (currentGameType === 'spider') {
    if (totalFoundationCards === totalCards) {
      setTimeout(() => showWinModal(), 300);
    }
  } else {
    if (totalFoundationCards === totalCards) {
      setTimeout(() => showWinModal(), 300);
    }
  }
}

function showWinModal() {
  stopTimer();
  const modal = document.getElementById('win-modal');
  document.getElementById('final-moves').textContent = gameState.moves;
  document.getElementById('final-time').textContent = document.getElementById('timer').textContent;
  
  const leaderboardSection = document.getElementById('leaderboard-section');
  const nameInput = document.getElementById('name-input');
  const submitBtn = document.getElementById('submit-score');
  
  if (isDailyChallenge) {
    nameInput.classList.remove('hidden');
    submitBtn.classList.remove('hidden');
    leaderboardSection.classList.add('hidden');
  } else {
    nameInput.classList.add('hidden');
    submitBtn.classList.add('hidden');
    leaderboardSection.classList.add('hidden');
  }
  
  modal.classList.remove('hidden');
}

function updateUI() {
  document.getElementById('moves').textContent = gameState.moves;
  document.getElementById('game-title').textContent = getConfig().name;
  
  const banner = document.getElementById('challenge-banner');
  if (isDailyChallenge) {
    banner.classList.remove('hidden');
  } else {
    banner.classList.add('hidden');
  }
}

function startTimer() {
  gameState.startTime = Date.now();
  gameState.timerInterval = setInterval(updateTimer, 1000);
}

function stopTimer() {
  if (gameState.timerInterval) {
    clearInterval(gameState.timerInterval);
    gameState.timerInterval = null;
  }
}

function updateTimer() {
  const seconds = Math.floor((Date.now() - gameState.startTime) / 1000);
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  document.getElementById('timer').textContent = 
    `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function saveGameState() {
  if (gameState.sessionId) {
    fetch('/api/game/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: gameState.sessionId,
        moves: gameState.moves
      })
    });
  }
}

async function startGame(mode, isDaily = false) {
  currentGameType = mode;
  isDailyChallenge = isDaily;
  
  stopTimer();
  
  document.getElementById('mode-selector').classList.add('hidden');
  document.getElementById('game-area').classList.remove('hidden');
  
  initGameState();
  
  document.getElementById('win-modal').classList.add('hidden');
  
  try {
    const response = await fetch('/api/game/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gameType: mode,
        isDailyChallenge: isDaily
      })
    });
    const data = await response.json();
    gameState.sessionId = data.sessionId;
  } catch (e) {
    console.log('Server not available, running offline');
  }
  
  if (isDaily) {
    try {
      const response = await fetch(`/api/daily-challenge/${mode}`);
      const challenge = await response.json();
      dealCards(challenge.seed);
    } catch (e) {
      dealCards();
    }
  } else {
    dealCards();
  }
  
  renderGame();
  startTimer();
}

function goToMenu() {
  stopTimer();
  document.getElementById('game-area').classList.add('hidden');
  document.getElementById('mode-selector').classList.remove('hidden');
}

function clearHint() {
  if (currentHint) {
    document.querySelectorAll('.hint-card').forEach(el => el.classList.remove('hint-card'));
    document.querySelectorAll('.hint-target').forEach(el => el.classList.remove('hint-target'));
    document.getElementById('hint-overlay').classList.add('hidden');
    currentHint = null;
  }
}

function showHint() {
  clearHint();
  
  const hint = findBestMove();
  if (!hint) {
    alert('没有找到可用的移动，尝试从发牌区抽牌！');
    return;
  }
  
  currentHint = hint;
  
  const prefix = getElementPrefix();
  
  if (hint.sourceType === 'waste') {
    const wastePile = document.getElementById(prefix + 'waste-pile');
    const card = wastePile.querySelector('.card');
    if (card) card.classList.add('hint-card');
  } else if (hint.sourceType === 'tableau') {
    const tableauPile = document.getElementById(prefix + `tableau-${hint.sourceIndex}`);
    const cards = tableauPile.querySelectorAll('.card');
    const targetCard = cards[hint.cardIndex];
    if (targetCard) targetCard.classList.add('hint-card');
  } else if (hint.sourceType === 'freecell') {
    const freecell = document.getElementById(`freecell-${hint.sourceIndex}`);
    const card = freecell.querySelector('.card');
    if (card) card.classList.add('hint-card');
  }
  
  if (hint.targetType === 'foundation') {
    const foundation = document.getElementById(prefix + `foundation-${hint.targetIndex}`);
    if (foundation) foundation.classList.add('hint-target');
  } else if (hint.targetType === 'tableau') {
    const tableau = document.getElementById(prefix + `tableau-${hint.targetIndex}`);
    if (tableau) tableau.classList.add('hint-target');
  } else if (hint.targetType === 'freecell') {
    const freecell = document.getElementById(`freecell-${hint.targetIndex}`);
    if (freecell) freecell.classList.add('hint-target');
  }
  
  document.getElementById('hint-overlay').classList.remove('hidden');
}

function findBestMove() {
  const moves = [];
  const config = getConfig();
  
  if (gameState.waste.length > 0) {
    const card = gameState.waste[gameState.waste.length - 1];
    
    for (let i = 0; i < config.foundationCount; i++) {
      if (canMoveToFoundation(card, i)) {
        moves.push({
          score: 100,
          sourceType: 'waste',
          sourceIndex: null,
          cardIndex: null,
          targetType: 'foundation',
          targetIndex: i
        });
      }
    }
    
    for (let i = 0; i < config.tableauCount; i++) {
      if (canMoveToTableau(card, gameState.tableau[i], [card])) {
        moves.push({
          score: 50,
          sourceType: 'waste',
          sourceIndex: null,
          cardIndex: null,
          targetType: 'tableau',
          targetIndex: i
        });
      }
    }
    
    if (currentGameType === 'freecell') {
      for (let i = 0; i < config.freecellCount; i++) {
        if (canMoveToFreecell(i)) {
          moves.push({
            score: 10,
            sourceType: 'waste',
            sourceIndex: null,
            cardIndex: null,
            targetType: 'freecell',
            targetIndex: i
          });
        }
      }
    }
  }
  
  for (let i = 0; i < config.tableauCount; i++) {
    const pile = gameState.tableau[i];
    for (let j = 0; j < pile.length; j++) {
      if (!pile[j].faceUp) continue;
      
      const cards = pile.slice(j);
      if (!isValidTableauSequence(cards)) continue;
      
      const card = cards[0];
      
      if (cards.length === 1) {
        for (let k = 0; k < config.foundationCount; k++) {
          if (canMoveToFoundation(card, k)) {
            moves.push({
              score: 90,
              sourceType: 'tableau',
              sourceIndex: i,
              cardIndex: j,
              targetType: 'foundation',
              targetIndex: k
            });
          }
        }
      }
      
      for (let k = 0; k < config.tableauCount; k++) {
        if (k === i) continue;
        if (canMoveToTableau(card, gameState.tableau[k], cards)) {
          let score = 40;
          if (gameState.tableau[k].length === 0) score = 60;
          moves.push({
            score,
            sourceType: 'tableau',
            sourceIndex: i,
            cardIndex: j,
            targetType: 'tableau',
            targetIndex: k
          });
        }
      }
      
      if (currentGameType === 'freecell' && cards.length === 1) {
        for (let k = 0; k < config.freecellCount; k++) {
          if (canMoveToFreecell(k)) {
            moves.push({
              score: 5,
              sourceType: 'tableau',
              sourceIndex: i,
              cardIndex: j,
              targetType: 'freecell',
              targetIndex: k
            });
          }
        }
      }
    }
  }
  
  if (currentGameType === 'freecell') {
    for (let i = 0; i < config.freecellCount; i++) {
      if (gameState.freecells[i].length === 0) continue;
      const card = gameState.freecells[i][0];
      
      for (let k = 0; k < config.foundationCount; k++) {
        if (canMoveToFoundation(card, k)) {
          moves.push({
            score: 95,
            sourceType: 'freecell',
            sourceIndex: i,
            cardIndex: 0,
            targetType: 'foundation',
            targetIndex: k
          });
        }
      }
      
      for (let k = 0; k < config.tableauCount; k++) {
        if (canMoveToTableau(card, gameState.tableau[k], [card])) {
          moves.push({
            score: 30,
            sourceType: 'freecell',
            sourceIndex: i,
            cardIndex: 0,
            targetType: 'tableau',
            targetIndex: k
          });
        }
      }
    }
  }
  
  if (moves.length === 0) return null;
  
  moves.sort((a, b) => b.score - a.score);
  return moves[0];
}

function renderLeaderboard(top10) {
  const list = document.getElementById('leaderboard-list');
  list.innerHTML = '';
  
  if (!top10 || top10.length === 0) {
    list.innerHTML = '<p style="color: #666;">暂无排行记录</p>';
    return;
  }
  
  top10.forEach((entry, index) => {
    const item = document.createElement('div');
    item.className = 'leaderboard-item';
    item.innerHTML = `
      <span class="rank">${index + 1}.</span>
      <span class="name">${entry.playerName}</span>
      <span class="moves">${entry.moves}步</span>
    `;
    list.appendChild(item);
  });
}

async function submitScore() {
  const playerName = document.getElementById('player-name').value || '匿名玩家';
  const totalTime = Math.floor((Date.now() - gameState.startTime) / 1000);
  
  try {
    const response = await fetch('/api/game/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: gameState.sessionId,
        moves: gameState.moves,
        totalTime,
        playerName
      })
    });
    const data = await response.json();
    
    if (data.leaderboard) {
      renderLeaderboard(data.leaderboard.top10);
      document.getElementById('leaderboard-section').classList.remove('hidden');
      document.getElementById('name-input').classList.add('hidden');
      document.getElementById('submit-score').classList.add('hidden');
    }
  } catch (e) {
    console.log('Failed to submit score');
  }
}

function init() {
  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode;
      const isDaily = btn.dataset.daily === 'true';
      startGame(mode, isDaily);
    });
  });
  
  document.getElementById('back-btn').addEventListener('click', goToMenu);
  document.getElementById('new-game').addEventListener('click', () => startGame(currentGameType, isDailyChallenge));
  document.getElementById('play-again').addEventListener('click', () => startGame(currentGameType, isDailyChallenge));
  document.getElementById('hint-btn').addEventListener('click', showHint);
  document.getElementById('hint-overlay').addEventListener('click', clearHint);
  document.getElementById('submit-score').addEventListener('click', submitScore);
  
  document.querySelectorAll('.stock-pile').forEach(pile => {
    pile.addEventListener('click', (e) => {
      if (!e.target.closest('.card') || gameState.stock.length === 0) {
        drawFromStock();
      }
    });
  });
}

document.addEventListener('DOMContentLoaded', init);
