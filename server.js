const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

let gameSessions = {};
let dailyChallenges = {};
let leaderboard = {};

const SUITS = ['hearts', 'diamonds', 'clubs', 'spades'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function generateId() {
  return 'session_' + Math.random().toString(36).substr(2, 9);
}

function createDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({
        suit,
        rank,
        id: `${rank}_${suit}`,
        faceUp: false
      });
    }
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

function getDailySeed(gameType = 'klondike') {
  const today = new Date();
  const dateStr = `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`;
  let seed = 0;
  for (let i = 0; i < dateStr.length; i++) {
    seed += dateStr.charCodeAt(i);
  }
  return seed * (gameType === 'klondike' ? 1 : gameType === 'spider' ? 2 : 3);
}

function generateDailyChallenge(gameType = 'klondike') {
  const seed = getDailySeed(gameType);
  const deck = createDeck();
  const shuffled = seededShuffle(deck, seed);
  
  return {
    gameType,
    seed,
    date: new Date().toISOString().split('T')[0],
    deck: shuffled.map(c => ({ suit: c.suit, rank: c.rank, id: c.id }))
  };
}

app.get('/api/daily-challenge/:gameType', (req, res) => {
  const gameType = req.params.gameType || 'klondike';
  const today = new Date().toISOString().split('T')[0];
  
  if (!dailyChallenges[today] || !dailyChallenges[today][gameType]) {
    if (!dailyChallenges[today]) {
      dailyChallenges[today] = {};
    }
    dailyChallenges[today][gameType] = generateDailyChallenge(gameType);
  }
  
  res.json(dailyChallenges[today][gameType]);
});

app.post('/api/daily-challenge/submit', (req, res) => {
  const { gameType, moves, totalTime, playerName } = req.body;
  const today = new Date().toISOString().split('T')[0];
  
  if (!leaderboard[today]) {
    leaderboard[today] = {};
  }
  if (!leaderboard[today][gameType]) {
    leaderboard[today][gameType] = [];
  }
  
  const entry = {
    playerName: playerName || '匿名玩家',
    moves,
    totalTime,
    submittedAt: Date.now()
  };
  
  leaderboard[today][gameType].push(entry);
  leaderboard[today][gameType].sort((a, b) => a.moves - b.moves || a.totalTime - b.totalTime);
  leaderboard[today][gameType] = leaderboard[today][gameType].slice(0, 10);
  
  res.json({ 
    success: true, 
    rank: leaderboard[today][gameType].findIndex(e => e === entry) + 1,
    top10: leaderboard[today][gameType]
  });
});

app.get('/api/leaderboard/:gameType', (req, res) => {
  const gameType = req.params.gameType || 'klondike';
  const today = new Date().toISOString().split('T')[0];
  
  res.json({
    date: today,
    gameType,
    top10: leaderboard[today]?.[gameType] || []
  });
});

app.post('/api/game/start', (req, res) => {
  const { gameType = 'klondike', isDailyChallenge = false } = req.body;
  const sessionId = generateId();
  gameSessions[sessionId] = {
    sessionId,
    gameType,
    isDailyChallenge,
    startTime: Date.now(),
    moves: 0,
    lastUpdate: Date.now()
  };
  res.json(gameSessions[sessionId]);
});

app.post('/api/game/update', (req, res) => {
  const { sessionId, moves } = req.body;
  if (gameSessions[sessionId]) {
    gameSessions[sessionId].moves = moves;
    gameSessions[sessionId].lastUpdate = Date.now();
    res.json({ success: true, session: gameSessions[sessionId] });
  } else {
    res.status(404).json({ error: 'Session not found' });
  }
});

app.post('/api/game/complete', (req, res) => {
  const { sessionId, moves, totalTime, playerName } = req.body;
  if (gameSessions[sessionId]) {
    gameSessions[sessionId].moves = moves;
    gameSessions[sessionId].totalTime = totalTime;
    gameSessions[sessionId].completed = true;
    gameSessions[sessionId].endTime = Date.now();
    
    let leaderboardInfo = null;
    if (gameSessions[sessionId].isDailyChallenge) {
      const gameType = gameSessions[sessionId].gameType;
      const today = new Date().toISOString().split('T')[0];
      
      if (!leaderboard[today]) {
        leaderboard[today] = {};
      }
      if (!leaderboard[today][gameType]) {
        leaderboard[today][gameType] = [];
      }
      
      const entry = {
        playerName: playerName || '匿名玩家',
        moves,
        totalTime,
        submittedAt: Date.now()
      };
      
      leaderboard[today][gameType].push(entry);
      leaderboard[today][gameType].sort((a, b) => a.moves - b.moves || a.totalTime - b.totalTime);
      leaderboard[today][gameType] = leaderboard[today][gameType].slice(0, 10);
      
      leaderboardInfo = {
        rank: leaderboard[today][gameType].findIndex(e => e === entry) + 1,
        top10: leaderboard[today][gameType]
      };
    }
    
    res.json({ 
      success: true, 
      session: gameSessions[sessionId],
      leaderboard: leaderboardInfo
    });
  } else {
    res.status(404).json({ error: 'Session not found' });
  }
});

app.get('/api/game/:sessionId', (req, res) => {
  const session = gameSessions[req.params.sessionId];
  if (session) {
    res.json(session);
  } else {
    res.status(404).json({ error: 'Session not found' });
  }
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
