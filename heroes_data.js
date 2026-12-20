// heroes_data.js
// Hero Wars: Alliance - 81 hős fix harctéri sorrendben (10-es lépésközökkel)

const INITIAL_HEROES = [
  { id: "chabba", name: "Chabba", pos: 10, role: "Tank", faction: "Nature" },
  { id: "wodryn", name: "Wodryn", pos: 15, role: "Tank", faction: "Nature" },
  { id: "aurora", name: "Aurora", pos: 20, role: "Tank", faction: "Nature" },
  { id: "cleaver", name: "Cleaver", pos: 30, role: "Tank", faction: "Chaos" },
  { id: "luther", name: "Luther", pos: 40, role: "Tank", faction: "Honor" },
  { id: "corvus", name: "Corvus", pos: 50, role: "Tank", faction: "Eternity" },
  { id: "ziri", name: "Ziri", pos: 60, role: "Tank", faction: "Mystery" },
  { id: "electra", name: "Electra", pos: 70, role: "Tank", faction: "Eternity" },
  { id: "rufus", name: "Rufus", pos: 80, role: "Tank", faction: "Mystery" },
  { id: "julius", name: "Julius", pos: 90, role: "Tank", faction: "Progress" },
  { id: "astaroth", name: "Astaroth", pos: 100, role: "Tank", faction: "Chaos" },
  { id: "galahad", name: "Galahad", pos: 110, role: "Warrior", faction: "Honor" },
  { id: "tristan", name: "Tristan", pos: 120, role: "Warrior", faction: "Honor" },
  { id: "oya", name: "Oya", pos: 130, role: "Warrior", faction: "Nature" },
  { id: "ishmael", name: "Ishmael", pos: 140, role: "Warrior", faction: "Honor" },
  { id: "karkh", name: "K'arkh", pos: 150, role: "Warrior", faction: "Eternity" },
  { id: "drayne", name: "Drayne", pos: 160, role: "Warrior", faction: "Honor" },
  { id: "markus", name: "Markus", pos: 170, role: "Healer", faction: "Honor" },
  { id: "elmir", name: "Elmir", pos: 180, role: "Warrior", faction: "Nature" },
  { id: "tmnt", name: "TMNT", pos: 190, role: "Warrior", faction: "Honor" },
  { id: "andvari", name: "Andvari", pos: 200, role: "Tank", faction: "Mystery" },
  { id: "kayla", name: "Kayla", pos: 210, role: "Warrior", faction: "Chaos" },
  { id: "yasmine", name: "Yasmine", pos: 220, role: "Warrior", faction: "Nature" },
  { id: "qing_mao", name: "Qing Mao", pos: 230, role: "Warrior", faction: "Honor" },
  { id: "satori", name: "Satori", pos: 240, role: "Mage", faction: "Mystery" },
  { id: "mushy_shroom", name: "Mushy & Shroom", pos: 250, role: "Tank", faction: "Nature" },
  { id: "alvanor", name: "Alvanor", pos: 260, role: "Tank", faction: "Nature" },
  { id: "byrna", name: "Byrna", pos: 270, role: "Healer", faction: "Nature" },
  { id: "maya", name: "Maya", pos: 280, role: "Healer", faction: "Nature" },
  { id: "arachne", name: "Arachne", pos: 290, role: "Control", faction: "Progress" },
  { id: "dante", name: "Dante", pos: 300, role: "Marksman", faction: "Eternity" },
  { id: "krista", name: "Krista", pos: 310, role: "Mage", faction: "Chaos" },
  { id: "keira", name: "Keira", pos: 320, role: "Marksman", faction: "Eternity" },
  { id: "judge", name: "Judge", pos: 330, role: "Control", faction: "Progress" },
  { id: "tempus", name: "Tempus", pos: 340, role: "Control", faction: "Eternity" },
  { id: "morrigan", name: "Morrigan", pos: 350, role: "Healer", faction: "Eternity" },
  { id: "celeste", name: "Celeste", pos: 360, role: "Healer", faction: "Mystery" },
  { id: "crow", name: "Crow", pos: 365, role: "Control", faction: "Honor" },
  { id: "kai", name: "Kai", pos: 370, role: "Mage", faction: "Nature" },
  { id: "guus", name: "Guus", pos: 380, role: "Healer", faction: "Honor" },
  { id: "jhu", name: "Jhu", pos: 390, role: "Marksman", faction: "Nature" },
  { id: "sebastian", name: "Sebastian", pos: 400, role: "Support", faction: "Progress" },
  { id: "nebula", name: "Nebula", pos: 410, role: "Support", faction: "Progress" },
  { id: "mojo", name: "Mojo", pos: 420, role: "Mage", faction: "Nature" },
  { id: "heidi", name: "Heidi", pos: 430, role: "Mage", faction: "Mystery" },
  { id: "jorgen", name: "Jorgen", pos: 440, role: "Control", faction: "Chaos" },
  { id: "soleil", name: "Soleil", pos: 450, role: "Support", faction: "Honor" },
  { id: "iris", name: "Iris", pos: 460, role: "Mage", faction: "Eternity" },
  { id: "xesha", name: "Xe'Sha", pos: 470, role: "Mage", faction: "Chaos" },
  { id: "somna", name: "Somna", pos: 480, role: "Control", faction: "Mystery" },
  { id: "amira", name: "Amira", pos: 490, role: "Mage", faction: "Mystery" },
  { id: "isaac", name: "Isaac", pos: 500, role: "Support", faction: "Progress" },
  { id: "cascade", name: "Cascade", pos: 510, role: "Mage", faction: "Mystery" },
  { id: "orion", name: "Orion", pos: 520, role: "Mage", faction: "Progress" },
  { id: "folio", name: "Folio", pos: 530, role: "Mage", faction: "Mystery" },
  { id: "daredevil", name: "Daredevil", pos: 540, role: "Marksman", faction: "Progress" },
  { id: "ginger", name: "Ginger", pos: 550, role: "Marksman", faction: "Progress" },
  { id: "lara_croft", name: "Lara Croft", pos: 560, role: "Marksman", faction: "Progress" },
  { id: "darkstar", name: "Darkstar", pos: 570, role: "Marksman", faction: "Nature" },
  { id: "lars", name: "Lars", pos: 580, role: "Mage", faction: "Chaos" },
  { id: "astrid_lucas", name: "Astrid & Lucas", pos: 590, role: "Marksman", faction: "Progress" },
  { id: "polaris", name: "Polaris", pos: 600, role: "Control", faction: "Progress" },
  { id: "peech", name: "Peech", pos: 610, role: "Warrior", faction: "Chaos" },
  { id: "cornelius", name: "Cornelius", pos: 620, role: "Mage", faction: "Honor" },
  { id: "faceless", name: "Faceless", pos: 630, role: "Control", faction: "Eternity" },
  { id: "fox", name: "Fox", pos: 640, role: "Marksman", faction: "Progress" },
  { id: "lian", name: "Lian", pos: 650, role: "Control", faction: "Mystery" },
  { id: "phobos", name: "Phobos", pos: 660, role: "Control", faction: "Eternity" },
  { id: "artemis", name: "Artemis", pos: 670, role: "Marksman", faction: "Honor" },
  { id: "dorian", name: "Dorian", pos: 680, role: "Healer", faction: "Chaos" },
  { id: "peppy", name: "Peppy", pos: 690, role: "Control", faction: "Chaos" },
  { id: "kendle", name: "Kendle", pos: 695, role: "Mage", faction: "Chaos" },
  { id: "aidan", name: "Aidan", pos: 700, role: "Healer", faction: "Chaos" },
  { id: "jet", name: "Jet", pos: 710, role: "Support", faction: "Progress" },
  { id: "eva", name: "Eva", pos: 715, role: "Marksman", faction: "Progress" },
  { id: "thea", name: "Thea", pos: 720, role: "Healer", faction: "Nature" },
  { id: "fafnir", name: "Fafnir", pos: 730, role: "Support", faction: "Honor" },
  { id: "helios", name: "Helios", pos: 740, role: "Mage", faction: "Honor" },
  { id: "lilith", name: "Lilith", pos: 750, role: "Mage", faction: "Chaos" },
  { id: "martha", name: "Martha", pos: 760, role: "Healer", faction: "Mystery" },
  { id: "octavia", name: "Octavia", pos: 770, role: "Support", faction: "Eternity" }
];

// Segédfüggvény: bármilyen 5 hőst harctéri sorrendbe (1-5) állít elölről hátrafelé
function sortTeamByPosition(teamArray, allHeroesList) {
  const heroMap = new Map(allHeroesList.map(h => [h.id, h]));
  
  return [...teamArray]
    .sort((a, b) => {
      const posA = heroMap.get(a.hero_id)?.pos ?? 999;
      const posB = heroMap.get(b.hero_id)?.pos ?? 999;
      return posA - posB;
    })
    .map((member, index) => ({
      ...member,
      slot_position: index + 1 // 1 = legelöl, 5 = leghátul
    }));
}
