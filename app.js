// app.js — Gaben Oracle Main UI Controller

let allHeroesCache = [];
let myRosterMap = new Map();
let currentSimMode = "counter";
let parsedStagingBattles = [];
let top3ResultsCache = [];

function showToast(msg) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.classList.remove("hidden");
  setTimeout(() => toast.classList.add("hidden"), 2800);
}

document.addEventListener("DOMContentLoaded", async () => {
  await initDatabase();
  await refreshGlobalData();
  setupNavigation();
  setupOracleTab();
  setupHistoryTab();
  setupRosterTab();
  setupSettingsTab();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
});

async function refreshGlobalData() {
  allHeroesCache = await db.heroes_master.orderBy("pos").toArray();
  const rosterArr = await db.my_roster.toArray();
  myRosterMap = new Map(rosterArr.map(r => [r.hero_id, r]));

  const battleCount = await db.battles.count();
  document.getElementById("trainedCountLabel").textContent = `${battleCount} Battles`;
  document.getElementById("metricTrainedCount").textContent = `${battleCount} Matches`;
  document.getElementById("archiveTotalBadge").textContent = `${battleCount} Saved`;
  document.getElementById("masterHeroCount").textContent = `${allHeroesCache.length} Heroes`;
}

// 1. NAVIGATION
function setupNavigation() {
  const navBtns = document.querySelectorAll(".nav-item");
  const panels = document.querySelectorAll(".tab-panel");

  navBtns.forEach(btn => {
    btn.addEventListener("click", async () => {
      const targetId = btn.dataset.tab;
      navBtns.forEach(b => b.classList.remove("active"));
      panels.forEach(p => p.classList.remove("active"));

      btn.classList.add("active");
      document.getElementById(targetId).classList.add("active");

      if (targetId === "tab-history") await renderBattleHistory();
      if (targetId === "tab-roster") await renderMyRoster();
      if (targetId === "tab-settings") await renderSettingsLists();
    });
  });

}

// 2. ORACLE TAB
function setupOracleTab() {
  buildLineupInputs("enemyInputsContainer", "enemy", false);
  buildLineupInputs("myInputsContainer", "my", true);

  const btnCounter = document.getElementById("btnModeCounter");
  const btnManual = document.getElementById("btnModeManual");
  const manualCard = document.getElementById("manualMyTeamCard");
  const runBtnText = document.getElementById("btnRunOracleText");

  btnCounter.addEventListener("click", () => {
    currentSimMode = "counter";
    btnCounter.classList.add("active");
    btnManual.classList.remove("active");
    manualCard.classList.add("hidden");
    runBtnText.textContent = "FIND COUNTERS";
    document.getElementById("simModeTitle").textContent = "ORACLE AUTO COUNTER";
  });

  btnManual.addEventListener("click", () => {
    currentSimMode = "manual";
    btnManual.classList.add("active");
    btnCounter.classList.remove("active");
    manualCard.classList.remove("hidden");
    runBtnText.textContent = "SIMULATE LINEUP";
    document.getElementById("simModeTitle").textContent = "ORACLE LINEUP SIMULATION";
  });

  document.getElementById("btnClearEnemy").addEventListener("click", () => clearInputs("enemy"));
  document.getElementById("btnClearMy").addEventListener("click", () => clearInputs("my"));
  document.getElementById("btnRunOracle").addEventListener("click", runOracleCalculation);
}

function buildLineupInputs(containerId, prefix, autoFillMyPower) {
  const container = document.getElementById(containerId);
  container.innerHTML = "";
  if (prefix === "enemy") {
    buildEnemyPicker(container);
    return;
  }
  const sortedByName = [...allHeroesCache].sort((a, b) => a.name.localeCompare(b.name));
  const optionsHtml = `<option value="">-- Select Hero --</option>` +
    sortedByName.map(h => `<option value="${h.id}">${h.name} (${h.role})</option>`).join("");

  for (let i = 0; i < 5; i++) {
    const row = document.createElement("div");
    row.className = "slot-input-row";
    row.innerHTML = `
      <select class="dark-select ${prefix}-hero-select" data-idx="${i}">${optionsHtml}</select>
      <input type="number" class="dark-input ${prefix}-power-input" data-idx="${i}" placeholder="Power" inputmode="numeric" />
    `;
    container.appendChild(row);
  }

  if (autoFillMyPower) {
    container.querySelectorAll(".my-hero-select").forEach(sel => {
      sel.addEventListener("change", (e) => {
        const idx = e.target.dataset.idx;
        const heroId = e.target.value;
        const powerInput = container.querySelector(`.my-power-input[data-idx="${idx}"]`);
        if (heroId && myRosterMap.has(heroId)) {
          powerInput.value = myRosterMap.get(heroId).current_power || "";
        }
      });
    });
  }
}

