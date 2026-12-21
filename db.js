// db.js
// Dexie.js adatbázis-kezelő modul (IndexedDB)

const db = new Dexie("HeroWarsCounterAI_DB");

// 1. Adatbázis séma és indexek definiálása
db.version(1).stores({
  heroes_master: "id, name, pos, role, faction",
  my_roster: "hero_id, current_power, is_active, updated_at",
  battles: "++battle_id, played_at, mode, is_win, dominance_score",
  battle_participants: "++id, battle_id, side, slot_position, hero_id"
});

// 2. Adatbázis inicializálása (81 hős betöltése, ha még üres)
async function initDatabase() {
  const count = await db.heroes_master.count();
  if (count === 0 && typeof INITIAL_HEROES !== "undefined") {
    await db.heroes_master.bulkPut(INITIAL_HEROES);
    console.log("Alap hőslista (81 hős) sikeresen betöltve.");
  }
}

// 3. Új hős beszúrása két meglévő hős közé (szerkeszthető lista)
async function addCustomHero(name, afterHeroId, role = "Warrior", faction = "Honor") {
  const allHeroes = await db.heroes_master.orderBy("pos").toArray();
  const cleanId = name.toLowerCase().replace(/[^a-z0-9]/g, "_");
  
  let newPos = 10;
  if (afterHeroId) {
    const idx = allHeroes.findIndex(h => h.id === afterHeroId);
    if (idx !== -1) {
      const currentPos = allHeroes[idx].pos;
      const nextPos = (idx + 1 < allHeroes.length) ? allHeroes[idx + 1].pos : currentPos + 10;
      newPos = Number(((currentPos + nextPos) / 2).toFixed(2));
    }
  } else if (allHeroes.length > 0) {
    newPos = Number((allHeroes[0].pos / 2).toFixed(2));
  }

  const newHero = { id: cleanId, name: name.trim(), pos: newPos, role, faction };
  await db.heroes_master.put(newHero);
  return newHero;
}

// 4. Saját hős erejének mentése/frissítése (My Roster fül)
async function saveMyHero(heroId, currentPower, isActive = true) {
  await db.my_roster.put({
    hero_id: heroId,
    current_power: Number(currentPower),
    is_active: Boolean(isActive),
    updated_at: new Date().toISOString()
  });
}

// 5. Dominance Score számítása a sebzési és gyógyítási adatokból (0.50 - 1.00)
function calculateDominanceScore(winnerTeam, loserTeam) {
  const winDealt = winnerTeam.reduce((sum, h) => sum + (Number(h.damage_dealt) || 0), 0);
  const winTaken = winnerTeam.reduce((sum, h) => sum + (Number(h.damage_taken) || 0), 0);
  const winHeal = winnerTeam.reduce((sum, h) => sum + (Number(h.healing) || 0), 0);

  // Nettó elszenvedett sebzés a gyógyítás figyelembevételével
  const netDamageTaken = Math.max(0, winTaken - (winHeal * 0.5));
  const totalExchange = winDealt + netDamageTaken;

  if (totalExchange === 0) return 0.75; // Alapértelmezett, ha nincs sebzésadat

  const dominanceRatio = winDealt / totalExchange; // 0.0 és 1.0 között
  // Skálázás 0.55 (szoros) és 1.00 (totális bedarálás) közé
  const scaled = 0.55 + (dominanceRatio * 0.45);
  return Number(Math.min(1.0, Math.max(0.55, scaled)).toFixed(3));
}

