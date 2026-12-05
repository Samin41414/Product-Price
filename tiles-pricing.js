// Tiles pricing: supplier gives FOB price per m2 -> everything is worked out per SFT.
// Loaded AFTER the main script, so it replaces only the Tiles functions. Top segment is untouched.
const SFT = 10.7639, PAYLOAD_KG = 26000;
const num = v => { const x = parseFloat(v); return isNaN(x) ? 0 : x; };
const dflt = (v, d) => (v === undefined || v === null || v === "" || isNaN(parseFloat(v))) ? d : parseFloat(v);
const origCalc = window.calcPricing;

// SFT that fit in one 20GP (from box weight, or typed "Container load m2")
function containerSft(p) {
    if (num(p.containerSqm) > 0) return num(p.containerSqm) * SFT;
    if (num(p.nwBox) > 0 && num(p.pcsBox) > 0 && num(p.sqm) > 0)
        return Math.floor(PAYLOAD_KG / num(p.nwBox)) * num(p.pcsBox) * num(p.sqm) * SFT;
    return 0;
}

window.calcPricing = function (p, cat) {
    if (!cat || cat.layout !== "tiles") return origCalc(p, cat);
    const pM = num(window.profitMargin), cM = num(window.commissionMargin), rate = num(window.usdRate) || 124;
    const fob = num(p.priceSqm) / SFT;                                   // supplier price per SFT (USD)
    const cs = containerSft(p);
    const freight = cs > 0 ? dflt(p.freightCost, 1100) / cs : 0;         // sea freight per SFT
    const ins = (fob + freight) * dflt(p.insPct, 0.5) / 100;             // marine insurance
    const cif = fob + freight + ins;
    const av = cif * 1.01;                                               // assessable value = CIF + 1% landing charge
    const customs = av * (window.effCustomsRate(p, cat) / 100);          // CD + RD + VAT + AIT + AT (top segment %)
    const importTax = window.importEnabled(cat) ? av * (window.effImportRate(p, cat) / 100) : 0;
    const cnf = dflt(p.cnfSft, 5.81) / rate, trans = dflt(p.transSft, 3.23) / rate, store = dflt(p.storeSft, 3.87) / rate;
    const bank = fob * dflt(p.bankPct, 1.5) / 100;                       // LC / TT / inspection
    const base = cif + customs + importTax + cnf + trans + store + bank; // landed cost per SFT
    const profit = base * pM / 100, commission = base * cM / 100;
    return {
        fobSft: fob, freightSft: freight, ins, cif, customsSft: customs, importTaxSft: importTax,
        cnf, trans, store, bank, transport: cnf + trans + store + bank,
        base, profit, commission, final: base + profit + commission
    };
};

