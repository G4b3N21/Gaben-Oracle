// ocr.js
// Gemini Vision API képernyőfotó-beolvasó (iOS képtömörítéssel és Victory/Defeat kezeléssel)

const GEMINI_API_KEY_STORAGE = "hw_counter_gemini_api_key";

function saveApiKey(key) {
  localStorage.setItem(GEMINI_API_KEY_STORAGE, key.trim());
}

function getApiKey() {
  return localStorage.getItem(GEMINI_API_KEY_STORAGE) || "";
}

// iOS nagy PNG képernyőfotók automatikus lekicsinyítése (~150 KB JPEG-re) a biztos feltöltéshez
function compressImageFile(file, maxWidth = 1280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let width = img.width;
      let height = img.height;

      if (width > maxWidth) {
        height = Math.round((height * maxWidth) / width);
        width = maxWidth;
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);

      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      const base64Data = dataUrl.split(",")[1];
      resolve({ base64: base64Data, mimeType: "image/jpeg" });
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Nem sikerült betölteni a képfájlt."));
    };

    img.src = objectUrl;
  });
}

// Hősnév párosítása az adatbázisban lévő pontos hero_id-val
function matchHeroId(rawName, allHeroes) {
  if (!rawName) return null;
  const clean = rawName.toLowerCase().replace(/[^a-z0-9]/g, "");

  const exact = allHeroes.find(h =>
    h.id.replace(/[^a-z0-9]/g, "") === clean ||
    h.name.toLowerCase().replace(/[^a-z0-9]/g, "") === clean
  );
  if (exact) return exact.id;

  const partial = allHeroes.find(h =>
    h.id.replace(/[^a-z0-9]/g, "").includes(clean) ||
    clean.includes(h.id.replace(/[^a-z0-9]/g, ""))
  );
  return partial ? partial.id : clean;
}

// Egyetlen csata képernyőfotó kiolvasása Gemini API-val
async function parseScreenshotWithGemini(file) {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw new Error("Hiányzik a Gemini API kulcs! Add meg a Settings fülön.");
  }

  const allHeroes = await db.heroes_master.toArray();
  const validHeroNames = allHeroes.map(h => h.name).join(", ");
  const { base64, mimeType } = await compressImageFile(file);

  const prompt = `
    Analyze this Hero Wars: Alliance 'Victory Statistics' or 'Defeat Statistics' battle result screenshot.
    Check the header text at the top center:
    - If it says 'VICTORY', the LEFT team won ("winner_side": "LEFT").
    - If it says 'DEFEAT', the RIGHT team won ("winner_side": "RIGHT").

    Extract the 5 heroes on the LEFT team and the 5 heroes on the RIGHT team.
    Use ONLY these official hero names: [${validHeroNames}].
    For each hero, extract these 4 integers (no spaces):
    1. power (hero power number next to portrait)
    2. damage_dealt (1st stat column: sword icon)
    3. damage_taken (2nd stat column: shield icon)
    4. healing (3rd stat column: cross icon)

    Respond ONLY with valid JSON matching this exact schema:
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

     const apiBase = "https://generativelanguage.googleapis.com";

  // Automatikusan megkeresi az API kulcsodhoz elérhető legújabb Flash modellt
  const listRes = await fetch(apiBase + "/v1beta/models?key=" + encodeURIComponent(apiKey));
  const listData = await listRes.json();
    const validModels = (listData.models || []).filter(m =>
    m.name.includes("flash") &&
    !m.name.includes("lite") &&
    !m.name.includes("audio") &&
    !m.name.includes("tts") &&
    !m.name.includes("thinking") &&
    !m.name.includes("preview") &&
    (m.supportedGenerationMethods || []).includes("generateContent")
  );
  const flashModel = validModels[validModels.length - 1] || validModels[0];
  const modelPath = flashModel ? flashModel.name : "models/gemini-2.5-flash-latest";


  const url = apiBase + "/v1beta/" + modelPath + ":generateContent?key=" + encodeURIComponent(apiKey);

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
    throw new Error(`API (${response.status}): ${errText.slice(0, 120)}`);
  }

  const result = await response.json();
  const rawJsonText = result.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawJsonText) throw new Error("Empty response from Gemini.");

  const parsed = JSON.parse(rawJsonText);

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

// Tömeges képfeldolgozás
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
    if (i < files.length - 1) {
      await new Promise(r => setTimeout(r, 800));
    }
  }

  return results;
}
// Kézi (szöveges) bevitel: ugyanazt adja vissza, mint a parseScreenshotWithGemini
function parseNumber(text) {
  const t = (text || "").replace(/\s/g, "").toLowerCase();
  if (!t) return NaN;
  const short = t.match(/^(\d+(?:[.,]\d+)?)([km])$/);
  if (short) {
    return Math.round(parseFloat(short[1].replace(",", ".")) * (short[2] === "k" ? 1e3 : 1e6));
  }
  return /^\d+([.,]\d{3})*$/.test(t) ? Number(t.replace(/[.,]/g, "")) : NaN;
}

async function parseManualBattle(text) {
  const allHeroes = await db.heroes_master.toArray();
  const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const lines = text.split("\n").map(l => l.trim()).filter(Boolean);

  const header = (lines.shift() || "").toUpperCase();
  if (header !== "VICTORY" && header !== "DEFEAT") {
    throw new Error("Az első sor VICTORY vagy DEFEAT legyen.");
  }

  const teams = { BAL: [], JOBB: [] };
  let side = null;

  for (const line of lines) {
    if (teams[line.toUpperCase()]) { side = line.toUpperCase(); continue; }
    if (!side) throw new Error("A hősök elé írd ki: BAL vagy JOBB.");

    const [name, ...rest] = line.split(";").map(p => p.trim());
    const nums = rest.map(parseNumber);
    if (nums.length !== 4 || nums.some(Number.isNaN)) {
      throw new Error("Hibás sor: " + line);
    }

    const hero = allHeroes.find(h => norm(h.name) === norm(name) || norm(h.id) === norm(name));
    if (!hero) throw new Error("Ismeretlen hős: " + name);

    const [power, damage_dealt, damage_taken, healing] = nums;
    teams[side].push({ hero_id: hero.id, raw_name: hero.name, power, damage_dealt, damage_taken, healing });
  }

  if (teams.BAL.length !== 5 || teams.JOBB.length !== 5) {
    throw new Error("Mindkét oldalon 5 hős kell.");
  }

  return {
    fileName: "kézi bevitel",
    winner_side: header === "DEFEAT" ? "RIGHT" : "LEFT",
    left_team: sortTeamByPosition(teams.BAL, allHeroes),
    right_team: sortTeamByPosition(teams.JOBB, allHeroes)
  };
}