// 6. Csata és a 10 résztvevő mentése automatikus harctéri pozíció-rendezéssel
async function saveBattleRecord({ mode = "Training", winnerSide = "LEFT", leftTeam, rightTeam }) {
  const allHeroes = await db.heroes_master.toArray();
  
  const winRaw = winnerSide === "LEFT" ? leftTeam : rightTeam;
  const loseRaw = winnerSide === "LEFT" ? rightTeam : leftTeam;

  // Automatikus rendezés elölről hátrafelé (Slot 1 - 5)
  const sortedWinners = sortTeamByPosition(winRaw, allHeroes);
  const sortedLosers = sortTeamByPosition(loseRaw, allHeroes);

  const winPower = sortedWinners.reduce((s, h) => s + Number(h.power || 0), 0);
  const losePower = sortedLosers.reduce((s, h) => s + Number(h.power || 0), 0);
  const dominance = calculateDominanceScore(sortedWinners, sortedLosers);

  return await db.transaction("rw", db.battles, db.battle_participants, async () => {
    const battleId = await db.battles.add({
      played_at: new Date().toISOString(),
      mode,
      is_win: true, // A győztes csapatot mindig "WIN" oldalként tároljuk az AI tanításhoz
      win_total_power: winPower,
      lose_total_power: losePower,
      power_diff: winPower - losePower,
      dominance_score: dominance
    });

    const participants = [
      ...sortedWinners.map(h => ({
        battle_id: battleId,
        side: "WIN",
        slot_position: h.slot_position,
        hero_id: h.hero_id,
        power: Number(h.power || 0),
        damage_dealt: Number(h.damage_dealt || 0),
        damage_taken: Number(h.damage_taken || 0),
        healing: Number(h.healing || 0)
      })),
      ...sortedLosers.map(h => ({
        battle_id: battleId,
        side: "LOSE",
        slot_position: h.slot_position,
        hero_id: h.hero_id,
        power: Number(h.power || 0),
        damage_dealt: Number(h.damage_dealt || 0),
        damage_taken: Number(h.damage_taken || 0),
        healing: Number(h.healing || 0)
      }))
    ];

    await db.battle_participants.bulkAdd(participants);
    return battleId;
  });
}

// 7. Teljes adatbázis Exportálása JSON fájlba
async function exportFullBackup() {
  const backup = {
    app: "HeroWarsCounterAI",
    version: 1,
    exported_at: new Date().toISOString(),
    heroes_master: await db.heroes_master.toArray(),
    my_roster: await db.my_roster.toArray(),
    battles: await db.battles.toArray(),
    battle_participants: await db.battle_participants.toArray()
  };

  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `hw_counter_backup_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

// 8. Teljes adatbázis Importálása JSON fájlból
async function importFullBackup(jsonData) {
  const data = typeof jsonData === "string" ? JSON.parse(jsonData) : jsonData;
  if (!data.heroes_master || !data.battles) {
    throw new Error("Érvénytelen mentési fájl formátum!");
  }

  await db.transaction("rw", db.heroes_master, db.my_roster, db.battles, db.battle_participants, async () => {
    await db.heroes_master.clear();
    await db.my_roster.clear();
    await db.battles.clear();
    await db.battle_participants.clear();

    await db.heroes_master.bulkAdd(data.heroes_master);
    if (data.my_roster?.length) await db.my_roster.bulkAdd(data.my_roster);
    if (data.battles?.length) await db.battles.bulkAdd(data.battles);
    if (data.battle_participants?.length) await db.battle_participants.bulkAdd(data.battle_participants);
  });
}
async function deleteBattle(battleId) {
  await db.transaction("rw", db.battles, db.battle_participants, async () => {
    await db.battle_participants.where("battle_id").equals(battleId).delete();
    await db.battles.delete(battleId);
  });
}

// changes: { participantId: newHeroId }
async function updateBattleHeroes(battleId, changes) {
  const allHeroes = await db.heroes_master.toArray();

  await db.transaction("rw", db.battles, db.battle_participants, async () => {
    const parts = await db.battle_participants.where("battle_id").equals(battleId).toArray();
    parts.forEach(p => { if (changes[p.id]) p.hero_id = changes[p.id]; });

    for (const side of ["WIN", "LOSE"]) {
      const team = parts.filter(p => p.side === side);
      if (new Set(team.map(p => p.hero_id)).size !== team.length) {
        throw new Error("The same hero appears twice in one team.");
      }
      await db.battle_participants.bulkPut(sortTeamByPosition(team, allHeroes));
    }
  });
}