window.renderTilesBackTable = function (cat, isPdf) {
    const tbody = document.getElementById("backDetailTableBody"), thead = document.getElementById("backTableHead");
    const imp = window.importEnabled(cat), R = () => window.usdRate;
    const th = (t, x = "") => `<th class="py-3 px-2 text-center align-middle ${x}">${t}</th>`;
    const cost = "min-w-[80px]";
    thead.innerHTML = `<tr>
        ${th("NO.", "w-8")}<th class="py-3 px-3 text-left align-middle min-w-[130px]">PRODUCT NAME</th>
        ${th("COLOR")}${th("THICK.<br>(MM)")}${th("SIZE (MM)")}${th("M²/PCS")}${th("NW/PCS<br>(KG)")}${th("PCS/BOX")}${th("NW/BOX<br>(KG)")}
        ${th("SUPPLIER PRICE<br>USD / M² (FOB)", "min-w-[95px]")}
        ${th("FOB<br>/ SFT", cost)}${th("SEA FREIGHT<br>/ SFT", cost)}${th("INSURANCE<br>/ SFT", cost)}${th("CIF<br>/ SFT", cost + " text-sky-300")}
        ${th("CUSTOMS, VAT,<br>TAX / SFT", cost)}${imp ? th("IMPORT TAX<br>/ SFT", cost) : ""}
        ${th("C&F AGENT<br>/ SFT", cost)}${th("TRANSPORT<br>/ SFT", cost)}${th("STORE & HANDL.<br>/ SFT", cost)}${th("BANK/LC/TT<br>/ SFT", cost)}
        ${th("LANDED COST<br>/ SFT", cost + " text-sky-300 font-black")}
        ${th("PROFIT<br>/ SFT", "min-w-[80px] text-amber-300 font-black bg-amber-950/40")}
        ${th("COMMISSION<br>/ SFT", "min-w-[80px] text-indigo-300 font-black bg-indigo-950/40")}
        ${th("PRODUCT PRICE<br>/ SFT (BDT)", "min-w-[105px] text-emerald-300 font-black bg-emerald-950/50")}
        ${!isPdf ? '<th class="py-3 px-2 text-center align-middle no-print w-20">Actions</th>' : ""}</tr>`;
    if (!cat.products || !cat.products.length) {
        tbody.innerHTML = `<tr><td colspan="24" class="p-8 text-center text-slate-400 font-medium">No models added in this category yet.</td></tr>`;
        return;
    }
    const q = (document.getElementById("backDetailSearchInput")?.value || "").toLowerCase();
    const tdc = "py-2.5 px-2 text-center align-middle font-mono text-slate-600";
    const f = (v, d) => num(v) ? num(v).toFixed(d) : "-";
    const m = (usd, cls = "text-slate-800") => `<td class="py-2.5 px-2 text-center align-middle font-mono"><span class="block ${cls} font-bold text-xs">${(usd * R()).toFixed(2)}</span><span class="block text-[10px] text-slate-500 font-semibold">$${usd.toFixed(3)}</span></td>`;
    const groups = window.groupTiles(cat.products, p => isPdf || !q || String(p.model).toLowerCase().includes(q) || String(p.name).toLowerCase().includes(q));
    groups.forEach(g => {
        const n = g.rows.length;
        g.rows.forEach(({ p, idx }, ri) => {
            const c = window.calcPricing(p, cat);
            const tr = document.createElement("tr");
            tr.className = "hover:bg-slate-50 transition border-b border-slate-100" + (ri === 0 ? " border-t-2 border-t-slate-300" : "");
            const grp = ri === 0 ? `
                <td rowspan="${n}" class="${tdc} bg-white">${p.no ?? ""}</td>
                <td rowspan="${n}" class="py-2.5 px-3 text-left align-middle font-bold text-slate-900 bg-white">${p.name}</td>
                <td rowspan="${n}" class="${tdc} bg-white">${p.color || ""}</td>
                <td rowspan="${n}" class="${tdc} bg-white">${p.thickness || ""}</td>` : "";
            const act = !isPdf ? `<td class="py-2.5 px-2 text-center align-middle no-print"><div class="flex items-center justify-center gap-1">
                    <button onclick="editProductModal(${idx})" class="p-1.5 text-slate-400 hover:text-sky-700 transition" title="Edit"><i class="fa-solid fa-pen"></i></button>
                    <button onclick="deleteProduct(${idx})" class="p-1.5 text-slate-400 hover:text-rose-600 transition" title="Delete"><i class="fa-solid fa-trash"></i></button></div></td>` : "";
            tr.innerHTML = `${grp}
                <td class="py-2.5 px-2 text-center align-middle font-mono font-black text-sky-800"><span class="bg-sky-50 text-sky-900 px-2 py-0.5 rounded border border-sky-100">${p.desc || p.model}</span></td>
                <td class="${tdc}">${f(p.sqm, 2)}</td><td class="${tdc}">${f(p.nwPcs, 2)}</td><td class="${tdc}">${f(p.pcsBox, 0)}</td><td class="${tdc}">${f(p.nwBox, 1)}</td>
                <td class="${tdc} font-bold text-slate-800">$${num(p.priceSqm).toFixed(2)}</td>
                ${m(c.fobSft)}${m(c.freightSft)}${m(c.ins)}${m(c.cif)}${m(c.customsSft)}${imp ? m(c.importTaxSft) : ""}
                ${m(c.cnf)}${m(c.trans)}${m(c.store)}${m(c.bank)}${m(c.base)}
                <td class="py-2.5 px-2 text-center align-middle font-mono bg-amber-50/70"><span class="block text-amber-900 font-bold text-xs">${(c.profit * R()).toFixed(2)}</span><span class="block text-[10px] text-slate-500 font-semibold">$${c.profit.toFixed(3)}</span></td>
                <td class="py-2.5 px-2 text-center align-middle font-mono bg-indigo-50/70"><span class="block text-indigo-900 font-bold text-xs">${(c.commission * R()).toFixed(2)}</span><span class="block text-[10px] text-slate-500 font-semibold">$${c.commission.toFixed(3)}</span></td>
                <td class="py-2.5 px-2 text-center align-middle font-mono bg-emerald-100/80 border-l border-r border-emerald-200"><span class="block text-emerald-950 font-black text-sm">${(c.final * R()).toFixed(2)}</span><span class="block text-[10px] text-slate-600 font-bold">$${c.final.toFixed(3)}</span></td>
                ${act}`;
            tbody.appendChild(tr);
        });
    });
};