function clearInputs(prefix) {
  document.querySelectorAll(`.${prefix}-hero-select`).forEach(s => s.value = "");
  document.querySelectorAll(`.${prefix}-power-input`).forEach(i => i.value = "");
    if (prefix === "enemy") buildLineupInputs("enemyInputsContainer", "enemy", false);
}

function readTeamFromInputs(prefix) {
  const selects = document.querySelectorAll(`.${prefix}-hero-select`);
  const powers = document.querySelectorAll(`.${prefix}-power-input`);
  const team = [];
  for (let i = 0; i < 5; i++) {
    const hero_id = selects[i].value;
    const power = Number(powers[i].value) || 0;
    if (hero_id) team.push({ hero_id, power });
  }
  return team;
}

async function runOracleCalculation() {
  const enemyTeam = readTeamFromInputs("enemy");
  if (enemyTeam.length < 5) {
    showToast("Select all 5 enemy heroes first!");
    return;
  }

  try {
    const top3Box = document.getElementById("top3Selector");
    if (currentSimMode === "counter") {
      top3ResultsCache = await recommendBestCounters(enemyTeam, 3);
      if (top3ResultsCache.length === 0) {
        showToast("No valid counter team found.");
        return;
      }
      top3Box.classList.remove("hidden");
      top3Box.innerHTML = top3ResultsCache.map((res, idx) =>
        `<button class="top3-pill ${idx === 0 ? "active" : ""}" data-rank="${idx}">#${idx + 1} (${res.winProbability}%)</button>`
      ).join("");

      top3Box.querySelectorAll(".top3-pill").forEach(pill => {
        pill.addEventListener("click", () => {
          top3Box.querySelectorAll(".top3-pill").forEach(p => p.classList.remove("active"));
          pill.classList.add("active");
          displaySimulationResult(top3ResultsCache[Number(pill.dataset.rank)]);
        });
      });

      document.getElementById("resultsHeaderLabel").textContent = "RECOMMENDED COUNTER • LIVE ORDER";
      displaySimulationResult(top3ResultsCache[0]);
    } else {
      const myTeam = readTeamFromInputs("my");
      if (myTeam.length < 5) {
        showToast("Select all 5 of your heroes!");
        return;
      }
      top3Box.classList.add("hidden");
      document.getElementById("resultsHeaderLabel").textContent = "SIMULATED LINEUP • LIVE ORDER";
      const result = await simulateMatchup(myTeam, enemyTeam);
      displaySimulationResult(result);
    }
  } catch (err) {
    showToast(err.message);
  }
}

