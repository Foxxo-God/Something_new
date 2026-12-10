(() => {
  "use strict";

  const canvas = document.querySelector("#world");
  const ctx = canvas.getContext("2d");
  const $ = (selector) => document.querySelector(selector);
  const audioPlayer = $("#music-player");
  const videoPlayer = $("#music-video");
  const regions = {
    deadwood: { name: "THE DEADWOOD", description: "A forest swallowed by ash and silence.", danger: 1, color: "#28352a", loot: ["wood", "fiber", "berries"], creatures: ["hollow", "wolf"] },
    city: { name: "HOLLOW CITY", description: "Concrete canyons. Every window is watching.", danger: 2, color: "#3a3b36", loot: ["scrap", "cloth", "medicine"], creatures: ["hollow", "raider"] },
    base: { name: "FORT IRON", description: "A sealed military outpost with a live perimeter.", danger: 3, color: "#343832", loot: ["scrap", "ammo", "medicine"], creatures: ["raider", "hollow"] }
  };
  const itemNames = { wood: "Timber", fiber: "Plant fiber", berries: "Wild berries", scrap: "Metal scrap", cloth: "Ragged cloth", medicine: "Medkit", ammo: "Ammo", hide: "Tainted hide", bandage: "Bandage", spear: "Sharpened spear", vest: "Scrap vest", pack: "Rugged pack", purifier: "Water filter" };
  const recipes = [
    { id: "bandage", name: "Field bandage", description: "Restore 30 health.", costs: { cloth: 2, fiber: 1 }, action: "Craft" },
    { id: "spear", name: "Sharpened spear", description: "A reliable weapon. Damage +10.", costs: { wood: 3, scrap: 2 }, action: "Craft" },
    { id: "vest", name: "Scrap vest", description: "Improvised armor. Defense +5.", costs: { scrap: 5, cloth: 2 }, action: "Craft" },
    { id: "pack", name: "Rugged pack", description: "More carrying room. Capacity +8.", costs: { cloth: 4, fiber: 3 }, action: "Craft" },
    { id: "purifier", name: "Water filter", description: "Trade at the Warden camp for supplies.", costs: { scrap: 4, fiber: 3 }, action: "Craft" }
  ];
  const defaults = {
    x: 480, y: 300, region: "deadwood", health: 100, stamina: 100, hunger: 100, level: 1, xp: 0, skillPoints: 0, damage: 12, defense: 0, capacity: 12,
    inventory: { wood: 1, fiber: 1, berries: 2, scrap: 1, cloth: 1, medicine: 1, ammo: 0, hide: 0, bandage: 0, spear: 0, vest: 0, pack: 0, purifier: 0 },
    equipment: { weapon: "Rusty pipe", armor: "Worn clothes", pack: "Canvas satchel" },
    reputation: { wardens: 0, raiders: -20 }, skills: { endurance: 0, scavenging: 0, combat: 0 }, shelter: 0,
    discovered: ["deadwood"], kills: 0, scavenges: 0, questStep: 0, bossDefeated: false
  };
  let state = loadState();
  let width = 900, height = 520, lastTime = 0, elapsed = 0, gameSeconds = 6 * 60 + 42;
  let entities = [], keys = new Set(), mouse = { x: 0, y: 0 }, audioContext = null, ambienceNodes = null, soundOn = false;
  let musicMode = loadMusicMode(), musicTracks = [], musicTrackIndex = 0, musicPlayer = audioPlayer, musicError = "", musicPlayPending = false, musicActive = false, musicGeneration = 0, combatUntil = 0;
  let lastAttack = 0, lastHungerTick = 0, toastTimer = 0, logMessages = [];
  const player = { radius: 11, facing: 1, moving: false, invulnerable: 0 };
  const colors = { ground: "#303a2e", dark: "#1d251f", ash: "#697068", amber: "#c5a063", red: "#bd6858", pale: "#c3c0a9" };

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem("ashfall-save") || "null");
      if (!saved) return structuredClone(defaults);
      return { ...structuredClone(defaults), ...saved, inventory: { ...defaults.inventory, ...saved.inventory }, equipment: { ...defaults.equipment, ...saved.equipment }, reputation: { ...defaults.reputation, ...saved.reputation }, skills: { ...defaults.skills, ...saved.skills } };
    } catch (error) {
      console.warn("Could not load Ashfall save; starting a new game.", error);
      return structuredClone(defaults);
    }
  }
  function loadMusicMode() {
    try {
      const saved = localStorage.getItem("ashfall-music-mode");
      return ["combat", "always", "off"].includes(saved) ? saved : "combat";
    } catch (error) {
      console.warn("Could not load soundtrack preference.", error);
      return "combat";
    }
  }
  function saveMusicMode() {
    try { localStorage.setItem("ashfall-music-mode", musicMode); }
    catch (error) { console.warn("Could not save soundtrack preference.", error); }
  }
  function saveState() {
    try { localStorage.setItem("ashfall-save", JSON.stringify(state)); showToast("Progress saved to this device."); }
    catch (error) { console.error("Could not save Ashfall progress.", error); showToast("Save failed: browser storage is unavailable."); }
  }
  function resize() {
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, rect.width); height = Math.max(1, rect.height);
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    state.x = Math.min(width - 24, Math.max(24, state.x / (state.lastWidth || width) * width));
    state.y = Math.min(height - 24, Math.max(24, state.y / (state.lastHeight || height) * height));
    state.lastWidth = width; state.lastHeight = height;
  }
  function random(seed) {
    let value = seed >>> 0;
    return () => { value = (value * 1664525 + 1013904223) >>> 0; return value / 4294967296; };
  }
  function createWorld() {
    const rand = random(state.region.split("").reduce((sum, char) => sum + char.charCodeAt(0), 11));
    entities = [];
    for (let i = 0; i < 21; i++) {
      const type = rand() > .58 ? "tree" : "debris";
      entities.push({ type, x: 28 + rand() * (width - 56), y: 35 + rand() * (height - 75), scale: .6 + rand() * .8, seed: rand() });
    }
    const nodeTypes = regions[state.region].loot;
    for (let i = 0; i < 9; i++) entities.push({ type: "resource", resource: nodeTypes[i % nodeTypes.length], x: 38 + rand() * (width - 76), y: 52 + rand() * (height - 100), amount: 1 + Math.floor(rand() * 3), alive: true });
    for (let i = 0; i < 2; i++) entities.push({ type: "crate", x: 45 + rand() * (width - 90), y: 55 + rand() * (height - 110), alive: true });
    for (let i = 0; i < regions[state.region].danger + 1; i++) {
      const kind = regions[state.region].creatures[i % regions[state.region].creatures.length];
      entities.push({ type: "enemy", kind, name: kind === "raider" ? "Ash Raider" : kind === "wolf" ? "Ash Wolf" : "Hollow", x: 60 + rand() * (width - 120), y: 50 + rand() * (height - 100), health: kind === "raider" ? 42 : kind === "wolf" ? 28 : 32, maxHealth: kind === "raider" ? 42 : kind === "wolf" ? 28 : 32, damage: kind === "raider" ? 9 : 6, speed: kind === "wolf" ? 32 : 20, alive: true, attackWait: 0 });
    }
    if (state.region === "base" && !state.bossDefeated) entities.push({ type: "boss", kind: "boss", name: "THE IRON WARDEN", x: width * .73, y: height * .38, health: 170, maxHealth: 170, damage: 16, speed: 15, alive: true, attackWait: 0 });
  }
  function showToast(message, duration = 2200) {
    const toast = $("#toast"); toast.textContent = message; toast.classList.add("visible");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove("visible"), duration);
  }
  function log(message) {
    const now = `${String(Math.floor(gameSeconds / 60) % 24).padStart(2, "0")}:${String(Math.floor(gameSeconds) % 60).padStart(2, "0")}`;
    logMessages.unshift({ now, message }); logMessages = logMessages.slice(0, 3);
    $("#event-log").innerHTML = logMessages.map((entry) => `<span class="log-time">${entry.now}</span><span>${entry.message}</span>`).join("<br>");
  }
  function totalItems() { return Object.values(state.inventory).reduce((sum, amount) => sum + amount, 0); }
  function hasCapacity(amount = 1) { return totalItems() + amount <= state.capacity; }
  function addItem(item, amount = 1) {
    const allowed = Math.min(amount, Math.max(0, state.capacity - totalItems()));
    if (allowed <= 0) { showToast("Pack is full. Upgrade your backpack."); return 0; }
    state.inventory[item] = (state.inventory[item] || 0) + allowed;
    if (allowed < amount) showToast(`Pack full. Collected ${allowed} of ${amount}.`);
    return allowed;
  }
  function spend(costs) {
    if (Object.entries(costs).some(([item, amount]) => (state.inventory[item] || 0) < amount)) return false;
    Object.entries(costs).forEach(([item, amount]) => { state.inventory[item] -= amount; });
    return true;
  }
  function gainXp(amount) {
    state.xp += amount;
    while (state.xp >= state.level * 100) {
      state.xp -= state.level * 100; state.level++; state.skillPoints++;
      state.health = Math.min(100 + state.skills.endurance * 10, state.health + 20);
      showToast(`LEVEL UP — LEVEL ${state.level}. Skill point earned!`);
      log(`You reached survivor level ${state.level}.`);
    }
    updateUI();
  }
  function switchRegion(id) {
    if (!regions[id]) return;
    state.region = id; state.discovered = [...new Set([...state.discovered, id])]; state.x = width * .5; state.y = height * .53;
    createWorld(); render(); updateUI(); closeModal();
    log(`Entered ${regions[id].name.toLowerCase()}.`);
    if (id === "base" && !state.bossDefeated) showToast("WARNING: Hostile commander detected in this sector.");
    else showToast(`Sector reached: ${regions[id].name}.`);
  }
  function nearEntity(maxDistance = 48) {
    return entities.filter((e) => e.alive && (e.type === "resource" || e.type === "enemy" || e.type === "boss")).map((e) => ({ e, d: Math.hypot(e.x - state.x, e.y - state.y) })).filter((item) => item.d < maxDistance).sort((a, b) => a.d - b.d)[0];
  }
  function interact() {
    const nearby = nearEntity(48);
    if (nearby?.e.type === "resource") {
      const node = nearby.e, amount = addItem(node.resource, node.amount + state.skills.scavenging);
      if (amount > 0) {
        node.alive = false; state.scavenges++; gainXp(12 + state.skills.scavenging * 3);
        log(`Scavenged ${amount} ${itemNames[node.resource] || node.resource}.`); playTone(680, .07);
        if (state.questStep === 0 && state.scavenges >= 3) {
          state.questStep = state.reputation.wardens >= 15 ? 2 : 1;
          showToast("Objective complete: supplies secured. Find the Warden camp.");
        }
      }
    } else if (nearby?.e.type === "enemy" || nearby?.e.type === "boss") attack(nearby.e);
    else {
      const crate = entities.find((e) => e.type === "crate" && e.alive && Math.hypot(e.x - state.x, e.y - state.y) < 52);
      if (crate) openCrate(crate);
      else showToast("Nothing to interact with nearby.");
    }
    updateUI();
  }
  function openCrate(crate) {
    crate.alive = false;
    const pool = regions[state.region].loot, rand = random(Date.now() % 100000);
    const item = pool[Math.floor(rand() * pool.length)], amount = 1 + Math.floor(rand() * 3);
    const found = addItem(item, amount);
    const foundMedicine = rand() > .72;
    if (foundMedicine) addItem("medicine", 1);
    state.scavenges++; gainXp(20); log(`Supply cache opened. Found ${found} ${itemNames[item]}.`);
    showToast(`Supply cache: ${itemNames[item]} ×${found}${foundMedicine ? " · Medkit found" : ""}.`); playTone(520, .12);
  }
  function attack(target) {
    const now = performance.now();
    if (now - lastAttack < 480 || state.stamina < 8) return;
    if (!target || !target.alive) {
      const targets = entities.filter((e) => e.alive && (e.type === "enemy" || e.type === "boss")).map((e) => ({ e, d: Math.hypot(e.x - state.x, e.y - state.y) })).filter((item) => item.d < 75).sort((a, b) => a.d - b.d);
      target = targets[0]?.e;
    }
    if (!target) { showToast("No enemy in striking distance.", 900); return; }
    if (Math.hypot(target.x - state.x, target.y - state.y) > 85) { showToast("Move closer to attack.", 900); return; }
    lastAttack = now; combatUntil = elapsed + 10; state.stamina = Math.max(0, state.stamina - 8);
    const damage = Math.max(1, state.damage + state.skills.combat * 3 + Math.floor(Math.random() * 5));
    target.health -= damage; playTone(130, .09, "sawtooth");
    if (target.health <= 0) {
      target.alive = false; state.kills++;
      if (target.type === "boss") {
        state.bossDefeated = true; state.reputation.wardens += 25; state.questStep = 3;
        addItem("ammo", 4); addItem("medicine", 2); addItem("scrap", 3);
        showToast("THE IRON WARDEN FALLS — FORT IRON CLEARED.");
        $("#radio-message").textContent = "Wardens: commander down. You have our thanks.";
        log("The Iron Warden is defeated. A radio signal answers.");
      } else {
        const loot = target.kind === "raider" ? "scrap" : target.kind === "wolf" ? "hide" : "cloth";
        const found = addItem(loot, 1 + (Math.random() > .65 ? 1 : 0));
        if (target.kind === "raider") { state.reputation.raiders -= 4; state.reputation.wardens += 2; }
        showToast(`${target.name} defeated. Found ${found} ${itemNames[loot]}.`);
        log(`${target.name} eliminated.`); gainXp(35);
      }
    } else showToast(`${target.name}: −${damage} HP`, 800);
    $("#combat-flash").classList.remove("hit"); void $("#combat-flash").offsetWidth; $("#combat-flash").classList.add("hit");
    updateUI();
  }
  function useItem(item) {
    if ((state.inventory[item] || 0) < 1) return;
    if (item === "berries") { state.inventory.berries--; state.hunger = Math.min(100, state.hunger + 24); state.health = Math.min(100 + state.skills.endurance * 10, state.health + 4); showToast("Wild berries eaten. Hunger eased."); playTone(430, .08); }
    else if (item === "medicine" || item === "bandage") {
      state.inventory[item]--; const heal = item === "medicine" ? 55 : 30;
      state.health = Math.min(100 + state.skills.endurance * 10, state.health + heal); showToast(`Used ${itemNames[item]}. +${heal} health.`); playTone(760, .1);
    } else if (["spear", "vest", "pack"].includes(item)) equip(item);
    updateUI(); renderModal();
  }
  function equip(item) {
    if (item === "spear" && state.inventory.spear > 0 && state.equipment.weapon !== "Sharpened spear") {
      state.inventory.spear--; state.damage += 10; state.equipment.weapon = "Sharpened spear";
    } else if (item === "vest" && state.inventory.vest > 0 && state.equipment.armor !== "Scrap vest") {
      state.inventory.vest--; state.defense += 5; state.equipment.armor = "Scrap vest";
    } else if (item === "pack" && state.inventory.pack > 0 && state.equipment.pack !== "Rugged pack") {
      state.inventory.pack--; state.capacity += 8; state.equipment.pack = "Rugged pack";
    } else return showToast("That item is already equipped or unavailable.");
    showToast(`${itemNames[item]} equipped.`); log(`${itemNames[item]} equipped.`); updateUI(); renderModal();
  }
  function craft(recipe) {
    if (!spend(recipe.costs)) return showToast(`Not enough materials for ${recipe.name}.`);
    if (!hasCapacity()) { Object.entries(recipe.costs).forEach(([item, amount]) => state.inventory[item] += amount); return showToast("Pack is full. Make room before crafting."); }
    state.inventory[recipe.id] = (state.inventory[recipe.id] || 0) + 1;
    gainXp(15); showToast(`${recipe.name} crafted.`); log(`Crafted ${recipe.name}.`); updateUI(); renderModal();
  }
  function buildShelter() {
    const costs = state.shelter === 0 ? { wood: 6, fiber: 3 } : { wood: 5, scrap: 4 };
    if (!spend(costs)) return showToast(state.shelter === 0 ? "Need 6 timber and 3 fiber to build a shelter." : "Need 5 timber and 4 scrap to reinforce it.");
    state.shelter++; state.defense += state.shelter === 1 ? 2 : 3; gainXp(25);
    showToast(state.shelter === 1 ? "Lean-to constructed. You can rest here." : `Shelter reinforced to level ${state.shelter}.`);
    log(`Shelter upgraded to level ${state.shelter}.`); updateUI(); renderModal();
  }
  function rest() {
    if (state.shelter < 1) return showToast("Build a shelter before resting.");
    state.health = Math.min(100 + state.skills.endurance * 10, state.health + 35); state.stamina = 100; state.hunger = Math.max(0, state.hunger - 12);
    gameSeconds += 8 * 60; log("Rested at your shelter. The night passed."); showToast("Rested. Health and stamina restored.");
    updateUI(); renderModal();
  }
  function upgradeSkill(skill) {
    if (state.skillPoints <= 0) return showToast("No skill points available.");
    state.skillPoints--; state.skills[skill]++;
    if (skill === "endurance") { state.health += 10; state.defense += 1; }
    if (skill === "scavenging") state.capacity += 2;
    if (skill === "combat") state.damage += 3;
    showToast(`${skill[0].toUpperCase() + skill.slice(1)} upgraded.`); log(`${skill} skill improved.`); updateUI(); renderModal();
  }
  function approachFaction() {
    if (state.region === "city" && state.reputation.wardens >= 0) {
      if (state.inventory.purifier > 0) {
        state.inventory.purifier--; state.reputation.wardens += 15; addItem("medicine", 2); addItem("ammo", 3);
        if (state.questStep === 1 && state.reputation.wardens >= 15) state.questStep = 2;
        showToast("Wardens trade medicine and ammo for the filter."); log("Traded with the Wardens.");
      } else {
        showToast("Warden camp is nearby. Craft a water filter to earn their trust.", 2800);
        $("#radio-message").textContent = "Wardens: bring a water filter to the old depot.";
      }
    } else if (state.region === "base" && state.bossDefeated) showToast("The Wardens welcome you as an ally.");
    else if (state.region === "deadwood") showToast("A Warden scout watches from the ridge. Reach Hollow City to find their camp.");
    else { state.reputation.raiders -= 3; showToast("The Raiders demand tribute. They are not interested in talking."); }
    updateUI(); renderModal();
  }
  function objective() {
    if (state.questStep === 0) return "Scavenge the Deadwood for supplies.";
    if (state.questStep === 1) return "Reach Hollow City and earn the Wardens' trust.";
    if (state.questStep === 2) return "Travel to Fort Iron and defeat the Iron Warden.";
    return "The commander is gone. Help the Outlands endure.";
  }
  function openModal(type) {
    $("#modal-backdrop").classList.add("open"); $("#modal-backdrop").setAttribute("aria-hidden", "false");
    const content = $("#modal-content");
    const titles = { inventory: ["SURVIVOR'S JOURNAL", "INVENTORY"], crafting: ["FIELD MANUAL", "CRAFTING"], building: ["SAFE HAVEN", "SHELTER"], skills: ["SURVIVOR DEVELOPMENT", "SKILLS"], sectors: ["OUTLANDS MAP", "SECTORS"], quests: ["FIELD NOTES", "QUESTS"], music: ["PERSONAL SOUNDTRACK", "MUSIC"] };
    $("#modal-eyebrow").textContent = titles[type]?.[0] || "FIELD NOTES"; $("#modal-title").textContent = titles[type]?.[1] || "INVENTORY";
    content.dataset.type = type; renderModal();
  }
  function closeModal() { $("#modal-backdrop").classList.remove("open"); $("#modal-backdrop").setAttribute("aria-hidden", "true"); }
  function renderModal() {
    const content = $("#modal-content"), type = content.dataset.type;
    if (type === "inventory") {
      const entries = Object.entries(state.inventory).filter(([, count]) => count > 0);
      content.innerHTML = `<p class="modal-note">CARRY WEIGHT ${totalItems()} / ${state.capacity} · EQUIPPED ITEMS ARE REMOVED FROM YOUR PACK</p><div class="modal-grid">${entries.map(([id, count]) => `<div class="modal-item"><div><b>${itemNames[id] || id}</b><small>${id === "berries" ? "Consumable · restores hunger" : ["medicine", "bandage"].includes(id) ? "Medical supplies · restores health" : ["spear", "vest", "pack"].includes(id) ? "Equipment · can be equipped" : "Field resource"}</small></div><div><b>×${count}</b>${["berries", "medicine", "bandage", "spear", "vest", "pack"].includes(id) ? `<button data-use="${id}">${["spear", "vest", "pack"].includes(id) ? "EQUIP" : "USE"}</button>` : ""}</div></div>`).join("") || '<div class="modal-empty">Your pack is empty.</div>'}</div>`;
    } else if (type === "crafting") {
      content.innerHTML = `<p class="modal-note">Turn scavenged materials into equipment and supplies. Materials are consumed on crafting.</p><div class="modal-list">${recipes.map((recipe) => `<div class="recipe-card"><div><b>${recipe.name}</b><small>${recipe.description}<br>Requires ${Object.entries(recipe.costs).map(([id, amount]) => `${itemNames[id]} ×${amount} (${state.inventory[id] || 0})`).join(" · ")}</small></div><button data-craft="${recipe.id}">CRAFT</button></div>`).join("")}</div>`;
    } else if (type === "building") {
      const costs = state.shelter === 0 ? "6 Timber · 3 Plant fiber" : "5 Timber · 4 Metal scrap";
      content.innerHTML = `<p class="modal-note">A shelter gives you a place to recover and adds defense. Build your first lean-to, then reinforce it.</p><div class="recipe-card"><div><b>${state.shelter ? `Shelter · Level ${state.shelter}` : "Lean-to shelter"}</b><small>${state.shelter ? "Reinforce your safe haven. Defense +3." : "Construct a basic refuge. Defense +2."}<br>Requires ${costs}</small></div><button data-build>SHELTER</button></div><div class="recipe-card"><div><b>REST</b><small>Recover 35 health and restore stamina. Costs 8 hours and some hunger. Requires a shelter.</small></div><button data-rest>REST</button></div>`;
    } else if (type === "skills") {
      const descriptions = { endurance: "More health and defense.", scavenging: "Increase pack capacity; better salvage gains.", combat: "Increase melee damage." };
      content.innerHTML = `<p class="modal-note">Unspent skill points: <b>${state.skillPoints}</b>. Earn a point each time you level up.</p><div class="modal-list">${Object.entries(descriptions).map(([skill, desc]) => `<div class="skill-card"><div><b>${skill.toUpperCase()} · RANK ${state.skills[skill]}</b><small>${desc}</small></div><button data-skill="${skill}">UPGRADE</button></div>`).join("")}</div>`;
    } else if (type === "sectors") {
      content.innerHTML = `<p class="modal-note">Known regions are reachable from any cleared trail. Higher danger sectors hold better supplies and worse company.</p><div class="sector-grid">${Object.entries(regions).map(([id, region]) => `<div class="sector-card" data-region="${id}"><b>${region.name}</b><small>${region.description}</small><div class="sector-meta">THREAT ${["LOW", "MEDIUM", "HIGH"][region.danger - 1]} · ${state.discovered.includes(id) ? "EXPLORED" : "UNKNOWN"}</div></div>`).join("")}</div>`;
    } else if (type === "quests") {
      const quests = [
        ["A Quiet Start", "Scavenge 3 supply nodes in the Deadwood.", state.scavenges >= 3, `${Math.min(state.scavenges, 3)} / 3`],
        ["A Familiar Signal", "Take a water filter to the Wardens in Hollow City.", state.reputation.wardens >= 15, state.reputation.wardens >= 15 ? "COMPLETE" : "INCOMPLETE"],
        ["End of the Line", "Defeat the Iron Warden at Fort Iron.", state.bossDefeated, state.bossDefeated ? "COMPLETE" : "INCOMPLETE"]
      ];
      content.innerHTML = `<div class="modal-list">${quests.map(([name, desc, done, progress]) => `<div class="recipe-card"><div><b>${name} ${done ? "✓" : ""}</b><small>${desc}<br>${progress}</small></div></div>`).join("")}</div>`;
    } else if (type === "music") {
      content.innerHTML = `<p class="modal-note">Choose audio files from your device. They stay in your browser and are not uploaded. For copyrighted songs, select files you have the right to play.</p><div class="music-options"><label for="music-mode">PLAYBACK MODE</label><select id="music-mode"><option value="combat">Combat only</option><option value="always">Always</option><option value="off">Off</option></select><button class="modal-primary" data-choose-music>CHOOSE AUDIO FILES</button><div class="music-status" id="music-status" role="status"></div></div>`;
      $("#music-mode").value = musicMode;
      updateMusicStatus();
    }
  }
  function updateMusicStatus() {
    const status = $("#music-status");
    const modeNames = { combat: "Combat only", always: "Always", off: "Off" };
    let message = musicTracks.length ? `${musicTracks.length} track${musicTracks.length === 1 ? "" : "s"} selected · ${modeNames[musicMode]}` : "No audio files selected.";
    if (musicActive && musicTracks[musicTrackIndex]) message += ` · Playing: ${musicTracks[musicTrackIndex].name}`;
    if (musicError) message += ` · ${musicError}`;
    if (status) status.textContent = message;
    $("#music-button").title = message;
    $("#music-button").querySelector("span").textContent = musicTracks.length ? `MUSIC ${musicTracks.length}` : "MUSIC";
  }
  function startMusicTrack() {
    if (!musicTracks.length || musicError || musicPlayPending) return;
    const generation = musicGeneration;
    musicPlayer = musicTracks[musicTrackIndex].player;
    musicPlayer.src = musicTracks[musicTrackIndex].url;
    musicPlayPending = true;
    musicPlayer.play().then(() => {
      if (generation !== musicGeneration) return;
      musicPlayPending = false;
      if (!musicActive) musicPlayer.pause();
      updateMusicStatus();
    }).catch((error) => {
      if (generation !== musicGeneration) return;
      musicPlayPending = false;
      musicError = "Playback was blocked or this file could not be played. Try selecting it again.";
      console.warn("Local soundtrack playback failed.", error);
      updateMusicStatus();
    });
  }
  function updateMusicPlayback() {
    const inCombat = elapsed < combatUntil || entities.some((entity) =>
      entity.alive && (entity.type === "enemy" || entity.type === "boss") &&
      Math.hypot(entity.x - state.x, entity.y - state.y) < 150
    );
    if (inCombat) combatUntil = Math.max(combatUntil, elapsed + 2.5);
    const shouldPlay = musicTracks.length > 0 && (musicMode === "always" || (musicMode === "combat" && inCombat));
    if (shouldPlay !== musicActive) {
      musicActive = shouldPlay;
      if (shouldPlay) startMusicTrack();
      else { musicGeneration++; musicPlayPending = false; musicPlayer.pause(); }
      updateMusicStatus();
    } else if (shouldPlay && musicPlayer.paused && !musicPlayPending && !musicError) startMusicTrack();
  }
  function loadMusicFiles(files) {
    musicGeneration++;
    [audioPlayer, videoPlayer].forEach((player) => {
      player.pause();
      player.removeAttribute("src");
      player.load();
    });
    musicTracks.forEach((track) => URL.revokeObjectURL(track.url));
    musicTracks = Array.from(files, (file) => ({
      name: file.name,
      url: URL.createObjectURL(file),
      player: file.type.startsWith("video/") || /\.mp4$/i.test(file.name) ? videoPlayer : audioPlayer
    }));
    musicPlayer = audioPlayer;
    musicTrackIndex = 0; musicError = ""; musicPlayPending = false; musicActive = false;
    if (!musicTracks.length) {
      musicPlayer.pause(); musicPlayer.removeAttribute("src"); musicActive = false;
      showToast("No audio files selected.");
    }
    updateMusicStatus();
    updateMusicPlayback();
    if (musicTracks.length) showToast(`${musicTracks.length} local track${musicTracks.length === 1 ? "" : "s"} ready.`);
  }
  function advanceMusicTrack(event) {
    if (event.currentTarget !== musicPlayer || !musicTracks.length) return;
    musicTrackIndex = (musicTrackIndex + 1) % musicTracks.length;
    if (musicActive) startMusicTrack();
  }
  audioPlayer.addEventListener("ended", advanceMusicTrack);
  videoPlayer.addEventListener("ended", advanceMusicTrack);
  function updateUI() {
    const region = regions[state.region];
    $("#health-value").textContent = `${Math.ceil(state.health)} / ${100 + state.skills.endurance * 10}`;
    $("#stamina-value").textContent = `${Math.ceil(state.stamina)} / 100`;
    $("#hunger-value").textContent = `${Math.ceil(state.hunger)}%`;
    $("#health-bar").style.width = `${Math.max(0, state.health / (100 + state.skills.endurance * 10) * 100)}%`;
    $("#stamina-bar").style.width = `${state.stamina}%`; $("#hunger-bar").style.width = `${state.hunger}%`;
    $("#level-label").textContent = `LEVEL ${state.level} · ${state.level < 3 ? "DRIFTER" : state.level < 6 ? "SCOUT" : "VETERAN"}`;
    $("#xp-text").textContent = `${state.xp} / ${state.level * 100} XP`; $("#xp-bar").style.width = `${state.xp / (state.level * 100) * 100}%`;
    $("#skill-points").textContent = `${state.skillPoints} SP`;
    const list = ["wood", "scrap", "fiber", "berries", "cloth", "medicine"];
    $("#resource-list").innerHTML = list.map((id) => `<div class="resource-chip"><span><span class="res-icon">${{ wood: "⌁", scrap: "◇", fiber: "≋", berries: "●", cloth: "▤", medicine: "+" }[id]}</span>${itemNames[id]}</span><b>${state.inventory[id] || 0}</b></div>`).join("");
    $("#item-total").textContent = `${totalItems()} ITEMS`;
    $("#location-name").textContent = region.name; $("#location-desc").textContent = region.description; $("#region-title").textContent = region.name;
    $("#threat-label").textContent = ["LOW", "MED", "HIGH"][region.danger - 1]; $("#threat-bar").style.width = `${region.danger * 27}%`; $("#threat-bar").style.background = region.danger === 3 ? "#bd6858" : region.danger === 2 ? "#c29b5d" : "#899b72";
    $("#activity-label").textContent = state.region === "base" && !state.bossDefeated ? "Heavy footsteps. Something is guarding the base." : region.danger === 1 ? "Something stirs beyond the trees." : "Hostile movement detected nearby.";
    $("#rep-wardens").textContent = state.reputation.wardens > 0 ? `+${state.reputation.wardens}` : state.reputation.wardens;
    $("#rep-raiders").textContent = state.reputation.raiders;
    $("#weapon-label").textContent = state.equipment.weapon; $("#weapon-stat").textContent = `DMG ${state.damage}`;
    $("#armor-label").textContent = state.equipment.armor; $("#armor-stat").textContent = `DEF ${state.defense}`;
    $("#pack-label").textContent = state.equipment.pack; $("#pack-stat").textContent = `CAP ${state.capacity}`;
    $("#equipment-rating").textContent = `RATING ${String(Math.floor(1 + state.damage / 10 + state.defense / 2)).padStart(2, "0")}`;
    $("#objective-text").textContent = objective();
    const minutes = Math.floor(gameSeconds) % 60, hours = Math.floor(gameSeconds / 60) % 24;
    $("#time-label").textContent = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")} · ${hours < 6 || hours >= 20 ? "NIGHT" : hours < 11 ? "MORNING" : hours < 17 ? "DAY" : "DUSK"}`;
    $("#day-label").textContent = `DAY ${String(Math.floor(gameSeconds / 1440) + 1).padStart(2, "0")}`;
    $("#coords").textContent = `GRID ${String(Math.floor(state.x / width * 24)).padStart(2, "0")} : ${String(Math.floor(state.y / height * 16)).padStart(2, "0")}`;
    $("#weather-label").textContent = state.region === "city" ? "DUST FRONT" : state.region === "base" ? "COLD RAIN" : "ASHEN SKIES";
  }
  function drawWorld() {
    ctx.clearRect(0, 0, width, height);
    const region = regions[state.region], seed = random(state.region.length * 721);
    ctx.fillStyle = region.color; ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 160; i++) {
      const x = seed() * width, y = seed() * height, r = 1 + seed() * 4;
      ctx.fillStyle = seed() > .6 ? "#d0c7a511" : "#080c0a20"; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = "#b9ad8730"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-20, height * .73); ctx.bezierCurveTo(width * .26, height * .52, width * .57, height * .86, width + 20, height * .42); ctx.stroke();
    ctx.strokeStyle = "#c5b88b12"; ctx.lineWidth = 11; ctx.stroke();
    entities.filter((e) => e.type === "tree" || e.type === "debris").sort((a, b) => a.y - b.y).forEach(drawProp);
    entities.filter((e) => e.type === "crate" && e.alive).forEach(drawCrate);
    entities.filter((e) => e.type === "resource" && e.alive).forEach(drawResource);
    entities.filter((e) => (e.type === "enemy" || e.type === "boss") && e.alive).sort((a, b) => a.y - b.y).forEach(drawEnemy);
    drawShelter(); drawPlayer();
    const nearby = nearEntity(48);
    if (nearby?.e.type === "resource") {
      ctx.fillStyle = "#d9d3bb"; ctx.font = "10px monospace"; ctx.textAlign = "center"; ctx.fillText("E  SCAVENGE", nearby.e.x, nearby.e.y - 22);
    }
  }
  function drawProp(e) {
    const s = e.scale;
    if (e.type === "tree") {
      ctx.fillStyle = "#151c17aa"; ctx.beginPath(); ctx.ellipse(e.x + 7, e.y + 9, 17 * s, 9 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#342d25"; ctx.fillRect(e.x - 3 * s, e.y - 3 * s, 6 * s, 17 * s);
      ctx.fillStyle = state.region === "deadwood" ? "#18251c" : "#242922";
      ctx.beginPath(); ctx.arc(e.x, e.y - 8 * s, 14 * s, 0, Math.PI * 2); ctx.arc(e.x - 8 * s, e.y - 2 * s, 10 * s, 0, Math.PI * 2); ctx.arc(e.x + 9 * s, e.y - 1 * s, 11 * s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#72806732"; ctx.beginPath(); ctx.arc(e.x - 4 * s, e.y - 12 * s, 7 * s, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = "#77796d44"; ctx.fillRect(e.x - 9 * s, e.y - 5 * s, 17 * s, 8 * s);
      ctx.fillStyle = "#171b19"; ctx.fillRect(e.x - 6 * s, e.y - 8 * s, 10 * s, 7 * s);
      ctx.fillStyle = "#8b8064"; ctx.fillRect(e.x + 5 * s, e.y - 3 * s, 3 * s, 4 * s);
    }
  }
  function drawResource(e) {
    const color = { wood: "#b08a54", fiber: "#9bac77", berries: "#9e5e56", scrap: "#adb0a2", cloth: "#bcae93", medicine: "#d4cdb0", ammo: "#c5a05c" }[e.resource] || "#b6aa80";
    ctx.save(); ctx.translate(e.x, e.y);
    ctx.fillStyle = "#0e120e99"; ctx.beginPath(); ctx.ellipse(0, 5, 10, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = color;
    if (e.resource === "berries") { ctx.beginPath(); ctx.arc(-3, -3, 4, 0, 7); ctx.arc(4, -4, 4, 0, 7); ctx.fill(); ctx.fillRect(-1, -8, 2, 4); }
    else if (e.resource === "scrap") { ctx.save(); ctx.rotate(-.25); ctx.fillRect(-6, -8, 11, 12); ctx.fillStyle = "#5f625b"; ctx.fillRect(-3, -5, 5, 2); ctx.restore(); }
    else { ctx.beginPath(); ctx.moveTo(-7, 4); ctx.lineTo(-4, -5); ctx.lineTo(1, -8); ctx.lineTo(7, -3); ctx.lineTo(5, 5); ctx.closePath(); ctx.fill(); }
    ctx.restore();
  }
  function drawCrate(e) {
    ctx.fillStyle = "#131713"; ctx.fillRect(e.x - 10, e.y - 6, 20, 13);
    ctx.fillStyle = "#80613c"; ctx.fillRect(e.x - 9, e.y - 9, 18, 12);
    ctx.strokeStyle = "#c09b5f"; ctx.strokeRect(e.x - 8, e.y - 7, 16, 8);
    ctx.fillStyle = "#ceb475"; ctx.fillRect(e.x - 2, e.y - 8, 4, 11);
  }
  function drawEnemy(e) {
    const boss = e.type === "boss", scale = boss ? 1.65 : 1;
    ctx.save(); ctx.translate(e.x, e.y); ctx.scale(scale, scale);
    ctx.fillStyle = "#0d100e99"; ctx.beginPath(); ctx.ellipse(0, 8, 13, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = boss ? "#42352d" : e.kind === "wolf" ? "#53594b" : e.kind === "raider" ? "#51443c" : "#58644f";
    ctx.fillRect(-7, -13, 14, 19); ctx.fillStyle = boss ? "#77735e" : "#a09b7e"; ctx.beginPath(); ctx.arc(0, -16, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = boss ? "#d75d46" : "#d37a55"; ctx.fillRect(-4, -17, 2, 2); ctx.fillRect(2, -17, 2, 2);
    if (e.kind === "wolf") { ctx.beginPath(); ctx.moveTo(-6, -20); ctx.lineTo(-8, -27); ctx.lineTo(-2, -21); ctx.fill(); ctx.beginPath(); ctx.moveTo(6, -20); ctx.lineTo(9, -27); ctx.lineTo(2, -21); ctx.fill(); }
    ctx.restore();
    const barWidth = boss ? 50 : 27;
    ctx.fillStyle = "#120f0e"; ctx.fillRect(e.x - barWidth / 2, e.y - 34 * scale, barWidth, 3);
    ctx.fillStyle = boss ? "#bd5948" : "#b96e5c"; ctx.fillRect(e.x - barWidth / 2, e.y - 34 * scale, barWidth * Math.max(0, e.health / e.maxHealth), 3);
    if (boss) { ctx.fillStyle = "#e4c28a"; ctx.font = "9px monospace"; ctx.textAlign = "center"; ctx.fillText(e.name, e.x, e.y - 40); }
  }
  function drawPlayer() {
    ctx.save(); ctx.translate(state.x, state.y);
    ctx.fillStyle = "#080b0acc"; ctx.beginPath(); ctx.ellipse(0, 7, 11, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#9c8765"; ctx.fillRect(-6, -12, 12, 18);
    ctx.fillStyle = "#b1a68b"; ctx.beginPath(); ctx.arc(0, -16, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#312b22"; ctx.fillRect(-6, -20, 12, 4);
    ctx.fillStyle = "#c69d60"; ctx.fillRect(player.facing > 0 ? 2 : -4, -17, 3, 2);
    if (state.equipment.weapon === "Sharpened spear") { ctx.strokeStyle = "#b4a57e"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(player.facing * 6, -7); ctx.lineTo(player.facing * 18, -19); ctx.stroke(); }
    if (player.invulnerable > 0 && Math.floor(player.invulnerable * 12) % 2 === 0) ctx.globalAlpha = .45;
    ctx.restore();
  }
  function drawShelter() {
    if (state.shelter < 1) return;
    const x = width - 58, y = height - 58;
    ctx.fillStyle = "#11151299"; ctx.beginPath(); ctx.ellipse(x, y + 16, 33, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#6b5940"; ctx.beginPath(); ctx.moveTo(x - 25, y + 7); ctx.lineTo(x, y - 22); ctx.lineTo(x + 27, y + 7); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#282a23"; ctx.fillRect(x - 17, y + 5, 34, 17);
    ctx.fillStyle = "#d0a45f"; ctx.globalAlpha = .6; ctx.beginPath(); ctx.arc(x, y + 12, 5, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
  }
  function update(dt) {
    elapsed += dt; gameSeconds += dt * 1.3;
    if (elapsed - lastHungerTick > 4) {
      lastHungerTick = elapsed; state.hunger = Math.max(0, state.hunger - .6);
      if (state.hunger <= 0) state.health = Math.max(0, state.health - 1);
      if (state.health <= 0) {
        state.health = 60; state.stamina = 60; state.x = width / 2; state.y = height / 2;
        log("You wake near the trail, battered but alive."); showToast("You collapsed. A passing scout dragged you to safety.");
      }
    }
    player.moving = false;
    let dx = 0, dy = 0;
    if (keys.has("w") || keys.has("arrowup")) dy--;
    if (keys.has("s") || keys.has("arrowdown")) dy++;
    if (keys.has("a") || keys.has("arrowleft")) dx--;
    if (keys.has("d") || keys.has("arrowright")) dx++;
    const moving = dx !== 0 || dy !== 0, sprint = keys.has("shift") && state.stamina > 0 && moving;
    if (moving) {
      const length = Math.hypot(dx, dy); dx /= length; dy /= length;
      const speed = sprint ? 205 : 135;
      state.x = Math.max(15, Math.min(width - 15, state.x + dx * speed * dt));
      state.y = Math.max(23, Math.min(height - 18, state.y + dy * speed * dt));
      player.facing = dx < 0 ? -1 : dx > 0 ? 1 : player.facing; player.moving = true;
      state.stamina = Math.max(0, state.stamina - (sprint ? 23 : 0) * dt);
    } else state.stamina = Math.min(100, state.stamina + 12 * dt);
    player.invulnerable = Math.max(0, player.invulnerable - dt);
    for (const e of entities) {
      if (!e.alive || (e.type !== "enemy" && e.type !== "boss")) continue;
      e.attackWait -= dt;
      const dist = Math.hypot(state.x - e.x, state.y - e.y);
      if (dist < 210 && dist > 28) { e.x += (state.x - e.x) / dist * e.speed * dt; e.y += (state.y - e.y) / dist * e.speed * dt; }
      if (dist < 31 && e.attackWait <= 0 && player.invulnerable <= 0) {
        combatUntil = elapsed + 10;
        const damage = Math.max(2, e.damage - state.defense);
        state.health = Math.max(0, state.health - damage); player.invulnerable = 1.05; e.attackWait = 1.35;
        $("#combat-flash").classList.remove("hit"); void $("#combat-flash").offsetWidth; $("#combat-flash").classList.add("hit");
        showToast(`${e.name} hit you for ${damage}.`, 900); playTone(75, .12, "sawtooth"); updateUI();
      }
    }
    if (Math.random() < dt * .001 && entities.filter((e) => e.type === "crate").length < 3) {
      entities.push({ type: "crate", x: 35 + Math.random() * (width - 70), y: 40 + Math.random() * (height - 80), alive: true });
    }
    updateMusicPlayback();
    if (Math.floor(elapsed) % 2 === 0) updateUI();
  }
  function frame(time) {
    const dt = Math.min(.04, (time - (lastTime || time)) / 1000); lastTime = time;
    update(dt); drawWorld(); requestAnimationFrame(frame);
  }
  function playTone(frequency, duration = .1, type = "sine") {
    if (!soundOn || !audioContext) return;
    const oscillator = audioContext.createOscillator(), gain = audioContext.createGain();
    oscillator.type = type; oscillator.frequency.value = frequency; gain.gain.setValueAtTime(.035, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + duration);
    oscillator.connect(gain); gain.connect(audioContext.destination); oscillator.start(); oscillator.stop(audioContext.currentTime + duration);
  }
  function toggleSound() {
    soundOn = !soundOn; $("#sound-button").innerHTML = `♫ <span>${soundOn ? "AMBIENCE ON" : "AMBIENCE"}</span>`;
    if (soundOn && !audioContext) {
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = audioContext.createOscillator(), gain = audioContext.createGain(), filter = audioContext.createBiquadFilter();
      oscillator.type = "triangle"; oscillator.frequency.value = 58; filter.type = "lowpass"; filter.frequency.value = 125;
      gain.gain.value = .018; oscillator.connect(filter); filter.connect(gain); gain.connect(audioContext.destination); oscillator.start();
      ambienceNodes = { oscillator, gain }; playTone(180, .2);
    }
    if (ambienceNodes) ambienceNodes.gain.gain.setTargetAtTime(soundOn ? .018 : 0, audioContext.currentTime, .15);
  }
  function doAttackAtPointer(event) {
    const rect = canvas.getBoundingClientRect(); mouse.x = event.clientX - rect.left; mouse.y = event.clientY - rect.top;
    const targets = entities.filter((e) => e.alive && (e.type === "enemy" || e.type === "boss")).map((e) => ({ e, d: Math.hypot(e.x - mouse.x, e.y - mouse.y), playerD: Math.hypot(e.x - state.x, e.y - state.y) })).sort((a, b) => a.d - b.d);
    const target = targets[0];
    if (target && target.d < 35 && target.playerD <= 85) attack(target.e); else attack();
  }
  window.addEventListener("resize", () => { resize(); createWorld(); });
  window.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) event.preventDefault();
    keys.add(key);
    if (event.repeat) return;
    if (key === "e") interact();
    if (key === " " || key === "f") attack();
    if (key === "i") openModal("inventory");
    if (key === "c") openModal("crafting");
    if (key === "b") openModal("building");
    if (key === "m") openModal("sectors");
    if (key === "escape") closeModal();
  });
  window.addEventListener("keyup", (event) => keys.delete(event.key.toLowerCase()));
  canvas.addEventListener("pointerdown", doAttackAtPointer);
  $("#modal-close").addEventListener("click", closeModal);
  $("#modal-backdrop").addEventListener("click", (event) => { if (event.target === $("#modal-backdrop")) closeModal(); });
  $("#modal-content").addEventListener("click", (event) => {
    const button = event.target.closest("button"), card = event.target.closest("[data-region]");
    if (button?.hasAttribute("data-choose-music")) $("#music-files").click();
    if (button?.dataset.use) useItem(button.dataset.use);
    if (button?.dataset.craft) craft(recipes.find((recipe) => recipe.id === button.dataset.craft));
    if (button?.hasAttribute("data-build")) buildShelter();
    if (button?.hasAttribute("data-rest")) rest();
    if (button?.dataset.skill) upgradeSkill(button.dataset.skill);
    if (card?.dataset.region) switchRegion(card.dataset.region);
  });
  $("#modal-content").addEventListener("change", (event) => {
    if (event.target.id !== "music-mode") return;
    musicMode = event.target.value;
    musicError = ""; saveMusicMode(); updateMusicPlayback(); updateMusicStatus();
  });
  $("#music-files").addEventListener("change", (event) => {
    loadMusicFiles(event.target.files);
    event.target.value = "";
  });
  document.querySelectorAll("[data-open]").forEach((button) => button.addEventListener("click", () => openModal(button.dataset.open)));
  document.querySelectorAll("[data-touch]").forEach((button) => {
    const release = () => keys.delete(button.dataset.touch);
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault(); keys.add(button.dataset.touch); button.setPointerCapture(event.pointerId);
    });
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("lostpointercapture", release);
  });
  document.querySelectorAll("[data-touch-action]").forEach((button) => button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    if (button.dataset.touchAction === "attack") attack();
    else interact();
  }));
  $("#map-button").addEventListener("click", () => openModal("sectors"));
  $("#music-button").addEventListener("click", () => openModal("music"));
  $("#save-button").addEventListener("click", saveState);
  $("#sound-button").addEventListener("click", toggleSound);
  $("#faction-button").addEventListener("click", approachFaction);
  $("#resource-list").addEventListener("click", () => openModal("inventory"));
  $("#objective-text").addEventListener("click", () => openModal("quests"));
  $("#objective-text").style.cursor = "pointer";

  resize(); createWorld(); updateUI();
  log("The quiet after is worse than the war.");
  requestAnimationFrame(frame);
})();
