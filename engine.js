// engine.js
// Tanuló AI szimulátor és Counter-ajánló motor

// Segédfüggvény: szomszédos hős-párosok kinyerése a harctéri sorrendből (pl. "dante|nebula")
function getAdjacentPairs(sortedHeroIds) {
  const pairs = [];
  for (let i = 0; i < sortedHeroIds.length - 1; i++) {
    pairs.push(`${sortedHeroIds[i]}|${sortedHeroIds[i + 1]}`);
  }
  return pairs;
}

// 1. Összes korábbi csata betöltése strukturált formában a Dexie-ből
async function loadTrainingDataset() {
  const battles = await db.battles.toArray();
  const participants = await db.battle_participants.toArray();

  const partByBattle = new Map();
  for (const p of participants) {
    if (!partByBattle.has(p.battle_id)) partByBattle.set(p.battle_id, []);
    partByBattle.get(p.battle_id).push(p);
  }

  return battles.map(b => {
    const list = partByBattle.get(b.battle_id) || [];
    const winTeam = list.filter(p => p.side === "WIN").sort((a, b) => a.slot_position - b.slot_position);
    const loseTeam = list.filter(p => p.side === "LOSE").sort((a, b) => a.slot_position - b.slot_position);
    return { ...b, winTeam, loseTeam };
  }).filter(b => b.winTeam.length === 5 && b.loseTeam.length === 5);
}

// 2. Két 5-ös csapat hasonlóságának mérése (0.0 - 1.0 között, pozíció- és szinergia-érzékeny)
function calculateTeamSimilarity(teamIdsA, teamIdsB) {
  const setA = new Set(teamIdsA);
  const sharedHeroes = teamIdsB.filter(id => setA.has(id)).length;
  const heroOverlapScore = sharedHeroes / 5; // Hány hős egyezik (0.0 - 1.0)

  // Szomszédsági (pozíció) egyezés: ugyanazok állnak-e egymás mellett (pl. Nebula buff)
  const pairsA = new Set(getAdjacentPairs(teamIdsA));
  const pairsB = getAdjacentPairs(teamIdsB);
  const sharedPairs = pairsB.filter(p => pairsA.has(p)).length;
  const synergyScore = pairsB.length > 0 ? sharedPairs / pairsB.length : 0;

  // 65% súly a hősökre, 35% súly a pontos szomszédsági sorrendre
  return (heroOverlapScore * 0.65) + (synergyScore * 0.35);
}

// 3. FŐ SZIMULÁTOR: Kiszámolja a győzelmi esélyt (%) egy konkrét felállásra
// myTeam / enemyTeam: [{ hero_id, power }, ...] (5-5 elem)
async function simulateMatchup(myTeamRaw, enemyTeamRaw, preloadedDataset = null, preloadedHeroes = null) {
  const allHeroes = preloadedHeroes || await db.heroes_master.toArray();
  const dataset = preloadedDataset || await loadTrainingDataset();

  const myTeam = sortTeamByPosition(myTeamRaw, allHeroes);
  const enemyTeam = sortTeamByPosition(enemyTeamRaw, allHeroes);

  const myIds = myTeam.map(h => h.hero_id);
  const enemyIds = enemyTeam.map(h => h.hero_id);

  const myTotalPower = myTeam.reduce((s, h) => s + Number(h.power || 0), 0);
  const enemyTotalPower = enemyTeam.reduce((s, h) => s + Number(h.power || 0), 0);
  const currentPowerRatio = enemyTeam.every(h => Number(h.power) > 0) ? myTotalPower / enemyTotalPower : 1.0;

  if (dataset.length === 0) {
    // Ha még 0 csata van az adatbázisban, tiszta erőarányból ad alapbecslést
    const baseProb = 1 / (1 + Math.exp(-6 * (currentPowerRatio - 1)));
    return {
      winProbability: Number((baseProb * 100).toFixed(1)),
      confidence: "Nincs még tanító adat (0 csata)",
      matchedBattlesCount: 0,
      mySorted: myTeam,
      enemySorted: enemyTeam
    };
  }

  let weightedWinScore = 0;
  let totalWeight = 0;
  let relevantMatches = 0;

  for (const battle of dataset) {
    const histWinIds = battle.winTeam.map(h => h.hero_id);
    const histLoseIds = battle.loseTeam.map(h => h.hero_id);
    const histWinPower = battle.win_total_power || 1;
    const histLosePower = battle.lose_total_power || 1;

    // A) Mennyire hasonlít ez a csata ahhoz, hogy MI NYERÜNK?
    const simMyToWin = calculateTeamSimilarity(myIds, histWinIds);
    const simEnemyToLose = calculateTeamSimilarity(enemyIds, histLoseIds);
    const positiveMatch = (simMyToWin * 0.55) + (simEnemyToLose * 0.45);

    if (positiveMatch >= 0.45) {
      // Erőarány-korrekció: ha a múltban rosszabb erőarányból is nyertünk, az bónusz
      const histWinRatio = histWinPower / histLosePower;
      const powerAdvantageDelta = currentPowerRatio - histWinRatio;
      const powerFactor = Math.max(0.6, Math.min(1.4, 1 + (powerAdvantageDelta * 1.5)));

      const weight = Math.pow(positiveMatch, 3); // A nagyon hasonló meccsek exponenciálisan többet számítanak
      const score = battle.dominance_score * powerFactor;

      weightedWinScore += score * weight;
      totalWeight += weight;
      if (positiveMatch >= 0.65) relevantMatches++;
    }

    // B) Mennyire hasonlít ez a csata ahhoz, hogy MI VESZÍTÜNK? (Pl. rossz csere miatt!)
    const simMyToLose = calculateTeamSimilarity(myIds, histLoseIds);
    const simEnemyToWin = calculateTeamSimilarity(enemyIds, histWinIds);
    const negativeMatch = (simMyToLose * 0.55) + (simEnemyToWin * 0.45);

    if (negativeMatch >= 0.45) {
      const histLoseRatio = histLosePower / histWinPower;
      const powerAdvantageDelta = currentPowerRatio - histLoseRatio;
      const powerFactor = Math.max(0.6, Math.min(1.4, 1 + (powerAdvantageDelta * 1.5)));

      const weight = Math.pow(negativeMatch, 3);
      // Vereség esetén a pontszám alacsony (1 - dominance_score)
      const lossScore = (1 - battle.dominance_score) * powerFactor;

      weightedWinScore += lossScore * weight;
      totalWeight += weight;
      if (negativeMatch >= 0.65) relevantMatches++;
    }
  }

  // Végső százalék kiszámítása
  let finalProbability;
  if (totalWeight > 0) {
    const rawExpected = weightedWinScore / totalWeight;
    // Finomhangolt szigmoid görbe a reális 5% - 99% tartományhoz
    const centered = (rawExpected - 0.5) * 6.5;
    finalProbability = 1 / (1 + Math.exp(-centered));
  } else {
    // Ha teljesen ismeretlen felállásról van szó, erőarányból becsül
    finalProbability = 1 / (1 + Math.exp(-6 * (currentPowerRatio - 1)));
  }

  let confidenceLabel = "Alacsony (teszteld Trainingben)";
  if (relevantMatches >= 10) confidenceLabel = `Magas (${relevantMatches} hasonló csata)`;
  else if (relevantMatches >= 3) confidenceLabel = `Közepes (${relevantMatches} hasonló csata)`;

  return {
    winProbability: Number(Math.min(99.2, Math.max(1.5, finalProbability * 100)).toFixed(1)),
    confidence: confidenceLabel,
    matchedBattlesCount: relevantMatches,
    mySorted: myTeam,
    enemySorted: enemyTeam
  };
}