function displaySimulationResult(res) {
  document.getElementById("predictionCard").classList.remove("hidden");

  const prob = res.winProbability;
  const count = res.matchedBattlesCount;
  const color = count === 0 ? "var(--text-muted)" : prob >= 70 ? "var(--green)" : prob >= 45 ? "var(--gold)" : "var(--red)";

  const winEl = document.getElementById("winPercentDisplay");
  winEl.textContent = count === 0 ? "No data yet" : `${count < 5 ? "≈ " : ""}${Math.round(prob)}% WIN`;
  winEl.style.color = color;
  winEl.style.opacity = count > 0 && count < 5 ? "0.7" : "1";

  const bar = document.getElementById("winBar");
  bar.style.width = count === 0 ? "0%" : `${prob}%`;
  bar.style.background = color;

  const level = count >= 20 ? "Reliable" : count >= 5 ? "Medium confidence" : "Low data";
  document.getElementById("confidenceLabel").textContent =
    count === 0 ? "No similar battles found" : `${level} • ${count} similar battle${count === 1 ? "" : "s"}`;

  const allPowers = [...res.mySorted, ...res.enemySorted].every(h => h.power > 0);
  const diff = res.mySorted.reduce((s, h) => s + h.power, 0) - res.enemySorted.reduce((s, h) => s + h.power, 0);
  const diffPill = document.getElementById("powerDiffPill");
  diffPill.classList.toggle("hidden", !allPowers);
  diffPill.textContent = `Power Diff: ${diff >= 0 ? "+" : ""}${diff.toLocaleString()}`;
  diffPill.className = "trend-pill" + (diff < 0 ? " neg" : "") + (allPowers ? "" : " hidden");

  const heroMap = new Map(allHeroesCache.map(h => [h.id, h]));
  document.getElementById("sortedRosterList").innerHTML = res.mySorted.map(member => {
    const info = heroMap.get(member.hero_id) || { name: member.hero_id, role: "?", faction: "?" };
    return `
      <div class="pos-row">
        <div class="pos-left">
          <span class="pos-badge">POS ${member.slot_position}</span>
          <div>
            <div class="hero-title">${info.name}</div>
            <div class="hero-meta">${info.faction} • ${info.role}</div>
          </div>
        </div>
        <div class="pos-power">${member.power.toLocaleString()}</div>
      </div>
    `;
  }).join("");
}
// 3. HISTORY & BATCH OCR TAB
function setupHistoryTab() {
  setupManualImport();
  const fileInput = document.getElementById("screenshotInput");
  fileInput.addEventListener("change", async (e) => {
    if (!e.target.files.length) return;
    const progressBox = document.getElementById("ocrProgressBox");
    const progressText = document.getElementById("ocrProgressText");
    const progressBar = document.getElementById("ocrProgressBar");

    progressBox.classList.remove("hidden");
    parsedStagingBattles = [];

    const batchResults = await processBatchScreenshots(e.target.files, (curr, total, name) => {
      progressText.textContent = `Scanning ${curr} / ${total}: ${name}`;
      progressBar.style.width = `${Math.round((curr / total) * 100)}%`;
    });

    progressBox.classList.add("hidden");
    fileInput.value = "";

    const mode = document.getElementById("uploadBattleMode").value;
    batchResults.forEach(item => {
      if (item.status === "ok") {
        parsedStagingBattles.push({ ...item.data, mode });
      } else {
        showToast(`Error (${item.fileName}): ${item.error}`);
      }
    });

    renderStagingArea();
  });

  document.getElementById("btnSaveAllParsed").addEventListener("click", async () => {
    if (!parsedStagingBattles.length) return;
    for (const b of parsedStagingBattles) {
      await saveBattleRecord({
        mode: b.mode,
        winnerSide: b.winner_side,
        leftTeam: b.left_team,
        rightTeam: b.right_team
      });
    }
    showToast(`Saved ${parsedStagingBattles.length} battles to Oracle DB!`);
    parsedStagingBattles = [];
    renderStagingArea();
    await refreshGlobalData();
    await renderBattleHistory();
  });

  document.getElementById("archiveModeFilter")?.addEventListener("change", renderBattleHistory);
  document.getElementById("archiveHeroSearch")?.addEventListener("input", renderBattleHistory);
}

