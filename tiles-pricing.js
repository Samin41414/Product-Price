// Tiles pricing (import costing). Loaded AFTER the main script, so it replaces only the Tiles functions.
// The top segment (1 USD = BDT, Profit, Commission, Customs VAT & TAX, Import TAX, Add Model) is untouched.
const SFT = 10.7639, PAYLOAD_KG = 26000;
const num = v => { const x = parseFloat(v); return isNaN(x) ? 0 : x; };
const origCalc = window.calcPricing;

// "600*1200mm" -> 0.72 m2
function sizeToSqm(desc) {
    const m = String(desc || "").match(/(\d+(?:\.\d+)?)\s*[*xX×]\s*(\d+(?:\.\d+)?)/);
    return m ? (parseFloat(m[1]) * parseFloat(m[2])) / 1e6 : 0;
}
function sqmOf(p) { return num(p.sqm) || sizeToSqm(p.desc || p.model); }
function fobPcOf(p) { return p.fobPc !== undefined && p.fobPc !== "" ? num(p.fobPc) : num(p.priceSqm) * sqmOf(p); }
// Order qty: typed qty, else a full 20GP load worked out from the box weight
function qtyOf(p) {
    if (num(p.qty) > 0) return num(p.qty);
    if (num(p.nwBox) > 0 && num(p.pcsBox) > 0) return Math.floor(PAYLOAD_KG / num(p.nwBox)) * num(p.pcsBox);
    return 0;
}
const dflt = (v, d) => (v === undefined || v === null || v === "" || isNaN(parseFloat(v))) ? d : parseFloat(v);

window.calcPricing = function (p, cat) {
    if (!cat || cat.layout !== "tiles") return origCalc(p, cat);
    const pM = num(window.profitMargin), cM = num(window.commissionMargin), rate = num(window.usdRate) || 124;
    const sqm = sqmOf(p), qty = qtyOf(p), fobPc = fobPcOf(p);
    const totalSft = qty * sqm * SFT;
    if (!(totalSft > 0)) return origCalc(p, cat);

    const fob = fobPc * qty;                                   // total FOB (USD)
    const freight = dflt(p.freightCost, 1100);                 // USD: per 20GP, or whole order when qty is typed
    const ins = (fob + freight) * dflt(p.insPct, 0.5) / 100;   // marine insurance
    const cif = fob + freight + ins;
    const av = cif * 1.01;                                     // assessable value = CIF + 1% landing charge
    const customs = av * (window.effCustomsRate(p, cat) / 100);          // CD + RD + VAT + AIT + AT (top segment %)
    const importTax = window.importEnabled(cat) ? av * (window.effImportRate(p, cat) / 100) : 0;
    const localBdt = dflt(p.cnfBdt, 45000) + dflt(p.transBdt, 25000) + dflt(p.storeBdt, 30000);
    const bank = fob * dflt(p.bankPct, 1.5) / 100;             // LC / TT / inspection
    const local = localBdt / rate + bank;

    const per = x => x / totalSft;
    const base = per(cif + customs + importTax + local);
    const profit = base * pM / 100, commission = base * cM / 100;
    return {
        fobSft: per(fob), freightSft: per(freight + ins), customsSft: per(customs), importTaxSft: per(importTax),
        transport: per(local), base, profit, commission, final: base + profit + commission,
        qty, totalSft, totalSqm: qty * sqm
    };
};

// money cell: BDT big, USD small
const money = (usd, cls = "text-slate-900") =>
    `<div class="text-center"><div class="${cls} font-extrabold text-xs leading-snug">${(usd * window.usdRate).toFixed(2)}</div>` +
    `<div class="text-[10px] text-slate-500 font-mono font-bold">$${usd.toFixed(3)}</div></div>`;

