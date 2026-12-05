// Landed-cost breakdown for EVERY category (Option B style).
// Loaded AFTER tiles-pricing.js. It (1) replaces window.calcPricing for all layouts,
// (2) adds the "Duty & Tax Breakdown" panel on each category's back page,
// (3) exposes costHeads()/costCells() so every table shows the same cost columns.
(function () {
    const SFT = 10.7639, PAYLOAD_KG = 26000;
    const num = v => { const x = parseFloat(v); return isNaN(x) ? 0 : x; };
    const dflt = (v, d) => (v === undefined || v === null || v === "" || isNaN(parseFloat(v))) ? d : parseFloat(v);

    const DUTY_DEFAULTS = {
        landing: 1, cd: 25, rd: 5, sd: 0, vat: 15, ait: 5, at: 7.5,
        transportUsd: 0.40,      // $/SFT (not used by Tiles, which has C&F / Transport / Store per model)
        freightPct: 6.5,         // % of FOB, used only when the model has no container capacity
        insPct: 0.5,             // marine insurance %
        taxMode: "customs_vat_tax_box",
        locked: false
    };
    window.dutyOf = function (cat) {
        if (!cat) return Object.assign({}, DUTY_DEFAULTS);
        if (!cat.duty) cat.duty = Object.assign({}, DUTY_DEFAULTS);
        for (const k in DUTY_DEFAULTS) if (cat.duty[k] === undefined) cat.duty[k] = DUTY_DEFAULTS[k];
        return cat.duty;
    };
    window.stackedTtiPct = function (d) {
        const cd = d.cd / 100, rd = d.rd / 100, sd = d.sd / 100, vat = d.vat / 100, ait = d.ait / 100, at = d.at / 100;
        const vb = 1 + cd + rd + sd;
        return (cd + rd + sd + vb * vat + ait + vb * at) * 100;
    };
    window.priceMethod = localStorage.getItem("greenzone_price_method") === "margin" ? "margin" : "markup";

    // Import column is also shown when the tax mode is "Import TAX Box"
    const origImportEnabled = window.importEnabled;
    window.importEnabled = function (cat) {
        if (cat && cat.duty && cat.duty.taxMode === "import_tax_box") return true;
        return origImportEnabled ? origImportEnabled(cat) : false;
    };

    // SFT that fit in one container (same rules as the main script)
    function containerSft(p, cat) {
        if (num(p.containerSqm) > 0) return num(p.containerSqm) * SFT;
        const lay = cat && cat.layout;
        if (lay === "commod") return num(p.qty) * num(p.wM) * num(p.lM) * SFT;
        if (lay === "pbc") return num(p.qty) * num(p.sqm) * SFT;
        if (lay === "tiles" && num(p.nwBox) > 0 && num(p.pcsBox) > 0 && num(p.sqm) > 0)
            return Math.floor(PAYLOAD_KG / num(p.nwBox)) * num(p.pcsBox) * num(p.sqm) * SFT;
        return 0;
    }

    // Default-layout categories (e.g. Wild Nature Stone Composite): the supplier price is EXW USD / PC,
    // so EXW USD / SQM is always derived from it:  USD/SQM = USD per PC ÷ (1 PCS SQM)
    window.syncPcPrice = function (p, cat) {
        if (!p || !cat || cat.layout) return;
        const pc = num(p.pricePc), sq = num(p.sqm);
        if (pc > 0 && sq > 0) p.priceSqm = pc / sq;
    };
    window.syncModalPrice = function () {
        const pc = parseFloat((document.getElementById("pPricePc") || {}).value), sq = parseFloat((document.getElementById("pSqm") || {}).value);
        const out = document.getElementById("pPriceSqm");
        if (out && pc > 0 && sq > 0) out.value = (pc / sq).toFixed(4);
    };

    window.calcPricing = function (p, cat) {
        window.syncPcPrice(p, cat);
        const d = window.dutyOf(cat);
        const pM = num(window.profitMargin), cM = num(window.commissionMargin), rate = num(window.usdRate) || 124;
        const isTiles = cat && cat.layout === "tiles";
        const fob = num(p.priceSqm) / SFT;

        const cs = containerSft(p, cat);
        const byContainer = cs > 0;
        const freight = byContainer ? dflt(p.freightCost, 1100) / cs : fob * d.freightPct / 100;
        const insPct = isTiles ? dflt(p.insPct, d.insPct) : d.insPct;
        const ins = byContainer ? (fob + freight) * insPct / 100 : fob * insPct / 100;
        const cif = fob + freight + ins;
        const av = cif * (1 + d.landing / 100);                 // assessable value = CIF + landing charge

        let customsPct;
        if (d.taxMode === "stacked_tti") customsPct = window.stackedTtiPct(d);
        else if (d.taxMode === "import_tax_box") customsPct = 0;
        else customsPct = window.effCustomsRate(p, cat);
        const customs = av * customsPct / 100;
        const importTax = window.importEnabled(cat) ? av * window.effImportRate(p, cat) / 100 : 0;

        let cnf = 0, trans = 0, store = 0, bank = 0, transport;
        if (isTiles) {
            cnf = dflt(p.cnfSft, 5.81) / rate; trans = dflt(p.transSft, 3.23) / rate; store = dflt(p.storeSft, 3.87) / rate;
            bank = fob * dflt(p.bankPct, 1.5) / 100;
            transport = cnf + trans + store + bank;
        } else transport = d.transportUsd;

        const base = cif + customs + importTax + transport;      // landed cost per SFT
        let final, profit, commission;
        if (window.priceMethod === "margin") {                   // Option B: Selling = Landed / (1 - Profit% - Comm%)
            final = base / Math.max(0.05, 1 - (pM + cM) / 100);
            profit = final * pM / 100; commission = final * cM / 100;
        } else {                                                 // original site method: markup on landed cost
            profit = base * pM / 100; commission = base * cM / 100; final = base + profit + commission;
        }
        return {
            fobSft: fob, freightSft: freight, ins, cif, customsSft: customs, importTaxSft: importTax,
            cnf, trans, store, bank, transport, base, profit, commission, final, byContainer
        };
    };

    // ---------- shared table columns (all non-Tiles layouts) ----------
    window.costHeads = function (cat) {
        const imp = window.importEnabled(cat);
        const th = (t, x = "") => `<th class="py-3 px-2 text-center align-middle min-w-[80px] ${x}">${t}</th>`;
        return `${th("FOB<br>/ SFT")}${th("FREIGHT<br>/ SFT")}${th("INSURANCE<br>/ SFT")}${th("CIF<br>/ SFT", "text-sky-300")}
            ${th("CUSTOMS, VAT,<br>TAX / SFT")}${imp ? th("IMPORT TAX<br>/ SFT") : ""}${th("TRANSPORT<br>/ SFT")}
            ${th("LANDED COST<br>/ SFT", "text-sky-300 font-black")}
            <th class="py-3 px-2 text-center align-middle min-w-[80px] text-amber-300 font-black bg-amber-950/40">PROFIT<br>/ SFT</th>
            <th class="py-3 px-2 text-center align-middle min-w-[80px] text-indigo-300 font-black bg-indigo-950/40">COMMISSION<br>/ SFT</th>
            <th class="py-3 px-2 text-center align-middle min-w-[105px] text-emerald-300 font-black bg-emerald-950/50">PRODUCT PRICE<br>/ SFT (BDT)</th>`;
    };
    window.costCells = function (c, cat, p) {
        const imp = window.importEnabled(cat), R = num(window.usdRate) || 124;
        const sub = t => `<span class="block text-[10px] text-slate-500 font-semibold">${t}</span>`;
        const m = (usd, note = "", cls = "text-slate-800") =>
            `<td class="py-2.5 px-2 text-center align-middle font-mono"><span class="block ${cls} font-bold text-xs">${(usd * R).toFixed(2)}</span>${sub("$" + usd.toFixed(3))}${note ? sub(note) : ""}</td>`;
        const frNote = c.byContainer ? "$" + dflt(p.freightCost, 1100).toFixed(0) + " / container" : window.dutyOf(cat).freightPct + "% of FOB";
        return `${m(c.fobSft)}${m(c.freightSft, frNote)}${m(c.ins)}${m(c.cif)}${m(c.customsSft)}${imp ? m(c.importTaxSft) : ""}${m(c.transport)}${m(c.base)}
            <td class="py-2.5 px-2 text-center align-middle font-mono bg-amber-50/70"><span class="block text-amber-900 font-bold text-xs">${(c.profit * R).toFixed(2)}</span>${sub("$" + c.profit.toFixed(3))}</td>
            <td class="py-2.5 px-2 text-center align-middle font-mono bg-indigo-50/70"><span class="block text-indigo-900 font-bold text-xs">${(c.commission * R).toFixed(2)}</span>${sub("$" + c.commission.toFixed(3))}</td>
            <td class="py-2.5 px-2 text-center align-middle font-mono bg-emerald-100/80 border-l border-r border-emerald-200"><span class="block text-emerald-950 font-black text-sm">${(c.final * R).toFixed(2)}</span>${sub("$" + c.final.toFixed(3))}</td>`;
    };

    // ---------- Duty & Tax Breakdown panel (back page, every category) ----------
    const activeCat = () => (window.categoryData || []).find(c => c.id === window.activeCategoryId);
    const FIELDS = [
        ["landing", "Landing Charge (%)"], ["cd", "Customs Duty — CD (%)"], ["rd", "Regulatory Duty — RD (%)"],
        ["sd", "Supp. Duty — SD (%)"], ["vat", "VAT (%)"], ["ait", "AIT (%)"], ["at", "Advance Tax — AT (%)"],
        ["transportUsd", "Transport ($/SFT)"], ["freightPct", "Freight (% of FOB)*"], ["insPct", "Insurance (%)"]
    ];
    const inCls = "w-full bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-bold text-slate-900 disabled:opacity-60 disabled:cursor-not-allowed";

    function ensurePanel() {
        let el = document.getElementById("dutyPanel");
        if (el) return el;
        const card = document.querySelector("#backDetailSubView .print-card");
        if (!card) return null;
        el = document.createElement("div");
        el.id = "dutyPanel";
        el.className = "no-print bg-white border border-slate-200 rounded-3xl shadow-md p-4 sm:p-5";
        card.parentElement.insertBefore(el, card);
        return el;
    }

    window.renderDutyPanel = function () {
        const cat = activeCat(), el = ensurePanel();
        if (!cat || !el) return;
        const d = window.dutyOf(cat), isTiles = cat.layout === "tiles", L = d.locked;
        const field = ([k, label]) => {
            const off = L || (isTiles && k === "transportUsd");
            return `<div><label class="block text-[10px] font-extrabold text-slate-500 uppercase tracking-wide mb-1">${label}</label>
                <input type="number" step="0.01" min="0" data-duty="${k}" value="${d[k]}" ${off ? "disabled" : ""} oninput="updateDuty('${k}', this.value)" class="${inCls}"></div>`;
        };
        const opt = (v, t) => `<option value="${v}" ${d.taxMode === v ? "selected" : ""}>${t}</option>`;
        el.innerHTML = `
            <div class="flex flex-wrap items-center justify-between gap-3 mb-3">
                <h3 class="text-sm font-black text-slate-900"><i class="fa-solid fa-scale-balanced text-sky-600 mr-1.5"></i>Customs Duty, VAT &amp; Tax Breakdown — ${escapeHtmlSafe(cat.name)}</h3>
                <div class="flex flex-wrap items-center gap-2">
                    <span class="px-3 py-1 rounded-full text-[11px] font-extrabold border ${L ? "bg-amber-50 text-amber-800 border-amber-300" : "bg-emerald-50 text-emerald-800 border-emerald-300"}">${L ? "Locked (Read-Only)" : "Unlocked (Editable)"}</span>
                    <button onclick="resetDuty()" ${L ? "disabled" : ""} class="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-[11px] font-bold text-slate-700 hover:border-sky-500 disabled:opacity-50">Reset Reference (64.25% TTI)</button>
                    <button onclick="toggleDutyLock()" class="px-3 py-1.5 rounded-xl text-[11px] font-extrabold text-white ${L ? "bg-emerald-600" : "bg-amber-600"}"><i class="fa-solid ${L ? "fa-lock-open" : "fa-lock"} mr-1"></i>${L ? "Unlock Inputs" : "Lock Inputs"}</button>
                </div>
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-10 gap-2.5">${FIELDS.map(field).join("")}</div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-2.5">
                <div><label class="block text-[10px] font-extrabold text-slate-500 uppercase tracking-wide mb-1">Tax Mode</label>
                    <select ${L ? "disabled" : ""} onchange="updateDuty('taxMode', this.value, true)" class="${inCls}">
                        ${opt("customs_vat_tax_box", "Customs VAT &amp; TAX Box (%)")}${opt("stacked_tti", "Stacked TTI (CD/RD/SD/VAT/AIT/AT)")}${opt("import_tax_box", "Import TAX Box (%)")}
                    </select></div>
                <div><label class="block text-[10px] font-extrabold text-slate-500 uppercase tracking-wide mb-1">Price Method (all categories)</label>
                    <select ${L ? "disabled" : ""} onchange="setPriceMethod(this.value)" class="${inCls}">
                        <option value="markup" ${window.priceMethod === "markup" ? "selected" : ""}>Markup — Landed × (1 + Profit% + Comm%)</option>
                        <option value="margin" ${window.priceMethod === "margin" ? "selected" : ""}>Option B — Landed ÷ (1 − Profit% − Comm%)</option>
                    </select></div>
            </div>
            <div id="dutyKpis" class="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mt-3"></div>
            <p class="text-[10px] text-slate-400 font-semibold mt-2">* Freight % applies only to models without container capacity; container-based freight ($/20GP ÷ SFT per container) is used where available. ${isTiles ? "Tiles use their own C&amp;F / Transport / Store / Bank per model." : ""}</p>`;
        window.updateDutyKpis();
    };
    function escapeHtmlSafe(s) { return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

    window.updateDutyKpis = function () {
        const cat = activeCat(), el = document.getElementById("dutyKpis");
        if (!cat || !el) return;
        const d = window.dutyOf(cat), R = num(window.usdRate) || 124;
        const stacked = window.stackedTtiPct(d);
        const first = (cat.products || [])[0] || {};
        let active = stacked;
        if (d.taxMode === "customs_vat_tax_box") active = window.effCustomsRate(first, cat);
        if (d.taxMode === "import_tax_box") active = window.effImportRate(first, cat);
        const pm = num(window.profitMargin), cm = num(window.commissionMargin);
        const margin = window.priceMethod === "margin";
        const k = (l, v) => `<div class="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"><div class="text-[10px] font-bold text-slate-500">${l}</div><div class="text-base font-black text-sky-800">${v}</div></div>`;
        el.innerHTML = k("Computed Stacked TTI (%)", stacked.toFixed(2) + "%") + k("Active Tax Rate Used (%)", active.toFixed(2) + "%") +
            k("Transport Rate (BDT / SFT)", cat.layout === "tiles" ? "per model" : "৳" + (d.transportUsd * R).toFixed(2)) +
            k(margin ? "Price Divisor (1 − Profit% − Comm%)" : "Markup Multiplier (1 + Profit% + Comm%)",
              margin ? Math.max(0.05, 1 - (pm + cm) / 100).toFixed(2) : (1 + (pm + cm) / 100).toFixed(2));
    };

    function refresh() { if (window.saveDataToStorage) window.saveDataToStorage(); window.updateDutyKpis(); window.renderBackDetailTable(); }
    window.updateDuty = function (key, raw, rerender) {
        const cat = activeCat(); if (!cat) return;
        const d = window.dutyOf(cat); if (d.locked) return;
        if (key === "taxMode") d.taxMode = raw;
        else { const v = parseFloat(raw); if (isNaN(v) || v < 0) return; d[key] = v; }
        refresh();
        if (rerender) window.renderDutyPanel();
    };
    window.resetDuty = function () {
        const cat = activeCat(); if (!cat) return;
        const d = window.dutyOf(cat); if (d.locked) return;
        const keep = d.locked; cat.duty = Object.assign({}, DUTY_DEFAULTS, { locked: keep });
        refresh(); window.renderDutyPanel();
    };
    window.toggleDutyLock = function () {
        const cat = activeCat(); if (!cat) return;
        const d = window.dutyOf(cat); d.locked = !d.locked;
        if (window.saveDataToStorage) window.saveDataToStorage();
        window.renderDutyPanel();
    };
    window.setPriceMethod = function (v) {
        window.priceMethod = v === "margin" ? "margin" : "markup";
        localStorage.setItem("greenzone_price_method", window.priceMethod);
        window.updateDutyKpis(); window.renderBackDetailTable();
    };

    // draw the panel whenever a category's back page is opened
    const origInit = window.initRateAndProfitUI;
    window.initRateAndProfitUI = function () {
        if (origInit) origInit.apply(this, arguments);
        window.renderDutyPanel();
    };
    // keep the KPI strip in sync when the top-box rates change
    ["updateCustomsRate", "updateImportRate", "updateProfitMargin", "updateCommissionMargin", "updateUsdRate", "toggleImportTax"].forEach(fn => {
        const o = window[fn]; if (!o) return;
        window[fn] = function () { const r = o.apply(this, arguments); window.updateDutyKpis(); return r; };
    });
    if (window.activeView === "back" && window.activeBackSubView === "detail") { window.renderDutyPanel(); window.renderBackDetailTable(); }
})();