function renderStagingArea() {
  const area = document.getElementById("stagingArea");
  const list = document.getElementById("stagingList");
  if (!parsedStagingBattles.length) {
    area.classList.add("hidden");
    return;
  }

  area.classList.remove("hidden");
  document.getElementById("stagingTitle").textContent = `PARSED BATTLES PREVIEW (${parsedStagingBattles.length})`;
  const heroMap = new Map(allHeroesCache.map(h => [h.id, h.name]));

  list.innerHTML = parsedStagingBattles.map((b, idx) => {
    const winArr = b.winner_side === "LEFT" ? b.left_team : b.right_team;
    const loseArr = b.winner_side === "LEFT" ? b.right_team : b.left_team;
    const winNames = winArr.map(h => heroMap.get(h.hero_id) || h.hero_id).join(" → ");
    const loseNames = loseArr.map(h => heroMap.get(h.hero_id) || h.hero_id).join(" → ");
    const dom = calculateDominanceScore(winArr, loseArr);

    return `
      <div class="battle-card-item">
        <div class="battle-card-top">
          <span class="badge-gold">${b.mode} • Dom: ${Math.round(dom * 100)}%</span>
          <div style="display:flex; gap:10px;">
            <button class="text-btn" style="color:var(--gold)" onclick="swapStagingWinner(${idx})">⇄ Swap Win</button>
            <button class="text-btn" onclick="removeStagingItem(${idx})">Remove</button>
          </div>
        </div>
        <div class="teams-vs">
          <div class="win-line">WIN (1→5): ${winNames}</div>
          <div class="lose-line">LOSE (1→5): ${loseNames}</div>
        </div>
      </div>
    `;
  }).join("");
}

window.swapStagingWinner = function(idx) {
  const item = parsedStagingBattles[idx];
  item.winner_side = item.winner_side === "LEFT" ? "RIGHT" : "LEFT";
  renderStagingArea();
};

window.removeStagingItem = function(idx) {
  parsedStagingBattles.splice(idx, 1);
  renderStagingArea();
};

async function renderBattleHistory() {
  const modeFilter = document.getElementById("archiveModeFilter")?.value || "ALL";
  const heroQuery = (document.getElementById("archiveHeroSearch")?.value || "").toLowerCase().trim();

  const allBattles = await db.battles.orderBy("battle_id").reverse().toArray();
  const participants = await db.battle_participants.toArray();
  const heroMap = new Map(allHeroesCache.map(h => [h.id, h.name]));

  const filtered = allBattles.filter(b => {
    if (modeFilter !== "ALL" && b.mode !== modeFilter) return false;
    if (heroQuery) {
      const parts = participants.filter(p => p.battle_id === b.battle_id);
      const hasHero = parts.some(p => (heroMap.get(p.hero_id) || p.hero_id).toLowerCase().includes(heroQuery));
      if (!hasHero) return false;
    }
    return true;
  });

  document.getElementById("archiveTotalBadge").textContent = `${filtered.length} / ${allBattles.length}`;

  const listEl = document.getElementById("battleHistoryList");
  if (!filtered.length) {
    listEl.innerHTML = `<div class="empty-hint">No matching battles found.</div>`;
    return;
  }

  listEl.innerHTML = filtered.slice(0, 100).map(b => {
    const parts = participants.filter(p => p.battle_id === b.battle_id);
    const winTeam = parts.filter(p => p.side === "WIN").sort((a, x) => a.slot_position - x.slot_position);
    const loseTeam = parts.filter(p => p.side === "LOSE").sort((a, x) => a.slot_position - x.slot_position);

    const winStr = winTeam.map(p => heroMap.get(p.hero_id) || p.hero_id).join(" → ");
    const loseStr = loseTeam.map(p => heroMap.get(p.hero_id) || p.hero_id).join(" → ");

    const winPowK = Math.round((b.win_total_power || 0) / 1000);
    const losePowK = Math.round((b.lose_total_power || 0) / 1000);

    const renderHeroStats = (team, labelColor) => team.map(p => `
      <div style="display:flex; justify-content:space-between; font-size:11px; padding:3px 0; border-bottom:1px solid rgba(255,255,255,0.05);">
        <span style="color:${labelColor}; font-weight:600;">#${p.slot_position} ${heroMap.get(p.hero_id) || p.hero_id}</span>
        <span style="color:var(--gold);">${p.power.toLocaleString()}</span>
        <span style="color:var(--text-muted);">⚔️ ${Math.round(p.damage_dealt / 1000)}K | 🛡️ ${Math.round(p.damage_taken / 1000)}K</span>
      </div>
    `).join("");

    return `
      <details class="battle-card-item">
        <summary style="list-style:none; cursor:pointer;">
          <div class="battle-card-top">
            <span class="badge-cyan">#${b.battle_id} • ${b.mode} • Dom: ${Math.round(b.dominance_score * 100)}%</span>
            <span style="color:var(--text-muted); font-weight:600;">${winPowK}K vs ${losePowK}K (${b.power_diff >= 0 ? "+" : ""}${Math.round(b.power_diff / 1000)}K)</span>
          </div>
          <div class="teams-vs">
            <div class="win-line">WIN: ${winStr}</div>
            <div class="lose-line">LOSE: ${loseStr}</div>
          </div>
        </summary>
        <div style="margin-top:10px; padding-top:8px; border-top:1px solid var(--border-subtle);">
          <div style="font-size:10px; color:var(--green); font-weight:700; margin-bottom:4px;">WINNER DETAILS (POWER • DMG • TAKEN)</div>
          ${renderHeroStats(winTeam, "var(--green)")}
          <div style="font-size:10px; color:var(--red); font-weight:700; margin:8px 0 4px;">LOSER DETAILS (POWER • DMG • TAKEN)</div>
          ${renderHeroStats(loseTeam, "var(--text-main)")}
                    <div style="display:flex; gap:16px; margin-top:10px;">
            <button class="text-btn" style="color:var(--gold)" onclick="editBattle(${b.battle_id}, this)">Edit</button>
            <button class="text-btn" style="color:var(--red)" onclick="removeBattle(${b.battle_id})">Delete</button>
          </div>
        </div>
      </details>
    `;
  }).join("");
}

