/* ==========================================================================
   Rezervační a ERP systém multifunkční haly (TO-BE prototyp)
   Implementuje BPMN 2.0 model: Externí nájemce + 4 dráhy haly
   ========================================================================== */

const STORAGE_KEY = "hala_tobe_prototype_v1";

// Simulovaný rozpis ledů ČSLH a klubových tréninků (API kalendář ČSLH)
const CSLH_CALENDAR = [
  { date: getRelativeDate(1), timeSlot: "10:00–12:00", title: "ČSLH: Liga mladšího dorostu" },
  { date: getRelativeDate(2), timeSlot: "18:00–20:00", title: "Klubový trénink A-tým" },
  { date: getRelativeDate(3), timeSlot: "14:00–16:00", title: "ČSLH: Krajský přebor žáků" }
];

const TIME_SLOTS = [
  "08:00–10:00",
  "10:00–12:00",
  "14:00–16:00",
  "18:00–20:00",
  "20:00–22:00"
];

// Definice BPMN stavů
const STATUS = {
  REJECTED_BUSY: "REJECTED_BUSY",
  WAITING_MANAGER: "WAITING_MANAGER",
  REJECTED_MANAGER: "REJECTED_MANAGER",
  WAITING_PAYMENT: "WAITING_PAYMENT",
  CANCELLED_TIMEOUT: "CANCELLED_TIMEOUT",
  PREPARING: "PREPARING",
  READY_FOR_HANDOVER: "READY_FOR_HANDOVER",
  IN_PROGRESS: "IN_PROGRESS",
  WAITING_RETURN: "WAITING_RETURN",
  WAITING_ACCOUNTANT: "WAITING_ACCOUNTANT",
  CLOSED: "CLOSED"
};

const STATUS_META = {
  REJECTED_BUSY: { label: "Zamítnuto (obsazeno v ČSLH / ERP)", pill: "pill-danger" },
  WAITING_MANAGER: { label: "Čeká na posouzení manažerem", pill: "pill-warning" },
  REJECTED_MANAGER: { label: "Zamítnuto manažerem provozu", pill: "pill-danger" },
  WAITING_PAYMENT: { label: "Čeká na online platbu a e-podpis (24h limit)", pill: "pill-info" },
  CANCELLED_TIMEOUT: { label: "Zrušeno (uplynulo 24 h bez platby)", pill: "pill-danger" },
  PREPARING: { label: "Uhrazeno – paralelní příprava haly", pill: "pill-info" },
  READY_FOR_HANDOVER: { label: "Hala připravena k předání nájemci", pill: "pill-success" },
  IN_PROGRESS: { label: "Hala předána – probíhá pronájem", pill: "pill-info" },
  WAITING_RETURN: { label: "Pronájem ukončen – čeká na kontrolu v tabletu", pill: "pill-warning" },
  WAITING_ACCOUNTANT: { label: "Zjištěny škody – čeká na účetního", pill: "pill-warning" },
  CLOSED: { label: "Uzavřeno a vyúčtováno", pill: "pill-success" }
};

function getRelativeDate(daysOffset) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().split("T")[0];
}