// 4. COUNTER-AJÁNLÓ: Megkeresi a Top 3 legjobb saját csapatodat az ellenfél ellen
async function recommendBestCounters(enemyTeamRaw, topN = 3) {
  const allHeroes = await db.heroes_master.toArray();
   const myRoster = await db.my_roster.filter(h => h.current_power > 0).toArray();
  const dataset = await loadTrainingDataset();

  if (myRoster.length < 5) {
    throw new Error("Legalább 5 aktív hőst adj meg a 'Saját Hőseim' fülön!");
  }

  // Jelölt csapatok összegyűjtése:
  // 1) A múltban már győztesen használt saját 5-ös magok
  const candidateSets = new Map();
  const myAvailableIds = new Set(myRoster.map(r => r.hero_id));
  const powerMap = new Map(myRoster.map(r => [r.hero_id, r.current_power]));

  for (const battle of dataset) {
    const winIds = battle.winTeam.map(h => h.hero_id);
    if (winIds.every(id => myAvailableIds.has(id))) {
      const key = [...winIds].sort().join(",");
      candidateSets.set(key, winIds);
    }
  }

  // 2) Ha kevés a kész csapat, generálunk kombinációkat a legerősebb aktív hőseidből (max 14 főből)
  const topRoster = [...myRoster]
    .sort((a, b) => b.current_power - a.current_power)
    .slice(0, 14)
    .map(r => r.hero_id);

  function generateCombinations(arr, k) {
    const res = [];
    function helper(start, combo) {
      if (combo.length === k) {
        res.push([...combo]);
        return;
      }
      for (let i = start; i < arr.length; i++) {
        combo.push(arr[i]);
        helper(i + 1, combo);
        combo.pop();
      }
    }
    helper(0, []);
    return res;
  }

  const generatedCombos = generateCombinations(topRoster, 5);
  for (const combo of generatedCombos) {
    const key = [...combo].sort().join(",");
    if (!candidateSets.has(key)) {
      candidateSets.set(key, combo);
    }
        if (candidateSets.size >= 2500) break; // Villámgyors futás korlátja (<0.2 mp)
  }

  // Minden jelölt csapat leszimulálása az ellenfél ellen
  const evaluations = [];
  for (const heroIds of candidateSets.values()) {
    const myTeamInput = heroIds.map(id => ({
      hero_id: id,
      power: powerMap.get(id) || 0
    }));

    const simResult = await simulateMatchup(myTeamInput, enemyTeamRaw, dataset, allHeroes);
    evaluations.push(simResult);
  }

  // Sorba rendezés a legmagasabb győzelmi esély szerint
  evaluations.sort((a, b) => b.winProbability - a.winProbability);
  return evaluations.slice(0, topN);
}