// 4. MY ROSTER TAB
function setupRosterTab() {
  document.getElementById("rosterSearchInput").addEventListener("input", renderMyRoster);
}

async function renderMyRoster() {
  const query = document.getElementById("rosterSearchInput").value.toLowerCase().trim();
  const listEl = document.getElementById("myRosterList");

  const filtered = allHeroesCache.filter(h =>
    h.name.toLowerCase().includes(query) || h.faction.toLowerCase().includes(query)
  );

  filtered.sort((a, b) => {
    const actA = myRosterMap.get(a.id)?.is_active ? 1 : 0;
    const actB = myRosterMap.get(b.id)?.is_active ? 1 : 0;
    if (actB !== actA) return actB - actA;
    return (myRosterMap.get(b.id)?.current_power || 0) - (myRosterMap.get(a.id)?.current_power || 0);
  });

  const activeCount = Array.from(myRosterMap.values()).filter(r => r.is_active && r.current_power > 0).length;
  document.getElementById("activeRosterCount").textContent = `${activeCount} Active`;

  listEl.innerHTML = filtered.map(h => {
    const saved = myRosterMap.get(h.id) || { current_power: "", is_active: false };
    return `
      <div class="roster-item">
        <div>
          <div class="hero-title">${h.name}</div>
          <div class="hero-meta">${h.faction} • ${h.role} (Pos #${h.pos})</div>
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          <input type="number" class="roster-power-input" data-heroid="${h.id}" value="${saved.current_power || ""}" placeholder="Power" inputmode="numeric" />
          <input type="checkbox" class="roster-toggle" data-heroid="${h.id}" ${saved.is_active ? "checked" : ""} />
        </div>
      </div>
    `;
  }).join("");

  listEl.querySelectorAll(".roster-power-input, .roster-toggle").forEach(el => {
    el.addEventListener("change", async (e) => {
      const heroId = e.target.dataset.heroid;
      const row = e.target.closest(".roster-item");
      const pow = Number(row.querySelector(".roster-power-input").value) || 0;
      const active = row.querySelector(".roster-toggle").checked;
      await saveMyHero(heroId, pow, active);
      await refreshGlobalData();
      const count = Array.from(myRosterMap.values()).filter(r => r.is_active && r.current_power > 0).length;
      document.getElementById("activeRosterCount").textContent = `${count} Active`;
    });
  });
}

