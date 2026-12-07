(() => {
  "use strict";

  const difficulties = {
    easy: { label: "Easy", columns: 4, pairs: 8 },
    medium: { label: "Medium", columns: 5, pairs: 10 },
    hard: { label: "Hard", columns: 6, pairs: 18 }
  };

  const symbols = ["☀", "☾", "✿", "❋", "✦", "♢", "☁", "❀", "☂", "♬", "❄", "♧", "☯", "❃", "✺", "♙", "⚓", "☄"];
  const leaderboardKey = "brainMasterLeaderboard";
  const elements = {
    home: document.getElementById("home-view"),
    game: document.getElementById("game-view"),
    footer: document.getElementById("site-footer"),
    grid: document.getElementById("card-grid"),
    playerName: document.getElementById("player-name"),
    gamePlayer: document.getElementById("game-player"),
    timer: document.getElementById("timer"),
    moves: document.getElementById("moves"),
    score: document.getElementById("score"),
    matched: document.getElementById("matched"),
    progress: document.getElementById("progress-bar"),
    progressFill: document.getElementById("progress-fill"),
    leaderboard: document.getElementById("leaderboard-list"),
    sound: document.getElementById("sound-toggle"),
    overlay: document.getElementById("win-overlay"),
    toast: document.getElementById("toast")
  };

  let difficulty = "easy";
  let player = "Player";
  let moves = 0;
  let matchedPairs = 0;
  let elapsedSeconds = 0;
  let firstCard = null;
  let secondCard = null;
  let lockBoard = false;
  let timerInterval = null;
  let toastTimeout = null;
  let soundEnabled = true;
  let audioContext = null;

  function readLeaderboard() {
    try {
      const saved = JSON.parse(localStorage.getItem(leaderboardKey) || "[]");
      if (!Array.isArray(saved)) return [];
      return saved.filter((entry) =>
        entry && typeof entry.name === "string" &&
        Number.isFinite(entry.score) && typeof entry.difficulty === "string" &&
        Number.isFinite(entry.time) && Number.isFinite(entry.moves)
      ).slice(0, 5);
    } catch (error) {
      console.error("Could not read the Brain Master leaderboard.", error);
      return [];
    }
  }

  function saveLeaderboard(entries) {
    try {
      localStorage.setItem(leaderboardKey, JSON.stringify(entries));
    } catch (error) {
      console.error("Could not save the Brain Master leaderboard.", error);
      showToast("Your score could not be saved on this device.");
    }
  }

  function renderLeaderboard() {
    const entries = readLeaderboard();
    elements.leaderboard.replaceChildren();

    if (entries.length === 0) {
      const empty = document.createElement("li");
      empty.className = "leaderboard-empty";
      empty.innerHTML = '<span aria-hidden="true">✧</span><span>Your first best run is waiting.</span>';
      elements.leaderboard.append(empty);
      return;
    }

    entries.forEach((entry, index) => {
      const row = document.createElement("li");
      row.className = "leaderboard-row";
      row.innerHTML = `
        <span class="rank-number">${String(index + 1).padStart(2, "0")}</span>
        <span class="leaderboard-name"></span>
        <span class="leaderboard-score">${entry.score.toLocaleString()}</span>`;
      const name = row.querySelector(".leaderboard-name");
      name.textContent = entry.name;
      const detail = document.createElement("span");
      detail.className = "leaderboard-detail";
      detail.textContent = `${entry.difficulty} · ${formatTime(entry.time)} · ${entry.moves} moves`;
      name.append(detail);
      elements.leaderboard.append(row);
    });
  }

  function formatTime(seconds) {
    const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
    const remainder = (seconds % 60).toString().padStart(2, "0");
    return `${minutes}:${remainder}`;
  }

  function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add("visible");
    window.clearTimeout(toastTimeout);
    toastTimeout = window.setTimeout(() => elements.toast.classList.remove("visible"), 2600);
  }

  function playTone(frequency, duration = 0.11, waveform = "sine") {
    if (!soundEnabled) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!audioContext) audioContext = new AudioContextClass();
      if (audioContext.state === "suspended") audioContext.resume();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = waveform;
      oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime);
      gain.gain.setValueAtTime(0.055, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start();
      oscillator.stop(audioContext.currentTime + duration);
    } catch (error) {
      console.error("Could not play the game sound.", error);
    }
  }

  function setDifficulty(nextDifficulty) {
    if (!difficulties[nextDifficulty]) return;
    difficulty = nextDifficulty;
    document.querySelectorAll(".difficulty-card").forEach((button) => {
      const isSelected = button.dataset.difficulty === difficulty;
      button.classList.toggle("selected", isSelected);
      button.setAttribute("aria-pressed", String(isSelected));
    });
  }

  function createCard(symbol, index) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "memory-card";
    card.dataset.symbol = symbol;
    card.setAttribute("aria-label", `Card ${index + 1}, face down`);
    card.setAttribute("aria-pressed", "false");
    card.innerHTML = `
      <span class="card-inner">
        <span class="card-face card-back-face" aria-hidden="true"><span class="card-back-mark">✳</span></span>
        <span class="card-face card-front-face" aria-hidden="true"><span class="card-symbol">${symbol}</span></span>
      </span>`;
    card.addEventListener("click", () => revealCard(card));
    return card;
  }

  function shuffle(cards) {
    for (let index = cards.length - 1; index > 0; index -= 1) {
      const randomIndex = Math.floor(Math.random() * (index + 1));
      [cards[index], cards[randomIndex]] = [cards[randomIndex], cards[index]];
    }
    return cards;
  }

  function startGame() {
    const selectedName = elements.playerName.value.trim().replace(/\s+/g, " ");
    player = selectedName ? selectedName.slice(0, 20) : "Player";
    moves = 0;
    matchedPairs = 0;
    elapsedSeconds = 0;
    firstCard = null;
    secondCard = null;
    lockBoard = false;
    window.clearInterval(timerInterval);

    const config = difficulties[difficulty];
    const chosenSymbols = symbols.slice(0, config.pairs);
    const deck = shuffle([...chosenSymbols, ...chosenSymbols]);
    elements.grid.className = `card-grid grid-${difficulty}`;
    elements.grid.replaceChildren(...deck.map(createCard));
    elements.gamePlayer.textContent = `, ${player}`;
    elements.timer.textContent = "00:00";
    elements.moves.textContent = "0";
    elements.score.textContent = "0";
    elements.matched.innerHTML = `0 <span class="stat-total">/ ${config.pairs}</span>`;
    elements.progress.setAttribute("aria-valuemax", String(config.pairs));
    elements.progress.setAttribute("aria-valuenow", "0");
    elements.progressFill.style.width = "0%";
    elements.home.hidden = true;
    elements.footer.hidden = true;
    elements.game.hidden = false;
    elements.overlay.hidden = true;
    window.scrollTo({ top: 0, behavior: "smooth" });
    timerInterval = window.setInterval(updateTimer, 1000);
    document.getElementById("home-button").focus();
  }

  function updateTimer() {
    elapsedSeconds += 1;
    elements.timer.textContent = formatTime(elapsedSeconds);
    updateScore();
  }

  function updateScore() {
    const score = Math.max(0, matchedPairs * 100 - Math.max(0, moves - matchedPairs) * 12 - elapsedSeconds * 2);
    elements.score.textContent = score.toLocaleString();
    return score;
  }

  function revealCard(card) {
    if (lockBoard || card === firstCard || card.classList.contains("is-matched")) return;
    card.classList.add("is-flipped");
    card.setAttribute("aria-pressed", "true");
    card.setAttribute("aria-label", `Card showing ${card.dataset.symbol}`);
    playTone(440 + Math.random() * 110, 0.09);

    if (!firstCard) {
      firstCard = card;
      return;
    }

    secondCard = card;
    moves += 1;
    elements.moves.textContent = String(moves);

    if (firstCard.dataset.symbol === secondCard.dataset.symbol) {
      firstCard.classList.add("is-matched");
      secondCard.classList.add("is-matched");
      firstCard.setAttribute("aria-label", `Matched card showing ${firstCard.dataset.symbol}`);
      secondCard.setAttribute("aria-label", `Matched card showing ${secondCard.dataset.symbol}`);
      firstCard.setAttribute("aria-pressed", "true");
      secondCard.setAttribute("aria-pressed", "true");
      matchedPairs += 1;
      elements.matched.innerHTML = `${matchedPairs} <span class="stat-total">/ ${difficulties[difficulty].pairs}</span>`;
      elements.progress.setAttribute("aria-valuenow", String(matchedPairs));
      elements.progressFill.style.width = `${(matchedPairs / difficulties[difficulty].pairs) * 100}%`;
      updateScore();
      playTone(660, 0.12);
      window.setTimeout(() => {
        firstCard = null;
        secondCard = null;
        if (matchedPairs === difficulties[difficulty].pairs) finishGame();
      }, 360);
      return;
    }

    lockBoard = true;
    window.setTimeout(() => {
      [firstCard, secondCard].forEach((openCard) => {
        openCard.classList.remove("is-flipped");
        openCard.setAttribute("aria-pressed", "false");
        openCard.setAttribute("aria-label", "Card face down");
      });
      firstCard = null;
      secondCard = null;
      lockBoard = false;
    }, 850);
  }

  function finishGame() {
    window.clearInterval(timerInterval);
    const score = updateScore();
    const entry = {
      name: player,
      score,
      difficulty: difficulties[difficulty].label,
      time: elapsedSeconds,
      moves
    };
    const leaderboard = [...readLeaderboard(), entry]
      .sort((a, b) => b.score - a.score || a.time - b.time || a.moves - b.moves)
      .slice(0, 5);
    saveLeaderboard(leaderboard);
    renderLeaderboard();

    document.getElementById("win-time").textContent = formatTime(elapsedSeconds);
    document.getElementById("win-moves").textContent = String(moves);
    document.getElementById("win-score").textContent = score.toLocaleString();
    document.getElementById("win-message").textContent =
      `${player}, you found every pair in ${difficulties[difficulty].label.toLowerCase()} mode.`;
    elements.overlay.hidden = false;
    document.getElementById("play-again").focus();
    playTone(523, 0.18);
    window.setTimeout(() => playTone(659, 0.18), 120);
    window.setTimeout(() => playTone(784, 0.24), 240);
    launchConfetti();
  }

  function launchConfetti() {
    const colors = ["#a98cff", "#71a7ff", "#d9c8ff", "#8ce0bb", "#e7c779"];
    for (let index = 0; index < 65; index += 1) {
      const piece = document.createElement("span");
      piece.className = "confetti-piece";
      piece.setAttribute("aria-hidden", "true");
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.backgroundColor = colors[index % colors.length];
      piece.style.setProperty("--drift", `${Math.random() * 180 - 90}px`);
      piece.style.setProperty("--spin", `${Math.random() * 900 - 450}deg`);
      piece.style.animationDuration = `${2.2 + Math.random() * 2.2}s`;
      piece.style.animationDelay = `${Math.random() * 0.8}s`;
      document.body.append(piece);
      window.setTimeout(() => piece.remove(), 5500);
    }
  }

  function goHome() {
    window.clearInterval(timerInterval);
    elements.overlay.hidden = true;
    elements.game.hidden = true;
    elements.home.hidden = false;
    elements.footer.hidden = false;
    renderLeaderboard();
    window.scrollTo({ top: 0, behavior: "smooth" });
    document.getElementById("hero-start").focus();
  }

  document.querySelectorAll(".difficulty-card").forEach((button) => {
    button.addEventListener("click", () => setDifficulty(button.dataset.difficulty));
  });
  document.getElementById("hero-start").addEventListener("click", () => {
    document.getElementById("play-section").scrollIntoView({ behavior: "smooth", block: "start" });
    window.setTimeout(() => elements.playerName.focus(), 380);
  });
  document.getElementById("start-game").addEventListener("click", startGame);
  document.getElementById("restart-game").addEventListener("click", () => {
    startGame();
    showToast("Fresh shuffle. You’ve got this!");
  });
  document.getElementById("home-button").addEventListener("click", goHome);
  document.getElementById("win-home").addEventListener("click", goHome);
  document.getElementById("play-again").addEventListener("click", startGame);
  document.getElementById("brand-home").addEventListener("click", (event) => {
    event.preventDefault();
    if (!elements.game.hidden) goHome();
    else window.scrollTo({ top: 0, behavior: "smooth" });
  });
  document.getElementById("footer-home").addEventListener("click", (event) => {
    event.preventDefault();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  document.getElementById("leaderboard-link").addEventListener("click", (event) => {
    if (!elements.home.hidden) return;
    event.preventDefault();
    goHome();
    window.setTimeout(() => document.getElementById("leaderboard").scrollIntoView({ behavior: "smooth" }), 100);
  });
  elements.sound.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    elements.sound.setAttribute("aria-pressed", String(soundEnabled));
    elements.sound.setAttribute("aria-label", soundEnabled ? "Turn sound off" : "Turn sound on");
    elements.sound.title = soundEnabled ? "Turn sound off" : "Turn sound on";
    showToast(soundEnabled ? "Sound is on." : "Sound is off.");
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !elements.overlay.hidden) {
      elements.overlay.hidden = true;
      document.getElementById("restart-game").focus();
    }
  });

  renderLeaderboard();
})();