window.renderTilesBackTable = function (cat, isPdf) {
    const tbody = document.getElementById("backDetailTableBody"), thead = document.getElementById("backTableHead");
    const imp = window.importEnabled(cat);
    const th = (t, x = "") => `<th class="py-3 px-2 text-center align-middle ${x}">${t}</th>`;
    thead.innerHTML = `<tr>
        ${th("NO.", "w-8")}<th class="py-3 px-3 text-left align-middle min-w-[130px]">PRODUCT NAME</th>
        ${th("COLOR")}${th("THICKNESS (MM)")}${th("SIZE (MM)")}${th("M²/PCS")}${th("NW/PCS (KG)")}
        ${th("ORDER QTY<br>(PCS)", "min-w-[80px]")}${th("TOTAL SFT", "min-w-[75px]")}${th("FOB / PC<br>(USD)", "min-w-[80px]")}
        ${th("FOB / SFT<br>(BDT)", "min-w-[85px]")}${th("FREIGHT + INS.<br>/ SFT", "min-w-[90px]")}
        ${th("CUSTOMS, VAT, TAX<br>/ SFT", "min-w-[100px]")}${imp ? th("IMPORT TAX<br>/ SFT", "min-w-[90px]") : ""}
        ${th("C&F, TRANSPORT,<br>STORE, BANK / SFT", "min-w-[110px]")}${th("BASE / SFT<br>(BDT)", "min-w-[90px]")}
        ${th("PROFIT", "min-w-[85px] text-amber-300 font-black bg-amber-950/40")}
        ${th("COMMISSION", "min-w-[85px] text-indigo-300 font-black bg-indigo-950/40")}
        ${th("PRODUCT PRICE<br>/ SFT (BDT)", "min-w-[110px] text-emerald-300 font-black bg-emerald-950/50")}
        ${!isPdf ? '<th class="py-3 px-2 text-center align-middle no-print w-20">Actions</th>' : ""}</tr>`;
    if (!cat.products || !cat.products.length) {
        tbody.innerHTML = `<tr><td colspan="22" class="p-8 text-center text-slate-400 font-medium">No models added in this category yet.</td></tr>`;
        return;
    }
    const q = (document.getElementById("backDetailSearchInput")?.value || "").toLowerCase();
    const tdc = "py-2.5 px-2 text-center align-middle font-mono text-slate-600";
    const groups = window.groupTiles(cat.products, p => isPdf || !q || String(p.model).toLowerCase().includes(q) || String(p.name).toLowerCase().includes(q));
    groups.forEach(g => {
        const n = g.rows.length;
        g.rows.forEach(({ p, idx }, ri) => {
            const cr = window.calcPricing(p, cat);
            p.priceSqm = sqmOf(p) > 0 ? fobPcOf(p) / sqmOf(p) : p.priceSqm;   // keeps the Front Page in sync
            const tr = document.createElement("tr");
            tr.className = "hover:bg-slate-50 transition border-b border-slate-100" + (ri === 0 ? " border-t-2 border-t-slate-300" : "");
            const grp = ri === 0 ? `
                <td rowspan="${n}" class="${tdc} bg-white">${p.no ?? ""}</td>
                <td rowspan="${n}" class="py-2.5 px-3 text-left align-middle font-bold text-slate-900 bg-white">${p.name}</td>
                <td rowspan="${n}" class="${tdc} bg-white">${p.color || ""}</td>
                <td rowspan="${n}" class="${tdc} bg-white">${p.thickness || ""}</td>` : "";
            tr.innerHTML = `${grp}
                <td class="py-2.5 px-2 text-center align-middle font-mono font-black text-sky-800"><span class="bg-sky-50 text-sky-900 px-2 py-0.5 rounded border border-sky-100">${p.desc || p.model}</span></td>
                <td class="${tdc}">${sqmOf(p).toFixed(2)}</td>
                <td class="${tdc}">${num(p.nwPcs) ? num(p.nwPcs).toFixed(2) : "-"}</td>
                <td class="${tdc}">${Math.round(cr.qty || qtyOf(p))}${num(p.qty) > 0 ? "" : '<span class="block text-[10px] text-slate-400">full 20GP</span>'}</td>
                <td class="${tdc}">${Math.round(cr.totalSft || 0).toLocaleString()}</td>
                <td class="${tdc} font-bold text-slate-800">$${fobPcOf(p).toFixed(3)}</td>
                <td class="py-2.5 px-2 align-middle bg-sky-50/30">${money(cr.fobSft)}</td>
                <td class="py-2.5 px-2 align-middle">${money(cr.freightSft)}</td>
                <td class="py-2.5 px-2 align-middle">${money(cr.customsSft)}<div class="text-center text-[10px] text-slate-500 font-semibold">${window.effCustomsRate(p, cat).toFixed(2)}%</div></td>
                ${imp ? `<td class="py-2.5 px-2 align-middle">${money(cr.importTaxSft)}<div class="text-center text-[10px] text-slate-500 font-semibold">${window.effImportRate(p, cat).toFixed(2)}%</div></td>` : ""}
                <td class="py-2.5 px-2 align-middle">${money(cr.transport)}</td>
                <td class="py-2.5 px-2 align-middle">${money(cr.base)}</td>
                <td class="py-2.5 px-2 align-middle bg-amber-50/70">${money(cr.profit, "text-amber-900")}</td>
                <td class="py-2.5 px-2 align-middle bg-indigo-50/70">${money(cr.commission, "text-indigo-900")}</td>
                <td class="py-2.5 px-2 align-middle bg-emerald-100/80 border-l border-r border-emerald-200">${money(cr.final, "text-emerald-950 font-black")}</td>
                ${!isPdf ? `<td class="py-2.5 px-2 text-center align-middle no-print"><div class="flex items-center justify-center gap-1">
                    <button onclick="editProductModal(${idx})" class="p-1.5 text-slate-400 hover:text-sky-700 transition" title="Edit"><i class="fa-solid fa-pen"></i></button>
                    <button onclick="deleteProduct(${idx})" class="p-1.5 text-slate-400 hover:text-rose-600 transition" title="Delete"><i class="fa-solid fa-trash"></i></button></div></td>` : ""}`;
            tbody.appendChild(tr);
        });
    });
};