window.openTilesModal = function (p) {
    const v = (k, d = "") => (p && p[k] !== undefined && p[k] !== null) ? p[k] : d;
    const cls = "w-full bg-slate-50 border border-slate-300 p-2.5 rounded-xl text-slate-900 font-medium";
    const f = (id, label, val, step) => `<div><label class="block font-bold text-slate-800 mb-1">${label}</label><input type="${id === "tName" || id === "tColor" || id === "tThick" || id === "tDesc" ? "text" : "number"}" ${step ? `step="${step}"` : ""} id="${id}" value="${val}" class="${cls}"></div>`;
    document.getElementById("modalInputs").innerHTML = `
        <div class="grid grid-cols-3 gap-2.5">${f("tNo", "NO.", v("no", ""))}<div class="col-span-2">${f("tName", "Product Name", v("name", ""))}</div></div>
        <div class="grid grid-cols-3 gap-2.5">${f("tColor", "Color", v("color", "As per catalogue"))}${f("tThick", "Thickness (mm)", v("thickness", "3"))}${f("tDesc", "Size (mm)", v("desc", "600*1200mm"))}</div>
        <div class="grid grid-cols-3 gap-2.5">${f("tM2Pcs", "m²/PCS", v("sqm", ""), "0.0001")}${f("tNwPcs", "NW/PCS (kg)", v("nwPcs", ""), "0.001")}${f("tPcsBox", "PCS/BOX", v("pcsBox", ""), "1")}</div>
        <div class="grid grid-cols-3 gap-2.5">${f("tNwBox", "NW/BOX (kg)", v("nwBox", ""), "0.1")}${f("tPrice", "Supplier price USD/m² (FOB)", v("priceSqm", ""), "0.01")}${f("tCont", "Container load m² (optional)", v("containerSqm", ""), "1")}</div>
        <div class="grid grid-cols-3 gap-2.5 pt-2 border-t border-slate-100">${f("pFreight", "Freight USD per 20GP", v("freightCost", 1100), "0.01")}${f("tIns", "Insurance %", v("insPct", 0.5), "0.01")}${f("tBank", "Bank/LC/TT % of FOB", v("bankPct", 1.5), "0.01")}</div>
        <div class="grid grid-cols-3 gap-2.5">${f("tCnf", "C&F agent (BDT / SFT)", v("cnfSft", 5.81), "0.01")}${f("tTrans", "Transport Ctg→Dhaka (BDT / SFT)", v("transSft", 3.23), "0.01")}${f("tStore", "Store & handling (BDT / SFT)", v("storeSft", 3.87), "0.01")}</div>
        <div class="grid grid-cols-3 gap-2.5">${f("pCustomTax", "Customs/VAT/Tax % (this model)", v("customTaxRate", 64.25), "0.01")}</div>`;
    document.getElementById("modalOverlay").classList.remove("hidden");
};

window.readTilesForm = function () {
    const g = id => document.getElementById(id).value, n = id => parseFloat(g(id));
    const desc = g("tDesc").trim();
    const mm = desc.match(/(\d+(?:\.\d+)?)\s*[*xX×]\s*(\d+(?:\.\d+)?)/);
    const sqm = n("tM2Pcs") || (mm ? parseFloat(mm[1]) * parseFloat(mm[2]) / 1e6 : 0);
    return {
        no: parseInt(g("tNo")) || 0, name: g("tName").trim(), color: g("tColor").trim(), thickness: g("tThick").trim(),
        desc, model: desc, sqm, nwPcs: n("tNwPcs"), pcsBox: n("tPcsBox"), moq: n("tPcsBox"), nwBox: n("tNwBox"),
        nwM2: sqm > 0 ? +(n("tNwPcs") / sqm).toFixed(2) : 0, priceSqm: n("tPrice") || 0,
        w: 0, t: 0, l: 0, pricePc: 0, containerSqm: n("tCont") || 0,
        freightCost: dflt(g("pFreight"), 1100), insPct: dflt(g("tIns"), 0.5), bankPct: dflt(g("tBank"), 1.5),
        cnfSft: dflt(g("tCnf"), 5.81), transSft: dflt(g("tTrans"), 3.23), storeSft: dflt(g("tStore"), 3.87),
        customTaxRate: dflt(g("pCustomTax"), 64.25), transportCost: 0
    };
};