// 5. SETTINGS TAB
function setupSettingsTab() {
  const apiInput = document.getElementById("apiKeyInput");
  const existingKey = getApiKey();
  if (existingKey) {
    apiInput.value = existingKey;
    document.getElementById("apiKeyStatus").textContent = "✓ API Key is saved locally on this device.";
  }

  document.getElementById("btnSaveApiKey").addEventListener("click", () => {
    saveApiKey(apiInput.value);
    document.getElementById("apiKeyStatus").textContent = "✓ Gemini API Key saved securely!";
    showToast("API Key saved locally!");
  });

  document.getElementById("btnExportJson").addEventListener("click", async () => {
    await exportFullBackup();
    showToast("Backup JSON downloaded!");
  });

  document.getElementById("importJsonInput").addEventListener("change", async (e) => {
    if (!e.target.files.length) return;
    try {
      const text = await e.target.files[0].text();
      await importFullBackup(text);
      await refreshGlobalData();
      buildLineupInputs("enemyInputsContainer", "enemy", false);
      buildLineupInputs("myInputsContainer", "my", true);
      await renderSettingsLists();
      showToast("Backup restored successfully!");
    } catch (err) {
      showToast(err.message);
    }
    e.target.value = "";
  });

  document.getElementById("btnAddNewHero").addEventListener("click", async () => {
    const name = document.getElementById("newHeroName").value.trim();
    const afterId = document.getElementById("newHeroAfterSelect").value;
    const role = document.getElementById("newHeroRole").value;
    const faction = document.getElementById("newHeroFaction").value;

    if (!name) {
      showToast("Enter the new hero's name!");
      return;
    }

    await addCustomHero(name, afterId, role, faction);
    document.getElementById("newHeroName").value = "";
    await refreshGlobalData();
    buildLineupInputs("enemyInputsContainer", "enemy", false);
    buildLineupInputs("myInputsContainer", "my", true);
    await renderSettingsLists();
    showToast(`${name} inserted into Position Order!`);
  });
}

async function renderSettingsLists() {
  const afterSelect = document.getElementById("newHeroAfterSelect");
  afterSelect.innerHTML = `<option value="">At the very front (Before ${allHeroesCache[0]?.name || "Chabba"})</option>` +
    allHeroesCache.map(h => `<option value="${h.id}">Behind: ${h.name} (Pos ${h.pos})</option>`).join("");

  const posList = document.getElementById("masterPositionList");
  posList.innerHTML = allHeroesCache.map((h, idx) => `
    <div class="pos-order-row">
      <span><strong>#${idx + 1}</strong> ${h.name} <small style="color:var(--text-muted)">(${h.faction} • ${h.role})</small></span>
      <span style="color:var(--cyan)">Index: ${h.pos}</span>
    </div>
  `).join("");
}
// Kézi (szöveges) bevitel a History fülön
function setupManualImport() {
  const box = document.createElement("details");
  box.style.margin = "12px 0";
  box.innerHTML = `
    <summary style="cursor:pointer; color:var(--gold); font-weight:700;">✍️ Kézi bevitel szövegből</summary>
    <textarea id="manualText" class="dark-input" rows="14" style="width:100%; box-sizing:border-box; margin-top:8px;"
      placeholder="VICTORY&#10;BAL&#10;Dante; 150030; 1486581; 164112; 0&#10;...&#10;JOBB&#10;..."></textarea>
    <button type="button" id="btnParseManual" style="margin-top:8px;">Beolvasás</button>
    <div id="manualError" style="color:var(--red); margin-top:6px;"></div>
  `;

  const staging = document.getElementById("stagingArea");
  staging.parentNode.insertBefore(box, staging);

  const textEl = box.querySelector("#manualText");
  const errorEl = box.querySelector("#manualError");
  const button = box.querySelector("#btnParseManual");
  button.className = document.getElementById("btnSaveAllParsed").className;

  button.addEventListener("click", async () => {
    errorEl.textContent = "";
    try {
      const battle = await parseManualBattle(textEl.value);
      const mode = document.getElementById("uploadBattleMode").value;
      parsedStagingBattles.push({ ...battle, mode });
      renderStagingArea();
      textEl.value = "";
    } catch (err) {
      errorEl.textContent = err.message;
    }
  });
}
window.removeBattle = async function(battleId) {
  if (!confirm(`Delete battle #${battleId}?`)) return;
  await deleteBattle(battleId);
  await refreshGlobalData();
  await renderBattleHistory();
  showToast("Battle deleted.");
};