function nowTime() {
  return new Date().toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function formatCZK(num) {
  return new Intl.NumberFormat("cs-CZ").format(Number(num || 0)) + " Kč";
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// Vzorová SVG fotodokumentace škody pro rychlé otestování účetního bez nutnosti nahrávat soubor
function generateSampleDamagePhoto() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">
    <rect width="320" height="180" fill="#e2e8f0"/>
    <rect x="20" y="30" width="280" height="120" rx="8" fill="#ffffff" stroke="#94a3b8" stroke-width="3"/>
    <path d="M95 55 L145 115 L125 128 L175 138" stroke="#dc2626" stroke-width="5" fill="none" stroke-linecap="round"/>
    <circle cx="145" cy="95" r="34" stroke="#dc2626" stroke-width="3" fill="none" stroke-dasharray="6 4"/>
    <text x="160" y="168" font-family="sans-serif" font-size="12" fill="#334155" text-anchor="middle">Foto z tabletu IP65: Poškozené plexi mantinelu</text>
  </svg>`;
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}

function createInitialState() {
  return {
    activeRole: "tenant",
    selectedReservationId: "REZ-1002",
    reservations: [
      {
        id: "REZ-1001",
        clientName: "HC Amatéři Brno",
        clientEmail: "kapitan@hc-amateri.cz",
        eventName: "Přátelský hokejový zápas",
        date: getRelativeDate(1),
        timeSlot: "18:00–20:00",
        eventType: "standard",
        notes: "Standardní pronájem ledové plochy a 2 šaten.",
        rentalPrice: 12000,
        depositAmount: 10000,
        status: STATUS.CLOSED,
        createdAt: "Před 2 dny",
        eSigned: true,
        paidOnline: true,
        systemBlocked: true,
        hallPrepared: true,
        managerNote: "",
        protocol: {
          handoverAt: "Včera 17:50",
          returnAt: "Včera 20:10",
          checklist: { ice: true, boards: true, lockerRooms: true, audio: true },
          hasDamages: false,
          damageDesc: "",
          damagePhoto: null
        },
        accountant: {
          deductionAmount: 0,
          note: "Automatické uvolnění plné kauce v ERP (bez škod)."
        },
        messages: [
          "Smlouva a platební odkaz vygenerovány automaticky.",
          "Potvrzení rezervace: Termín závazně zablokován.",
          "Předání haly proběhlo přes digitální protokol.",
          "Konečné vyúčtování: Plná kauce 10 000 Kč automaticky uvolněna."
        ]
      },
      {
        id: "REZ-1002",
        clientName: "Event Agency Morava s.r.o.",
        clientEmail: "produkce@eventmorava.cz",
        eventName: "Firemní galavečer (zakrytí ledu)",
        date: getRelativeDate(4),
        timeSlot: "18:00–20:00",
        eventType: "nonstandard",
        notes: "Požadavek na položení termo-podlahy a pódium pro 400 osob.",
        rentalPrice: 38000,
        depositAmount: 0,
        status: STATUS.WAITING_MANAGER,
        createdAt: "Dnes 09:15",
        eSigned: false,
        paidOnline: false,
        systemBlocked: false,
        hallPrepared: false,
        managerNote: "",
        protocol: null,
        accountant: null,
        messages: [
          "Online poptávka přijata. Kalendář ČSLH je volný – předáno Manažerovi provozu k posouzení."
        ]
      },
      {
        id: "REZ-1003",
        clientName: "Skating Club Kometky",
        clientEmail: "info@kometky.cz",
        eventName: "Večerní krasobruslařský trénink",
        date: getRelativeDate(2),
        timeSlot: "14:00–16:00",
        eventType: "standard",
        notes: "Standardní ledová plocha bez speciálních úprav.",
        rentalPrice: 12000,
        depositAmount: 10000,
        status: STATUS.WAITING_PAYMENT,
        createdAt: "Dnes 10:05",
        eSigned: false,
        paidOnline: false,
        systemBlocked: false,
        hallPrepared: false,
        managerNote: "",
        protocol: null,
        accountant: null,
        messages: [
          "Smlouva a platební odkaz vygenerovány. Čeká se na online úhradu a e-podpis do 24 hodin."
        ]
      }
    ],
    logs: [
      { time: "09:15:10", text: "[ERP] REZ-1002: Ověřena dostupnost v kalendáři ČSLH (volno) → Triáž: Nestandardní akce → Manažer provozu." },
      { time: "10:05:22", text: "[ERP] REZ-1003: Triáž: Standardní akce → Vygenerována elektronická smlouva a platební odkaz (24h limit)." }
    ]
  };
}

let state = loadState();

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn("Nepodařilo se načíst localStorage:", e);
  }
  return createInitialState();
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function addLog(text) {
  state.logs.unshift({ time: nowTime(), text });
  if (state.logs.length > 50) state.logs.pop();
}

function showToast(message) {
  const container = document.getElementById("toast-container");
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3800);
}

/* ==========================================================================
   Procesní logika (BPMN Service & User Tasks)
   ========================================================================== */

function checkAvailability(date, timeSlot) {
  const cslhConflict = CSLH_CALENDAR.find(c => c.date === date && c.timeSlot === timeSlot);
  if (cslhConflict) {
    return { available: false, reason: `Kolize v rozpisu ČSLH: ${cslhConflict.title}` };
  }
  const activeConflict = state.reservations.find(r =>
    r.date === date &&
    r.timeSlot === timeSlot &&
    ![STATUS.REJECTED_BUSY, STATUS.REJECTED_MANAGER, STATUS.CANCELLED_TIMEOUT].includes(r.status)
  );
  if (activeConflict) {
    return { available: false, reason: `Termín je již blokován rezervací ${activeConflict.id} (${activeConflict.eventName})` };
  }
  return { available: true, reason: null };
}

function submitInquiry({ clientName, clientEmail, eventName, date, timeSlot, eventType, notes }) {
  const id = "REZ-" + (1001 + state.reservations.length);
  const avail = checkAvailability(date, timeSlot);
  const isStandard = eventType === "standard";
  const rentalPrice = isStandard ? 12000 : 38000;

  const res = {
    id,
    clientName,
    clientEmail,
    eventName,
    date,
    timeSlot,
    eventType,
    notes,
    rentalPrice,
    depositAmount: isStandard ? 10000 : 0,
    status: STATUS.WAITING_PAYMENT,
    createdAt: "Právě teď",
    eSigned: false,
    paidOnline: false,
    systemBlocked: false,
    hallPrepared: false,
    managerNote: "",
    protocol: null,
    accountant: null,
    messages: []
  };

  addLog(`[Message Flow] Přijata online poptávka ${id} od ${clientName} (${date} ${timeSlot}).`);

  if (!avail.available) {
    res.status = STATUS.REJECTED_BUSY;
    res.messages.push(`Oznámení o zamítnutí: ${avail.reason}.`);
    addLog(`[ERP Service Task] ${id}: Ověřit dostupnost v kalendáři ČSLH → NE (${avail.reason}) → Odesláno zamítnutí.`);
    showToast(`Poptávka ${id} automaticky zamítnuta (${avail.reason}).`);
  } else if (isStandard) {
    res.status = STATUS.WAITING_PAYMENT;
    res.messages.push("Elektronická smlouva a platební odkaz vygenerovány. Uhraďte prosím do 24 hodin.");
    addLog(`[ERP Service Task] ${id}: Kalendář volný → Triáž: Standardní akce → Vygenerována smlouva a platební odkaz.`);
    showToast(`Poptávka ${id} schválena automaticky! Smlouva a platební odkaz připraveny.`);
  } else {
    res.status = STATUS.WAITING_MANAGER;
    res.messages.push("Poptávka je vedena jako nestandardní akce. Čeká na posouzení Manažerem provozu.");
    addLog(`[ERP Service Task] ${id}: Kalendář volný → Triáž: Nestandardní akce → Předáno Manažerovi provozu.`);
    showToast(`Poptávka ${id} odeslána Manažerovi provozu k posouzení.`);
  }

  state.reservations.unshift(res);
  state.selectedReservationId = id;
  saveState();
  renderAll();
}

function managerDecision(id, approved, depositAmount, managerNote) {
  const res = state.reservations.find(r => r.id === id);
  if (!res) return;

  res.managerNote = managerNote;
  if (approved) {
    res.depositAmount = Number(depositAmount) || 25000;
    res.status = STATUS.WAITING_PAYMENT;
    res.messages.push(`Akce schválena manažerem (stanovena kauce ${formatCZK(res.depositAmount)}). Vygenerována smlouva a platební odkaz.`);
    addLog(`[Manažer provozu] ${id}: Schváleno s kaucí ${formatCZK(res.depositAmount)} → [ERP] Vygenerována smlouva a platební odkaz.`);
    showToast(`${id} schválena a odeslána nájemci k online úhradě.`);
  } else {
    res.status = STATUS.REJECTED_MANAGER;
    res.messages.push(`Oznámení o zamítnutí manažerem: ${managerNote || "Akce vyhodnocena jako riziková."}`);
    addLog(`[Manažer provozu] ${id}: Zamítnuto → [ERP] Odesláno zamítnutí poptávky.`);
    showToast(`${id} byla zamítnuta.`);
  }
  saveState();
  renderAll();
}

function payAndSignOnline(id) {
  const res = state.reservations.find(r => r.id === id);
  if (!res) return;

  res.eSigned = true;
  res.paidOnline = true;
  // Paralelní brána AND: ERP blokuje termín + Hlavní ledař dostává pokyn k přípravě
  res.systemBlocked = true;
  res.hallPrepared = false;
  res.status = STATUS.PREPARING;
  res.messages.push("Online platba a e-podpis přijaty. Potvrzení rezervace: Termín je závazně zablokován.");
  addLog(`[Message Flow] ${id}: Přijata online platba (${formatCZK(res.rentalPrice + res.depositAmount)}) a e-podpis.`);
  addLog(`[ERP Paralelní větev 1] ${id}: Termín zablokován a potvrzení odesláno nájemci.`);
  addLog(`[ERP Paralelní větev 2] ${id}: Vytvořen pokyn pro Hlavního ledaře: Fyzicky připravit halu.`);
  showToast(`${id} uhrazena! Termín zablokován a spuštěna příprava haly.`);
  saveState();
  renderAll();
}

function simulatePaymentTimeout(id) {
  const res = state.reservations.find(r => r.id === id);
  if (!res) return;

  res.status = STATUS.CANCELLED_TIMEOUT;
  res.messages.push("Zrušení rezervace: Uplynulo 24 hodin bez online platby, termín byl uvolněn.");
  addLog(`[Timer Event] ${id}: Uplynulo 24 h bez platby → [ERP] Termín uvolněn a rezervace zrušena.`);
  showToast(`${id} automaticky zrušena po uplynutí 24h limitu.`);
  saveState();
  renderAll();
}

function completePreparation(id) {
  const res = state.reservations.find(r => r.id === id);
  if (!res) return;

  res.hallPrepared = true;
  // Slučovací AND brána: systemBlocked && hallPrepared
  if (res.systemBlocked && res.hallPrepared) {
    res.status = STATUS.READY_FOR_HANDOVER;
  }
  addLog(`[Hlavní ledař] ${id}: Fyzická příprava haly dokončena (AND brána synchronizována → připraveno k předání).`);
  showToast(`Hala pro ${id} připravena k předání nájemci.`);
  saveState();
  renderAll();
}

function handoverHall(id) {
  const res = state.reservations.find(r => r.id === id);
  if (!res) return;

  res.status = STATUS.IN_PROGRESS;
  res.protocol = {
    handoverAt: nowTime(),
    returnAt: null,
    checklist: { ice: true, boards: true, lockerRooms: true, audio: true },
    hasDamages: false,
    damageDesc: "",
    damagePhoto: null
  };
  res.messages.push(`Předání haly proběhlo (${res.protocol.handoverAt}). Založen digitální předávací protokol.`);
  addLog(`[Hlavní ledař] ${id}: Hala předána nájemci → Založen Digitální předávací protokol.`);
  showToast(`Hala předána nájemci (${id}).`);
  saveState();
  renderAll();
}

function endRentalTime(id) {
  const res = state.reservations.find(r => r.id === id);
  if (!res) return;

  res.status = STATUS.WAITING_RETURN;
  addLog(`[Timer Event] ${id}: Konec pronajatého času → Čeká na převzetí haly a zápis v tabletu.`);
  showToast(`Pronajatý čas ${id} skončil. Proveďte kontrolu v tabletu.`);
  saveState();
  renderAll();
}

function submitTabletInspection(id, { checklist, hasDamages, damageDesc, damagePhoto }) {
  const res = state.reservations.find(r => r.id === id);
  if (!res || !res.protocol) return;

  res.protocol.returnAt = nowTime();
  res.protocol.checklist = checklist;
  res.protocol.hasDamages = hasDamages;
  res.protocol.damageDesc = damageDesc;
  res.protocol.damagePhoto = damagePhoto;

  addLog(`[Hlavní ledař - Tablet IP65] ${id}: Převzetí haly a zápis stavu do digitálního protokolu (Škody: ${hasDamages ? "ANO" : "NE"}).`);

  if (!hasDamages) {
    // Automatická větev ERP bez účetního
    res.accountant = {
      deductionAmount: 0,
      note: "Bez škod – plná kauce uvolněna automaticky v ERP."
    };
    res.status = STATUS.CLOSED;
    res.messages.push(`Konečné vyúčtování: Hala vrácena bez škod. Kauce ${formatCZK(res.depositAmount)} uvolněna, elektronická faktura vystavena.`);
    addLog(`[ERP Service Task] ${id}: Škoda nezjištěna → Kauce ${formatCZK(res.depositAmount)} automaticky uvolněna → Odeslána elektronická faktura.`);
    showToast(`${id}: Bez škod! Kauce automaticky vrácena a faktura odeslána.`);
  } else {
    res.status = STATUS.WAITING_ACCOUNTANT;
    addLog(`[ERP Gateway] ${id}: Zjištěny škody → Předáno Klubovému účetnímu k vyměření srážky z kauce.`);
    showToast(`${id}: Zaznamenány škody. Úkol předán Klubovému účetnímu.`);
  }
  saveState();
  renderAll();
}

function finalizeAccountantDeduction(id, deductionAmount, note) {
  const res = state.reservations.find(r => r.id === id);
  if (!res) return;

  const ded = Math.max(0, Number(deductionAmount) || 0);
  const returned = Math.max(0, res.depositAmount - ded);
  const extraDebt = Math.max(0, ded - res.depositAmount);

  res.accountant = {
    deductionAmount: ded,
    note: note || "Srážka vyměřena dle fotodokumentace z tabletu."
  };
  res.status = STATUS.CLOSED;

  let msg = `Konečné vyúčtování: Strženo z kauce ${formatCZK(ded)} (${res.accountant.note}). Vráceno z kauce: ${formatCZK(returned)}.`;
  if (extraDebt > 0) {
    msg += ` Doplatek nad rámec kauce: ${formatCZK(extraDebt)}.`;
  }
  res.messages.push(msg);

  addLog(`[Klubový účetní] ${id}: Vyměřena srážka ${formatCZK(ded)} → [ERP] Vystavena elektronická faktura a uzavřeno.`);
  showToast(`${id} uzavřena a konečné vyúčtování odesláno nájemci.`);
  saveState();
  renderAll();
}

/* ==========================================================================
   Renderování uživatelského rozhraní podle rolí
   ========================================================================== */

function updateBadges() {
  const waitingTenant = state.reservations.filter(r => r.status === STATUS.WAITING_PAYMENT).length;
  const waitingManager = state.reservations.filter(r => r.status === STATUS.WAITING_MANAGER).length;
  const waitingIceman = state.reservations.filter(r =>
    [STATUS.PREPARING, STATUS.READY_FOR_HANDOVER, STATUS.IN_PROGRESS, STATUS.WAITING_RETURN].includes(r.status)
  ).length;
  const waitingAccountant = state.reservations.filter(r => r.status === STATUS.WAITING_ACCOUNTANT).length;

  document.getElementById("badge-tenant").textContent = waitingTenant;
  document.getElementById("badge-erp").textContent = state.reservations.length;
  document.getElementById("badge-manager").textContent = waitingManager;
  document.getElementById("badge-iceman").textContent = waitingIceman;
  document.getElementById("badge-accountant").textContent = waitingAccountant;
}

function renderAll() {
  updateBadges();
  renderTabs();
  renderRolePanel();
  renderTracker();
  renderAuditLog();
}

function renderTabs() {
  document.querySelectorAll(".role-tab").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.role === state.activeRole);
  });
}

function renderRolePanel() {
  const container = document.getElementById("role-content");
  switch (state.activeRole) {
    case "tenant":
      container.innerHTML = renderTenantView();
      bindTenantEvents();
      break;
    case "erp":
      container.innerHTML = renderErpView();
      break;
    case "manager":
      container.innerHTML = renderManagerView();
      bindManagerEvents();
      break;
    case "iceman":
      container.innerHTML = renderIcemanView();
      bindIcemanEvents();
      break;
    case "accountant":
      container.innerHTML = renderAccountantView();
      bindAccountantEvents();
      break;
  }
}

/* --- 1. EXTERNÍ NÁJEMCE --- */
function renderTenantView() {
  const defaultDate = getRelativeDate(5);
  const slotOptions = TIME_SLOTS.map(s => `<option value="${s}">${s}</option>`).join("");
  const cslhInfo = CSLH_CALENDAR.map(c => `<li><strong>${c.date} (${c.timeSlot})</strong> – ${escapeHtml(c.title)}</li>`).join("");

  const listHtml = state.reservations.map(r => {
    const meta = STATUS_META[r.status];
    let actionHtml = "";

    if (r.status === STATUS.WAITING_PAYMENT) {
      const total = r.rentalPrice + r.depositAmount;
      actionHtml = `
        <div class="box-highlight">
          <strong>📄 Elektronická smlouva &amp; platební odkaz</strong><br/>
          Cena pronájmu: <strong>${formatCZK(r.rentalPrice)}</strong> | Vratná kauce: <strong>${formatCZK(r.depositAmount)}</strong> | Celkem k úhradě: <strong>${formatCZK(total)}</strong>
          <div style="margin-top:8px;">
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
              <input type="checkbox" class="sign-checkbox" data-id="${r.id}" checked />
              Souhlasím s elektronickou smlouvou (e-podpis nájemce: ${escapeHtml(r.clientName)})
            </label>
          </div>
          <div class="btn-group">
            <button class="btn btn-success btn-pay" data-id="${r.id}">💳 Zaplatit online (${formatCZK(total)})</button>
            <button class="btn btn-outline btn-timeout" data-id="${r.id}">⏱️ Simulovat 24 h bez platby</button>
          </div>
        </div>
      `;
    }

    if (r.status === STATUS.CLOSED && r.accountant) {
      actionHtml = `
        <div class="box-highlight">
          <strong>🧾 Elektronická faktura a konečné vyúčtování</strong><br/>
          Pronájem: ${formatCZK(r.rentalPrice)} | Složená kauce: ${formatCZK(r.depositAmount)} |
          Srážka za škody: <strong>${formatCZK(r.accountant.deductionAmount)}</strong> |
          Vráceno z kauce: <strong>${formatCZK(Math.max(0, r.depositAmount - r.accountant.deductionAmount))}</strong>
        </div>
      `;
    }

    const msgs = r.messages.map(m => `<li>${escapeHtml(m)}</li>`).join("");

    return `
      <div class="res-item">
        <div class="res-item-top">
          <div>
            <span class="res-title">${r.id}: ${escapeHtml(r.eventName)}</span>
            <span class="status-pill ${meta.pill}" style="margin-left:8px;">${meta.label}</span>
          </div>
          <button class="btn btn-outline btn-select-track" data-id="${r.id}">Sledovat BPMN</button>
        </div>
        <div class="res-meta">
          <span>👤 ${escapeHtml(r.clientName)}</span>
          <span>📅 ${r.date} (${r.timeSlot})</span>
          <span>🏷️ ${r.eventType === "standard" ? "Standardní akce (auto)" : "Nestandardní akce (manažer)"}</span>
        </div>
        ${msgs ? `<ul style="margin:6px 0 0 18px;padding:0;font-size:12px;color:#334155;">${msgs}</ul>` : ""}
        ${actionHtml}
      </div>
    `;
  }).join("");

  return `
    <div class="card">
      <div class="card-header">
        <h2>Nová online poptávka pronájmu haly</h2>
        <div class="btn-group" style="margin:0;">
          <button type="button" class="btn btn-outline" id="fill-std">Ukázka: Standardní</button>
          <button type="button" class="btn btn-outline" id="fill-nonstd">Ukázka: Nestandardní</button>
          <button type="button" class="btn btn-outline" id="fill-busy">Ukázka: Kolize ČSLH</button>
        </div>
      </div>
      <div class="card-body">
        <form id="inquiry-form" class="form-grid">
          <div>
            <label class="field-label">Nájemce / Klub / Firma *</label>
            <input type="text" id="f-client" class="input" required placeholder="např. HC Rychlé Brusle" />
          </div>
          <div>
            <label class="field-label">E-mail pro smlouvu a vyúčtování *</label>
            <input type="email" id="f-email" class="input" required placeholder="kontakt@klub.cz" />
          </div>
          <div>
            <label class="field-label">Název akce *</label>
            <input type="text" id="f-event" class="input" required placeholder="např. Tréninkový zápas" />
          </div>
          <div>
            <label class="field-label">Typ akce (Triáž v ERP) *</label>
            <select id="f-type" class="input">
              <option value="standard">Standardní akce (led/trénink – 12 000 Kč, automatické schválení)</option>
              <option value="nonstandard">Nestandardní akce (koncert/zakrytí ledu – 38 000 Kč, posoudí manažer)</option>
            </select>
          </div>
          <div>
            <label class="field-label">Datum *</label>
            <input type="date" id="f-date" class="input" required value="${defaultDate}" />
          </div>
          <div>
            <label class="field-label">Časový blok *</label>
            <select id="f-slot" class="input">${slotOptions}</select>
          </div>
          <div class="full-width">
            <label class="field-label">Poznámka / technické požadavky</label>
            <textarea id="f-notes" rows="2" placeholder="Počet šaten, požadavky na ozvučení nebo úpravu plochy..."></textarea>
          </div>
          <div class="full-width">
            <button type="submit" class="btn btn-primary btn-lg">Odeslat online poptávku</button>
          </div>
        </form>
        <div class="box-highlight" style="margin-top:14px;">
          <strong>📅 Obsazené termíny v API kalendáři ČSLH (pro otestování kolize):</strong>
          <ul style="margin:6px 0 0 18px;padding:0;font-size:12px;">${cslhInfo}</ul>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2>Moje poptávky a rezervace (komunikace s halou)</h2>
      </div>
      <div class="card-body">
        ${listHtml || '<div class="empty-state">Zatím nejsou zadány žádné rezervace.</div>'}
      </div>
    </div>
  `;
}

function bindTenantEvents() {
  document.getElementById("fill-std").addEventListener("click", () => {
    document.getElementById("f-client").value = "HC Lední Medvědi";
    document.getElementById("f-email").value = "vedeni@medvedi.cz";
    document.getElementById("f-event").value = "Večerní hokejový trénink";
    document.getElementById("f-type").value = "standard";
    document.getElementById("f-date").value = getRelativeDate(6);
    document.getElementById("f-slot").value = "20:00–22:00";
    document.getElementById("f-notes").value = "Standardní led + 2 šatny.";
  });

  document.getElementById("fill-nonstd").addEventListener("click", () => {
    document.getElementById("f-client").value = "Rock Production CZ";
    document.getElementById("f-email").value = "info@rockprod.cz";
    document.getElementById("f-event").value = "Halový koncert – zakrytí ledu";
    document.getElementById("f-type").value = "nonstandard";
    document.getElementById("f-date").value = getRelativeDate(7);
    document.getElementById("f-slot").value = "18:00–20:00";
    document.getElementById("f-notes").value = "Nutná pokládka ochranné desky na led a zvýšený příkon el. energie.";
  });

  document.getElementById("fill-busy").addEventListener("click", () => {
    document.getElementById("f-client").value = "SK Bruslaři";
    document.getElementById("f-email").value = "sk@bruslari.cz";
    document.getElementById("f-event").value = "Turnaj přípravky";
    document.getElementById("f-type").value = "standard";
    document.getElementById("f-date").value = CSLH_CALENDAR[0].date;
    document.getElementById("f-slot").value = CSLH_CALENDAR[0].timeSlot;
    document.getElementById("f-notes").value = "Test kolize s oficiálním rozpisem ČSLH.";
  });

  document.getElementById("inquiry-form").addEventListener("submit", e => {
    e.preventDefault();
    submitInquiry({
      clientName: document.getElementById("f-client").value.trim(),
      clientEmail: document.getElementById("f-email").value.trim(),
      eventName: document.getElementById("f-event").value.trim(),
      eventType: document.getElementById("f-type").value,
      date: document.getElementById("f-date").value,
      timeSlot: document.getElementById("f-slot").value,
      notes: document.getElementById("f-notes").value.trim()
    });
  });

  document.querySelectorAll(".btn-pay").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.id;
      const checkbox = document.querySelector(`.sign-checkbox[data-id="${id}"]`);
      if (checkbox && !checkbox.checked) {
        showToast("Pro platbu musíte nejprve potvrdit e-podpis smlouvy.");
        return;
      }
      payAndSignOnline(id);
    });
  });

  document.querySelectorAll(".btn-timeout").forEach(btn => {
    btn.addEventListener("click", () => simulatePaymentTimeout(btn.dataset.id));
  });

  bindTrackerButtons();
}

/* --- 2. REZERVAČNÍ A ERP SYSTÉM --- */
function renderErpView() {
  const total = state.reservations.length;
  const stdCount = state.reservations.filter(r => r.eventType === "standard").length;
  const closedNoDamage = state.reservations.filter(r => r.status === STATUS.CLOSED && r.protocol && !r.protocol.hasDamages).length;

  const rows = state.reservations.map(r => {
    const meta = STATUS_META[r.status];
    return `
      <tr>
        <td><strong>${r.id}</strong></td>
        <td>${escapeHtml(r.eventName)}<br/><span style="font-size:11px;color:#64748b;">${escapeHtml(r.clientName)}</span></td>
        <td>${r.date}<br/><span style="font-size:11px;color:#64748b;">${r.timeSlot}</span></td>
        <td>${r.eventType === "standard" ? "Standardní" : "Nestandardní"}</td>
        <td>${formatCZK(r.rentalPrice)} / ${r.depositAmount ? formatCZK(r.depositAmount) : "neurčena"}</td>
        <td><span class="status-pill ${meta.pill}">${meta.label}</span></td>
        <td><button class="btn btn-outline btn-select-track" data-id="${r.id}">Detail</button></td>
      </tr>
    `;
  }).join("");

  const cslhRows = CSLH_CALENDAR.map(c => `
    <tr>
      <td>${c.date}</td>
      <td>${c.timeSlot}</td>
      <td>${escapeHtml(c.title)}</td>
      <td><span class="status-pill pill-info">API Sync OK</span></td>
    </tr>
  `).join("");

  return `
    <div class="card">
      <div class="card-header">
        <h2>Přehled cílových metrik (TO-BE vs. AS-IS z Ú3/Ú4)</h2>
      </div>
      <div class="card-body">
        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-label">Schválení a úhrada</div>
            <div class="kpi-value">&lt; 15 min</div>
            <div class="kpi-compare">AS-IS: 3 dny (-95 %)</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Obezličky s mobilem</div>
            <div class="kpi-value">0 %</div>
            <div class="kpi-compare">AS-IS: 15 % víkendů</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Kolize (double booking)</div>
            <div class="kpi-value">0×</div>
            <div class="kpi-compare">AS-IS: 2× ročně (API ČSLH)</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Úspora admin. času</div>
            <div class="kpi-value">~8,5 hod/týd</div>
            <div class="kpi-compare">Pokles o 65 % (cíl &gt; 60 %)</div>
          </div>
        </div>
        <div class="box-highlight">
          <strong>Aktuální stav v ERP:</strong> Celkem rezervací: <strong>${total}</strong> |
          Standardních (plně bez manažera): <strong>${stdCount}</strong> |
          Bezškodových uzavřených automaticky (bez účetního): <strong>${closedNoDamage}</strong>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2>Všechny rezervace v ERP systému</h2>
      </div>
      <div class="card-body table-wrap">
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Akce &amp; Nájemce</th>
              <th>Termín</th>
              <th>Triáž</th>
              <th>Cena / Kauce</th>
              <th>Stav BPMN</th>
              <th></th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2>Napojený kalendář ČSLH &amp; klubové rozvrhy (Real-time API)</h2>
      </div>
      <div class="card-body table-wrap">
        <table>
          <thead>
            <tr><th>Datum</th><th>Čas</th><th>Událost ČSLH / Klubu</th><th>Stav</th></tr>
          </thead>
          <tbody>${cslhRows}</tbody>
        </table>
      </div>
    </div>
  `;
}

/* --- 3. MANAŽER PROVOZU --- */
function renderManagerView() {
  const pending = state.reservations.filter(r => r.status === STATUS.WAITING_MANAGER);

  const items = pending.map(r => `
    <div class="res-item">
      <div class="res-item-top">
        <div>
          <span class="res-title">${r.id}: ${escapeHtml(r.eventName)}</span>
          <span class="status-pill pill-warning" style="margin-left:8px;">Nestandardní akce</span>
        </div>
        <button class="btn btn-outline btn-select-track" data-id="${r.id}">Sledovat BPMN</button>
      </div>
      <div class="res-meta">
        <span>👤 ${escapeHtml(r.clientName)} (${escapeHtml(r.clientEmail)})</span>
        <span>📅 ${r.date} (${r.timeSlot})</span>
        <span>💰 Základní cena: ${formatCZK(r.rentalPrice)}</span>
      </div>
      <div class="box-highlight">
        <strong>Poznámka nájemce:</strong> ${escapeHtml(r.notes || "Bez poznámky")}
      </div>
      <div class="form-grid" style="margin-top:12px;">
        <div>
          <label class="field-label">Stanovená individuální kauce (Kč) *</label>
          <input type="number" class="input mgr-deposit" data-id="${r.id}" value="50000" min="0" step="1000" />
        </div>
        <div>
          <label class="field-label">Vyjádření manažera / podmínky</label>
          <input type="text" class="input mgr-note" data-id="${r.id}" placeholder="např. Nutný dozor technika po celou dobu" />
        </div>
      </div>
      <div class="btn-group">
        <button class="btn btn-success btn-mgr-approve" data-id="${r.id}">✅ Schválit a určit kauci</button>
        <button class="btn btn-danger btn-mgr-reject" data-id="${r.id}">❌ Zamítnout akci</button>
      </div>
    </div>
  `).join("");

  return `
    <div class="card">
      <div class="card-header">
        <h2>Manažer provozu – Posouzení nestandardních akcí</h2>
        <span class="status-pill pill-info">Standardní akce (~75 %) řeší systém automaticky</span>
      </div>
      <div class="card-body">
        ${items || '<div class="empty-state">Žádné nestandardní akce k posouzení. Manažer není zdržován rutinní kontrolou kalendáře.</div>'}
      </div>
    </div>
  `;
}

function bindManagerEvents() {
  document.querySelectorAll(".btn-mgr-approve").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.id;
      const deposit = document.querySelector(`.mgr-deposit[data-id="${id}"]`).value;
      const note = document.querySelector(`.mgr-note[data-id="${id}"]`).value.trim();
      managerDecision(id, true, deposit, note);
    });
  });

  document.querySelectorAll(".btn-mgr-reject").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.id;
      const note = document.querySelector(`.mgr-note[data-id="${id}"]`).value.trim();
      managerDecision(id, false, 0, note);
    });
  });

  bindTrackerButtons();
}

/* --- 4. HLAVNÍ LEDAŘ (TABLET IP65) --- */
function renderIcemanView() {
  const tasks = state.reservations.filter(r =>
    [STATUS.PREPARING, STATUS.READY_FOR_HANDOVER, STATUS.IN_PROGRESS, STATUS.WAITING_RETURN].includes(r.status)
  );

  const items = tasks.map(r => {
    let body = "";

    if (r.status === STATUS.PREPARING) {
      body = `
        <div class="box-highlight">
          <strong>Paralelní úkol po úhradě:</strong> Termín byl v ERP zablokován. Proveďte fyzickou přípravu haly a ledu.
          <div class="btn-group">
            <button class="btn btn-primary btn-lg btn-ice-prep" data-id="${r.id}">🧊 Potvrdit fyzickou přípravu haly</button>
          </div>
        </div>
      `;
    } else if (r.status === STATUS.READY_FOR_HANDOVER) {
      body = `
        <div class="box-highlight">
          <strong>Hala připravena:</strong> Zkontrolujte totožnost nájemce a předejte halu (platba je již ověřena v ERP – žádné potvrzení z mobilu!).
          <div class="btn-group">
            <button class="btn btn-success btn-lg btn-ice-handover" data-id="${r.id}">🔑 Předat halu nájemci (založit digitální protokol)</button>
          </div>
        </div>
      `;
    } else if (r.status === STATUS.IN_PROGRESS) {
      body = `
        <div class="box-highlight">
          <strong>Pronájem probíhá</strong> (předáno v ${r.protocol.handoverAt}). Čeká se na konec pronajatého času.
          <div class="btn-group">
            <button class="btn btn-warning btn-lg btn-ice-end" data-id="${r.id}">⏱️ Konec pronajatého času (převzít halu)</button>
          </div>
        </div>
      `;
    } else if (r.status === STATUS.WAITING_RETURN) {
      body = `
        <div class="box-highlight">
          <strong>📱 Digitální předávací protokol – Kontrola stavu majetku v tabletu</strong>
          <div class="checklist-grid">
            <label class="check-option"><input type="checkbox" class="chk-ice" data-id="${r.id}" checked /> Ledová plocha v pořádku</label>
            <label class="check-option"><input type="checkbox" class="chk-boards" data-id="${r.id}" checked /> Mantinely a plexi v pořádku</label>
            <label class="check-option"><input type="checkbox" class="chk-locker" data-id="${r.id}" checked /> Šatny a sociální zázemí OK</label>
            <label class="check-option"><input type="checkbox" class="chk-audio" data-id="${r.id}" checked /> Osvětlení a ozvučení OK</label>
          </div>
          <div style="margin-top:10px;">
            <label class="field-label">Výsledek kontroly (Brána: Byly zjištěny škody?)</label>
            <select class="input ice-damage-select" data-id="${r.id}">
              <option value="no">NE – Bez škod (automatické vrácení kauce v ERP)</option>
              <option value="yes">ANO – Zjištěny škody (předat Klubovému účetnímu)</option>
            </select>
          </div>
          <div class="damage-fields" id="dmg-fields-${r.id}" style="display:none;margin-top:10px;">
            <label class="field-label">Popis poškození *</label>
            <textarea class="input ice-dmg-desc" data-id="${r.id}" rows="2" placeholder="např. Prasklé plexi mantinelu u trestné lavice"></textarea>
            <div style="margin-top:8px;">
              <label class="field-label">Fotodokumentace z tabletu</label>
              <input type="file" accept="image/*" class="input ice-dmg-file" data-id="${r.id}" />
              <div class="btn-group" style="margin-top:6px;">
                <button type="button" class="btn btn-outline btn-sample-photo" data-id="${r.id}">📷 Přiložit ukázkové foto škody</button>
              </div>
              <img id="preview-${r.id}" class="photo-preview" style="display:none;" alt="Náhled škody" />
            </div>
          </div>
          <div class="btn-group">
            <button class="btn btn-primary btn-lg btn-ice-submit" data-id="${r.id}">💾 Uložit digitální protokol do ERP</button>
          </div>
        </div>
      `;
    }

    return `
      <div class="res-item">
        <div class="res-item-top">
          <div>
            <span class="res-title">${r.id}: ${escapeHtml(r.eventName)}</span>
            <span class="status-pill ${STATUS_META[r.status].pill}" style="margin-left:8px;">${STATUS_META[r.status].label}</span>
          </div>
          <button class="btn btn-outline btn-select-track" data-id="${r.id}">Sledovat BPMN</button>
        </div>
        <div class="res-meta">
          <span>👤 ${escapeHtml(r.clientName)}</span>
          <span>📅 ${r.date} (${r.timeSlot})</span>
          <span>📝 ${escapeHtml(r.notes || "Bez spec. požadavků")}</span>
        </div>
        ${body}
      </div>
    `;
  }).join("");

  return `
    <div class="card tablet-frame">
      <div class="card-header">
        <h2>Hlavní ledař – Odolné tabletové rozhraní</h2>
        <span class="tablet-badge">TABLET IP65 • REŽIM V RUKAVICÍCH</span>
      </div>
      <div class="card-body">
        ${items || '<div class="empty-state">Žádné uhrazené akce k přípravě ani předání.</div>'}
      </div>
    </div>
  `;
}

function bindIcemanEvents() {
  const uploadedPhotos = {};

  document.querySelectorAll(".btn-ice-prep").forEach(btn => {
    btn.addEventListener("click", () => completePreparation(btn.dataset.id));
  });

  document.querySelectorAll(".btn-ice-handover").forEach(btn => {
    btn.addEventListener("click", () => handoverHall(btn.dataset.id));
  });

  document.querySelectorAll(".btn-ice-end").forEach(btn => {
    btn.addEventListener("click", () => endRentalTime(btn.dataset.id));
  });

  document.querySelectorAll(".ice-damage-select").forEach(sel => {
    sel.addEventListener("change", () => {
      const id = sel.dataset.id;
      const box = document.getElementById(`dmg-fields-${id}`);
      box.style.display = sel.value === "yes" ? "block" : "none";
    });
  });

  document.querySelectorAll(".ice-dmg-file").forEach(input => {
    input.addEventListener("change", e => {
      const id = input.dataset.id;
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        uploadedPhotos[id] = ev.target.result;
        const img = document.getElementById(`preview-${id}`);
        img.src = ev.target.result;
        img.style.display = "block";
      };
      reader.readAsDataURL(file);
    });
  });

  document.querySelectorAll(".btn-sample-photo").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.id;
      const sample = generateSampleDamagePhoto();
      uploadedPhotos[id] = sample;
      const img = document.getElementById(`preview-${id}`);
      img.src = sample;
      img.style.display = "block";
      const desc = document.querySelector(`.ice-dmg-desc[data-id="${id}"]`);
      if (desc && !desc.value) desc.value = "Prasklé plexi mantinelu v rohu kluziště.";
    });
  });

  document.querySelectorAll(".btn-ice-submit").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.id;
      const hasDamages = document.querySelector(`.ice-damage-select[data-id="${id}"]`).value === "yes";
      const checklist = {
        ice: document.querySelector(`.chk-ice[data-id="${id}"]`).checked,
        boards: document.querySelector(`.chk-boards[data-id="${id}"]`).checked,
        lockerRooms: document.querySelector(`.chk-locker[data-id="${id}"]`).checked,
        audio: document.querySelector(`.chk-audio[data-id="${id}"]`).checked
      };
      const damageDesc = hasDamages ? document.querySelector(`.ice-dmg-desc[data-id="${id}"]`).value.trim() : "";
      if (hasDamages && !damageDesc) {
        showToast("Uveďte prosím popis zjištěné škody.");
        return;
      }
      const damagePhoto = hasDamages ? (uploadedPhotos[id] || generateSampleDamagePhoto()) : null;
      submitTabletInspection(id, { checklist, hasDamages, damageDesc, damagePhoto });
    });
  });

  bindTrackerButtons();
}

/* --- 5. KLUBOVÝ ÚČETNÍ --- */
function renderAccountantView() {
  const pending = state.reservations.filter(r => r.status === STATUS.WAITING_ACCOUNTANT);

  const items = pending.map(r => `
    <div class="res-item">
      <div class="res-item-top">
        <div>
          <span class="res-title">${r.id}: ${escapeHtml(r.eventName)}</span>
          <span class="status-pill pill-warning" style="margin-left:8px;">Škodní událost z tabletu</span>
        </div>
        <button class="btn btn-outline btn-select-track" data-id="${r.id}">Sledovat BPMN</button>
      </div>
      <div class="res-meta">
        <span>👤 ${escapeHtml(r.clientName)}</span>
        <span>📅 ${r.date} (${r.timeSlot})</span>
        <span>💰 Složená kauce: <strong>${formatCZK(r.depositAmount)}</strong></span>
      </div>
      <div class="box-highlight">
        <strong>📱 Digitální předávací protokol (Hlavní ledař, vráceno ${r.protocol.returnAt}):</strong><br/>
        Popis škody: <strong style="color:#dc2626;">${escapeHtml(r.protocol.damageDesc)}</strong>
        ${r.protocol.damagePhoto ? `<img src="${r.protocol.damagePhoto}" class="photo-preview" alt="Fotodokumentace škody" />` : ""}
      </div>
      <div class="form-grid" style="margin-top:12px;">
        <div>
          <label class="field-label">Vyměřená srážka z kauce (Kč) *</label>
          <input type="number" class="input acc-deduction" data-id="${r.id}" value="${Math.min(5000, r.depositAmount)}" min="0" step="500" />
        </div>
        <div>
          <label class="field-label">Odůvodnění pro elektronickou fakturu</label>
          <input type="text" class="input acc-note" data-id="${r.id}" value="Úhrada opravy dle fotodokumentace" />
        </div>
      </div>
      <div class="btn-group">
        <button class="btn btn-primary btn-acc-submit" data-id="${r.id}">🧾 Vyměřit srážku a odeslat konečné vyúčtování</button>
      </div>
    </div>
  `).join("");

  return `
    <div class="card">
      <div class="card-header">
        <h2>Klubový účetní – Vyměření srážky z kauce</h2>
        <span class="status-pill pill-success">Bezškodové akce (~90 %) vyúčtuje ERP automaticky</span>
      </div>
      <div class="card-body">
        ${items || '<div class="empty-state">Žádné škodní události ke zpracování. Bezškodové akce byly vyúčtovány automaticky v ERP.</div>'}
      </div>
    </div>
  `;
}

function bindAccountantEvents() {
  document.querySelectorAll(".btn-acc-submit").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.id;
      const ded = document.querySelector(`.acc-deduction[data-id="${id}"]`).value;
      const note = document.querySelector(`.acc-note[data-id="${id}"]`).value.trim();
      finalizeAccountantDeduction(id, ded, note);
    });
  });

  bindTrackerButtons();
}

/* --- PRAVÝ PANEL: BPMN TRACKER & AUDIT LOG --- */
function bindTrackerButtons() {
  document.querySelectorAll(".btn-select-track").forEach(btn => {
    btn.addEventListener("click", () => {
      state.selectedReservationId = btn.dataset.id;
      saveState();
      renderTracker();
    });
  });
}

function renderTracker() {
  const select = document.getElementById("tracker-select");
  const container = document.getElementById("bpmn-tracker");

  select.innerHTML = state.reservations
    .map(r => `<option value="${r.id}" ${r.id === state.selectedReservationId ? "selected" : ""}>${r.id} – ${escapeHtml(r.eventName)}</option>`)
    .join("");

  const res = state.reservations.find(r => r.id === state.selectedReservationId) || state.reservations[0];
  if (!res) {
    container.innerHTML = '<div class="empty-state">Žádná rezervace k zobrazení.</div>';
    return;
  }

  const steps = buildBpmnSteps(res);
  container.innerHTML = steps.map((s, idx) => `
    <div class="tracker-step ${s.state}">
      <span class="step-icon">${s.state === "done" ? "✓" : s.state === "rejected" ? "✕" : idx + 1}</span>
      <div>
        <div>${s.title}</div>
        <span class="step-lane">${s.lane}</span>
      </div>
    </div>
  `).join("");
}

function buildBpmnSteps(res) {
  const s = res.status;
  const steps = [
    { title: "Přijata online poptávka & Ověření v kalendáři ČSLH", lane: "Rezervační a ERP systém", state: "done" }
  ];

  if (s === STATUS.REJECTED_BUSY) {
    steps.push({ title: "Odeslat zamítnutí poptávky (kolize termínu)", lane: "Rezervační a ERP systém", state: "rejected" });
    return steps;
  }

  if (res.eventType === "nonstandard") {
    if (s === STATUS.WAITING_MANAGER) {
      steps.push({ title: "Posoudit nestandardní akci a určit kauci", lane: "Manažer provozu", state: "current" });
      return steps;
    }
    if (s === STATUS.REJECTED_MANAGER) {
      steps.push({ title: "Posoudit nestandardní akci → Zamítnuto", lane: "Manažer provozu", state: "rejected" });
      return steps;
    }
    steps.push({ title: `Posoudit nestandardní akci (kauce ${formatCZK(res.depositAmount)})`, lane: "Manažer provozu", state: "done" });
  } else {
    steps.push({ title: "Triáž: Standardní akce (automatický průchod)", lane: "Rezervační a ERP systém", state: "done" });
  }

  if (s === STATUS.WAITING_PAYMENT) {
    steps.push({ title: "Vygenerována smlouva • Čekání na platbu (24h limit)", lane: "Rezervační a ERP systém", state: "current" });
    return steps;
  }
  if (s === STATUS.CANCELLED_TIMEOUT) {
    steps.push({ title: "Uplynulo 24 h bez platby → Termín uvolněn", lane: "Rezervační a ERP systém", state: "rejected" });
    return steps;
  }

  steps.push({ title: "Přijata online platba a e-podpis", lane: "Rezervační a ERP systém", state: "done" });
  steps.push({
    title: "Paralelně: Zablokovat termín + Fyzicky připravit halu",
    lane: "ERP systém & Hlavní ledař",
    state: s === STATUS.PREPARING ? "current" : "done"
  });

  if (s === STATUS.PREPARING) return steps;

  steps.push({
    title: "Předat halu nájemci (Digitální předávací protokol)",
    lane: "Hlavní ledař",
    state: s === STATUS.READY_FOR_HANDOVER ? "current" : "done"
  });
  if (s === STATUS.READY_FOR_HANDOVER) return steps;

  steps.push({
    title: "Probíhá pronájem → Konec pronajatého času",
    lane: "Hlavní ledař",
    state: s === STATUS.IN_PROGRESS ? "current" : "done"
  });
  if (s === STATUS.IN_PROGRESS) return steps;

  steps.push({
    title: "Převzít halu & Zaznamenat stav majetku v tabletu",
    lane: "Hlavní ledař (Tablet IP65)",
    state: s === STATUS.WAITING_RETURN ? "current" : "done"
  });
  if (s === STATUS.WAITING_RETURN) return steps;

  if (res.protocol && res.protocol.hasDamages) {
    steps.push({
      title: "Vyměřit srážku z kauce dle fotodokumentace",
      lane: "Klubový účetní",
      state: s === STATUS.WAITING_ACCOUNTANT ? "current" : "done"
    });
    if (s === STATUS.WAITING_ACCOUNTANT) return steps;
  } else {
    steps.push({
      title: "Bez škod → Automaticky uvolnit plnou kauci",
      lane: "Rezervační a ERP systém",
      state: "done"
    });
  }

  steps.push({
    title: "Vystavit a odeslat konečné vyúčtování (E-faktura)",
    lane: "Rezervační a ERP systém",
    state: "done"
  });

  return steps;
}

function renderAuditLog() {
  const container = document.getElementById("audit-log");
  container.innerHTML = state.logs
    .map(l => `<div class="log-entry"><span class="log-time">${l.time}</span>${escapeHtml(l.text)}</div>`)
    .join("");
}

/* ==========================================================================
   Globální události
   ========================================================================== */
document.querySelectorAll(".role-tab").forEach(btn => {
  btn.addEventListener("click", () => {
    state.activeRole = btn.dataset.role;
    saveState();
    renderAll();
  });
});

document.getElementById("tracker-select").addEventListener("change", e => {
  state.selectedReservationId = e.target.value;
  saveState();
  renderTracker();
});

document.getElementById("btn-reset-demo").addEventListener("click", () => {
  state = createInitialState();
  saveState();
  renderAll();
  showToast("Ukázková data byla obnovena.");
});

// První vykreslení
renderAll();
