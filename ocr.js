// ocr.js
// Gemini Vision API képernyőfotó-beolvasó és névegyeztető modul

const GEMINI_API_KEY_STORAGE = "hw_counter_gemini_api_key";

// 1. API kulcs mentése és lekérése (kizárólag a telefon LocalStorage-ában)
function saveApiKey(key) {
  localStorage.setItem(GEMINI_API_KEY_STORAGE, key.trim());
}

function getApiKey() {
  return localStorage.getItem(GEMINI_API_KEY_STORAGE) || "";
}

// 2. Képfájl átalakítása Base64 formátumba + enyhe tömörítés a villámgyors feltöltéshez
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const base64Data = reader.result.split(",")[1];
      resolve({ base64: base64Data, mimeType: file.type || "image/jpeg" });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// 3. Hősnév párosítása az adatbázisban lévő pontos hero_id-val
function matchHeroId(rawName, allHeroes) {
  if (!rawName) return null;
  const clean = rawName.toLowerCase().replace(/[^a-z0-9]/g, "");
  
  // Pontos egyezés keresése
  const exact = allHeroes.find(h => 
    h.id.replace(/[^a-z0-9]/g, "") === clean || 
    h.name.toLowerCase().replace(/[^a-z0-9]/g, "") === clean
  );
  if (exact) return exact.id;

  // Részleges egyezés (pl. ha levágódott a név vége)
  const partial = allHeroes.find(h => 
    h.id.replace(/[^a-z0-9]/g, "").includes(clean) || 
    clean.includes(h.id.replace(/[^a-z0-9]/g, ""))
  );
  return partial ? partial.id : clean;
}

// 4. Egyetlen Victory Statistics képernyőfotó kiolvasása Gemini API-val
async function parseScreenshotWithGemini(file) {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw new Error("Hiányzik a Gemini API kulcs! Add meg a Settings fülön.");
  }

  const allHeroes = await db.heroes_master.toArray();
  const validHeroNames = allHeroes.map(h => h.name).join(", ");
  const { base64, mimeType } = await fileToBase64(file);

  const prompt = `
    Elemezd ezt a Hero Wars: Alliance 'Victory Statistics' csata végeredmény képernyőfotót!
    Olvasd ki a BAL oldali csapat (5 hős) és a JOBB oldali csapat (5 hős) adatait, valamint állapítsd meg, melyik oldal nyert (ahol a 'VICTORY' felirat vagy a korona/győztes jelzés van, jellemzően a bal oldal).
    
    Csak ezeket a hivatalos hősneveket használd: [${validHeroNames}].
    Minden hősnél olvasd ki a 4 számot pontosan (szóközök nélkül, egész számként):
    1. power (a hős ikonja mellett/alatt lévő erőszám)
    2. damage_dealt (első oszlop: kard ikon / okozott sebzés)
    3. damage_taken (második oszlop: pajzs ikon / elszenvedett sebzés)
    4. healing (harmadik oszlop: kereszt ikon / gyógyítás)

    KIZÁRÓLAG érvényes JSON formátumban válaszolj, markdown jelölések nélkül, pontosan ezzel a szerkezettel:
    {
      "winner_side": "LEFT",
      "left_team": [
        { "name": "Dante", "power": 150030, "damage_dealt": 1486581, "damage_taken": 164112, "healing": 0 }
      ],
      "right_team": [
        { "name": "Polaris", "power": 193505, "damage_dealt": 240641, "damage_taken": 797020, "healing": 0 }
      ]
    }
  `;

  const url = `https://googleapis.com{encodeURIComponent(apiKey)}`;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{
        parts: [
          { text: prompt },
          { inline_data: { mime_type: mimeType, data: base64 } }
        ]
      }],
      generationConfig: {
        temperature: 0.1,
        response_mime_type: "application/json"
      }
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini API hiba (${response.status}): ${errText}`);
  }

  const result = await response.json();
  const rawJsonText = result.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawJsonText) throw new Error("Nem érkezett válasz a képfelismerőtől.");

  const parsed = JSON.parse(rawJsonText);

  // Hősnevek átalakítása hero_id-ra és harctéri sorrendbe (Slot 1-5) rendezése
  const formatTeam = (team) => {
    const mapped = (team || []).map(member => ({
      hero_id: matchHeroId(member.name, allHeroes),
      raw_name: member.name,
      power: Number(member.power) || 0,
      damage_dealt: Number(member.damage_dealt) || 0,
      damage_taken: Number(member.damage_taken) || 0,
      healing: Number(member.healing) || 0
    }));
    return sortTeamByPosition(mapped, allHeroes);
  };

  return {
    fileName: file.name,
    winner_side: parsed.winner_side === "RIGHT" ? "RIGHT" : "LEFT",
    left_team: formatTeam(parsed.left_team),
    right_team: formatTeam(parsed.right_team)
  };
}

// 5. Tömeges képfeldolgozás (egyszerre több képernyőfotóhoz, állapotjelzéssel)
async function processBatchScreenshots(fileList, onProgress) {
  const results = [];
  const files = Array.from(fileList);

  for (let i = 0; i < files.length; i++) {
    if (onProgress) onProgress(i + 1, files.length, files[i].name);
    try {
      const battleData = await parseScreenshotWithGemini(files[i]);
      results.push({ status: "ok", data: battleData });
    } catch (error) {
      results.push({ status: "error", fileName: files[i].name, error: error.message });
    }
    // Rövid szünet több kép esetén az API limit védelméért
    if (i < files.length - 1) {
      await new Promise(r => setTimeout(r, 800));
    }
  }

  return results;
}