window.editBattle = async function(battleId, btn) {
  const card = btn.closest(".battle-card-item");
  if (card.querySelector(".battle-editor")) return;

  const parts = await db.battle_participants.where("battle_id").equals(battleId).toArray();
  parts.sort((a, b) => b.side.localeCompare(a.side) || a.slot_position - b.slot_position);
  const heroes = [...allHeroesCache].sort((a, b) => a.name.localeCompare(b.name));

  const editor = document.createElement("div");
  editor.className = "battle-editor";
  editor.innerHTML = parts.map(p => {
    const unknown = heroes.some(h => h.id === p.hero_id)
      ? "" : `<option value="${p.hero_id}" selected>Unknown: ${p.hero_id}</option>`;
    const options = heroes.map(h =>
      `<option value="${h.id}" ${h.id === p.hero_id ? "selected" : ""}>${h.name}</option>`).join("");
    return `<div style="display:flex; gap:8px; align-items:center; margin-top:6px;">
      <small style="width:40px;">${p.side}</small>
      <select class="dark-select" data-pid="${p.id}">${unknown}${options}</select>
    </div>`;
  }).join("") + `<button class="text-btn" style="color:var(--green); margin-top:10px;">Save changes</button>`;
  card.appendChild(editor);

  editor.querySelector("button").addEventListener("click", async () => {
    const changes = {};
    editor.querySelectorAll("select").forEach(s => changes[s.dataset.pid] = s.value);
    try {
      await updateBattleHeroes(battleId, changes);
      await renderBattleHistory();
      showToast("Battle updated.");
    } catch (err) {
      showToast(err.message);
    }
  });
};
function buildEnemyPicker(container) {
  container.innerHTML = `
    <input type="search" class="dark-input hero-search" placeholder="🔍 Search hero..." autocomplete="off" />
    <div class="hero-results" style="display:flex; flex-wrap:wrap; gap:6px;"></div>
    <div style="display:grid; grid-template-columns:repeat(5, minmax(0, 1fr)); gap:6px;">
      ${[0, 1, 2, 3, 4].map(i => `
        <div>
          <input type="hidden" class="enemy-hero-select" />
          <button type="button" class="hero-tile" style="width:100%; height:52px; border-radius:8px; border:1px solid var(--border-subtle); background:var(--bg-elevated); color:var(--text-muted); font-size:11px; font-weight:700; overflow-wrap:anywhere;">${i + 1}</button>
          <input type="number" class="dark-input enemy-power-input" placeholder="Power" inputmode="numeric" style="margin-top:4px; padding:7px 2px; font-size:12px; text-align:center;" />
        </div>`).join("")}
    </div>`;

  const search = container.querySelector(".hero-search");
  const results = container.querySelector(".hero-results");
  const slots = container.querySelectorAll(".enemy-hero-select");
  const tiles = container.querySelectorAll(".hero-tile");
  const powers = container.querySelectorAll(".enemy-power-input");

  function setSlot(i, hero) {
    slots[i].value = hero ? hero.id : "";
    tiles[i].textContent = hero ? `${hero.name} ✕` : i + 1;
    tiles[i].style.borderColor = hero ? "var(--gold)" : "var(--border-subtle)";
    tiles[i].style.color = hero ? "var(--text-main)" : "var(--text-muted)";
    if (!hero) powers[i].value = "";
  }

  tiles.forEach((tile, i) => tile.addEventListener("click", () => setSlot(i, null)));

  search.addEventListener("input", () => {
    const q = search.value.toLowerCase().trim();
    results.innerHTML = "";
    if (!q) return;

    const used = new Set([...slots].map(s => s.value));
    allHeroesCache
      .filter(h => h.name.toLowerCase().includes(q) && !used.has(h.id))
      .sort((a, b) => b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q))
      .slice(0, 8)
      .forEach(hero => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "top3-pill";
        btn.style.cssText = "padding:9px 12px; font-size:13px;";
        btn.textContent = hero.name;
        btn.addEventListener("click", () => {
          const free = [...slots].findIndex(s => !s.value);
          if (free === -1) return showToast("Lineup is full. Tap a hero to remove it.");
          setSlot(free, hero);
          search.value = "";
          results.innerHTML = "";
        });
        results.appendChild(btn);
      });
  });
}