window.openTilesModal = function (p) {
    const v = (k, d = "") => (p && p[k] !== undefined && p[k] !== null) ? p[k] : d;
    const cls = "w-full bg-slate-50 border border-slate-300 p-2.5 rounded-xl text-slate-900 font-medium";
    const f = (id, label, type, val, step, ph = "") => `<div><label class="block font-bold text-slate-800 mb-1">${label}</label><input type="${type}" ${step ? `step="${step}"` : ""} id="${id}" value="${val}" placeholder="${ph}" class="${cls}"></div>`;
    const fob = p ? +fobPcOf(p).toFixed(4) : "";
    document.getElementById("modalInputs").innerHTML = `
        <div class="grid grid-cols-3 gap-2.5">${f("tNo", "NO.", "number", v("no", ""))}<div class="col-span-2">${f("tName", "Product Name", "text", v("name", ""))}</div></div>
        <div class="grid grid-cols-3 gap-2.5">${f("tColor", "Color", "text", v("color", "As per catalogue"))}${f("tThick", "Thickness (mm)", "text", v("thickness", "3"))}${f("tDesc", "Size (mm)", "text", v("desc", "600*1200mm"))}</div>
        <div class="grid grid-cols-3 gap-2.5">${f("tM2Pcs", "m²/PCS (blank = from size)", "number", v("sqm", ""), "0.0001")}${f("tNwPcs", "NW/PCS (kg)", "number", v("nwPcs", ""), "0.001")}${f("tPcsBox", "PCS/BOX", "number", v("pcsBox", ""), "1")}</div>
        <div class="grid grid-cols-3 gap-2.5">${f("tNwBox", "NW/BOX (kg)", "number", v("nwBox", ""), "0.1")}${f("tFobPc", "FOB price / PC (USD)", "number", fob, "0.001")}${f("tQty", "Order Qty PCS (blank = full 20GP)", "number", v("qty", ""), "1")}</div>
        <div class="grid grid-cols-3 gap-2.5 pt-2 border-t border-slate-100">${f("pFreight", "Freight USD (per 20GP, or whole order if Qty typed)", "number", v("freightCost", 1100), "0.01")}${f("tIns", "Insurance %", "number", v("insPct", 0.5), "0.01")}${f("tBank", "Bank/LC/TT/Inspection % of FOB", "number", v("bankPct", 1.5), "0.01")}</div>
        <div class="grid grid-cols-3 gap-2.5">${f("tCnf", "C&F agent (BDT, whole order)", "number", v("cnfBdt", 45000), "1")}${f("tTrans", "Transport Ctg→Dhaka (BDT)", "number", v("transBdt", 25000), "1")}${f("tStore", "Store & handling (BDT)", "number", v("storeBdt", 30000), "1")}</div>
        <div class="grid grid-cols-3 gap-2.5">${f("pCustomTax", "Customs/VAT/Tax % (this model)", "number", v("customTaxRate", 64.25), "0.01")}</div>`;
    document.getElementById("modalOverlay").classList.remove("hidden");
};

window.readTilesForm = function () {
    const g = id => document.getElementById(id).value, n = id => parseFloat(g(id));
    const desc = g("tDesc").trim();
    const sqm = n("tM2Pcs") || sizeToSqm(desc), fobPc = n("tFobPc") || 0;
    const o = {
        no: parseInt(g("tNo")) || 0, name: g("tName").trim(), color: g("tColor").trim(), thickness: g("tThick").trim(),
        desc, model: desc, sqm, nwPcs: n("tNwPcs"), pcsBox: n("tPcsBox"), moq: n("tPcsBox"), nwBox: n("tNwBox"),
        nwM2: sqm > 0 ? +(n("tNwPcs") / sqm).toFixed(2) : 0,
        fobPc, priceSqm: sqm > 0 ? fobPc / sqm : 0, qty: n("tQty") || 0,
        w: 0, t: 0, l: 0, pricePc: fobPc,
        freightCost: dflt(g("pFreight"), 1100), insPct: dflt(g("tIns"), 0.5), bankPct: dflt(g("tBank"), 1.5),
        cnfBdt: dflt(g("tCnf"), 45000), transBdt: dflt(g("tTrans"), 25000), storeBdt: dflt(g("tStore"), 30000),
        customTaxRate: dflt(g("pCustomTax"), 64.25), transportCost: 0
    };
    return o;
};

if (window.renderCurrentView) { try { window.renderBackDetailTable && document.getElementById("backDetailSubView") && !document.getElementById("backDetailSubView").classList.contains("hidden") && window.renderBackDetailTable(); } catch (e) { } }
