(() => {

  const state = {

    beforeFile: null,

    afterFile: null,

    beforeDataUrl: null,

    afterDataUrl: null,

    usingSample: false,

    sensitivity: "balanced",

    report: null,

    viewMode: "split",

    splitPct: 50,

    filter: "all",

    selectedRegionId: null,

    showBoxes: true,

    showDirt: true,

  };



  const $ = (id) => document.getElementById(id);



  // Elements

  const dropBefore = $("dropBefore");

  const dropAfter = $("dropAfter");

  const inputBefore = $("inputBefore");

  const inputAfter = $("inputAfter");

  const previewBefore = $("previewBefore");

  const previewAfter = $("previewAfter");

  const metaBefore = $("metaBefore");

  const metaAfter = $("metaAfter");

  const btnSwap = $("btnSwap");

  const btnRun = $("btnRun");

  const btnSample = $("btnSample");

  const btnWelcomeSample = $("btnWelcomeSample");

  const progressStrip = $("progressStrip");

  const errorStrip = $("errorStrip");

  const errorText = $("errorText");

  const resultsSection = $("resultsSection");

  const welcomeState = $("welcomeState");



  const imgBase = $("imgBase");

  const imgSplitAfter = $("imgSplitAfter");

  const splitAfterLayer = $("splitAfterLayer");

  const splitHandle = $("splitHandle");

  const splitLabelL = $("splitLabelL");

  const splitLabelR = $("splitLabelR");

  const bboxOverlay = $("bboxOverlay");



  const findingsList = $("findingsList");

  const zoomCard = $("zoomCard");

  const historyDrawer = $("historyDrawer");

  const drawerBackdrop = $("drawerBackdrop");



  function showError(msg) {

    errorText.textContent = msg;

    errorStrip.hidden = false;

  }



  function clearError() {

    errorStrip.hidden = true;

  }



  function updateRunButton() {

    const ready = (state.usingSample) || (state.beforeDataUrl && state.afterDataUrl);

    btnRun.disabled = !ready;

  }



  function formatStatusLabel(status) {

    return (status || "UNKNOWN").replace(/_/g, " ");

  }



  function statusClass(status) {

    switch (status) {

      case "DAMAGE_DETECTED": return "v-damage";

      case "POSSIBLE_DAMAGE_DETECTED": return "v-possible";

      case "MINOR_WEAR_OR_DIRT": return "v-dirt";

      case "NO_SIGNIFICANT_CHANGE": return "v-ok";

      default: return "v-possible";

    }

  }



  function statusHeadline(report) {

    const s = report.summary || {};

    switch (report.inspection_status) {

      case "DAMAGE_DETECTED":

        return `${s.damage_regions} potential damage region${s.damage_regions === 1 ? "" : "s"} identified`;

      case "POSSIBLE_DAMAGE_DETECTED":

        return `${s.visual_change_regions} visual change region${s.visual_change_regions === 1 ? "" : "s"} need review`;

      case "MINOR_WEAR_OR_DIRT":

        return `No structural damage — ${s.wear_or_dirt_regions} mud/dirt/wear area${s.wear_or_dirt_regions === 1 ? "" : "s"}`;

      case "NO_SIGNIFICANT_CHANGE":

        return "Equipment matches reference with no significant change";

      default:

        return "Images could not be reliably compared";

    }

  }



  function regionColor(item) {

    if (item.category === "wear_or_dirt") return "#14b8a6";

    if (item.severity === "high") return "#ef4444";

    if (item.category === "damage") return "#f97316";

    return "#f59e0b";

  }



  // File reading helpers

  function setPreview(side, url, name) {

    const img = side === "before" ? previewBefore : previewAfter;

    const wrap = side === "before" ? $("previewBeforeWrap") : $("previewAfterWrap");

    const empty = wrap.querySelector(".dz-empty");

    const meta = side === "before" ? metaBefore : metaAfter;

    img.src = url;

    img.hidden = false;

    if (empty) empty.hidden = true;

    meta.textContent = name;

  }



  function handleFile(side, file) {

    if (!file || !file.type.startsWith("image/")) {

      showError("Please select a valid image file (JPG, PNG, or WEBP).");

      return;

    }

    clearError();

    state.usingSample = false;

    const reader = new FileReader();

    reader.onload = () => {

      if (side === "before") {

        state.beforeFile = file;

        state.beforeDataUrl = reader.result;

      } else {

        state.afterFile = file;

        state.afterDataUrl = reader.result;

      }

      setPreview(side, reader.result, file.name);

      updateRunButton();

    };

    reader.readAsDataURL(file);

  }



  function wireDropzone(zone, input, side) {

    zone.addEventListener("click", () => input.click());

    zone.addEventListener("keydown", (e) => {

      if (e.key === "Enter" || e.key === " ") {

        e.preventDefault();

        input.click();

      }

    });

    input.addEventListener("change", () => {

      if (input.files && input.files[0]) handleFile(side, input.files[0]);

    });

    ["dragenter", "dragover"].forEach((ev) => {

      zone.addEventListener(ev, (e) => {

        e.preventDefault();

        zone.classList.add("dragover");

      });

    });

    ["dragleave", "drop"].forEach((ev) => {

      zone.addEventListener(ev, (e) => {

        e.preventDefault();

        zone.classList.remove("dragover");

      });

    });

    zone.addEventListener("drop", (e) => {

      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];

      if (f) handleFile(side, f);

    });

  }



  wireDropzone(dropBefore, inputBefore, "before");

  wireDropzone(dropAfter, inputAfter, "after");



  btnSwap.addEventListener("click", () => {

    if (state.usingSample) {

      showError("Upload custom images to swap directions.");

      return;

    }

    [state.beforeFile, state.afterFile] = [state.afterFile, state.beforeFile];

    [state.beforeDataUrl, state.afterDataUrl] = [state.afterDataUrl, state.beforeDataUrl];

    if (state.beforeDataUrl) setPreview("before", state.beforeDataUrl, state.beforeFile?.name || "before");

    if (state.afterDataUrl) setPreview("after", state.afterDataUrl, state.afterFile?.name || "after");

    updateRunButton();

  });



  // Sensitivity segmented control

  $("sensitivityControl").querySelectorAll("button").forEach((btn) => {

    btn.addEventListener("click", () => {

      $("sensitivityControl").querySelectorAll("button").forEach((b) => b.classList.remove("active"));

      btn.classList.add("active");

      state.sensitivity = btn.dataset.value;

    });

  });



  // Sample loader

  async function loadSample(autoRun = false) {

    clearError();

    state.usingSample = true;

    state.beforeDataUrl = null;

    state.afterDataUrl = null;

    setPreview("before", "/api/sample/image/before", "sample_before.jpg");

    setPreview("after", "/api/sample/image/after", "sample_after.jpg");

    updateRunButton();

    if (autoRun) await runInspection();

  }



  btnSample.addEventListener("click", () => loadSample(false));

  btnWelcomeSample.addEventListener("click", () => loadSample(true));

  $("btnDismissError").addEventListener("click", clearError);



  // Run Inspection

  async function runInspection() {

    clearError();

    progressStrip.hidden = false;

    btnRun.disabled = true;



    const payload = {

      use_sample: state.usingSample,

      before_b64: state.usingSample ? "" : state.beforeDataUrl,

      after_b64: state.usingSample ? "" : state.afterDataUrl,

      before_name: state.beforeFile?.name || "before.jpg",

      after_name: state.afterFile?.name || "after.jpg",

      options: {

        sensitivity: state.sensitivity,

        use_dinov2: $("optDino").checked,

        ignore_dirt: $("optIgnoreDirt").checked,

        use_yolo_damage: $("optYolo").checked,

        use_zero_dce: $("optZeroDce").checked,

        use_crack_detection: $("optCrack").checked,

        enable_ecc: true,

      },

    };



    try {

      const resp = await fetch("/api/inspect", {

        method: "POST",

        headers: { "Content-Type": "application/json" },

        body: JSON.stringify(payload),

      });

      const data = await resp.json();

      if (!resp.ok) throw new Error(data.error || "Inspection failed");

      renderReport(data);

      fetchHistory();

    } catch (err) {

      showError(err.message || "Unexpected error during inspection.");

    } finally {

      progressStrip.hidden = true;

      updateRunButton();

    }

  }



  btnRun.addEventListener("click", runInspection);



  // Render full report

  function renderReport(report) {

    state.report = report;
    const hasCracks = (report.crack_detections || []).some(d => d.is_new_vs_before);
    state.viewMode = hasCracks ? "cracks" : "split";
    state.filter = hasCracks ? "cracks" : "all";
    $("viewTabs").querySelectorAll("button").forEach(b => b.classList.toggle("active", b.dataset.mode === state.viewMode));
    $("filterTabs").querySelectorAll("button").forEach(b => b.classList.toggle("active", b.dataset.filter === state.filter));

    state.selectedRegionId = (report.new_damage && report.new_damage.length > 0) ? report.new_damage[0].id : null;



    welcomeState.hidden = true;

    resultsSection.hidden = false;



    // Verdict bar

    const vb = $("verdictBadge");

    vb.textContent = formatStatusLabel(report.inspection_status);

    vb.className = `verdict-badge ${statusClass(report.inspection_status)}`;

    $("verdictTitle").textContent = statusHeadline(report);



    const opt = report.options || {};

    const m = report.metrics || {};

    const engineLabel = m.dinov2_used ? `DINOv2 (${(m.dinov2_device || "cpu").toUpperCase()})` : "Classical Multi-Cue";

    $("verdictSub").textContent = `Engine: ${engineLabel} · Zero-DCE: ${opt.use_zero_dce ? "on" : "off"} · Sensitivity: ${opt.sensitivity || "balanced"} · ${report.before_label || "before"} vs ${report.after_label || "after"}`;



    $("kpiDamagePct").textContent = `${(report.damage_percentage ?? 0).toFixed(2)}%`;

    $("kpiChangePct").textContent = `${(report.change_percentage ?? 0).toFixed(2)}%`;

    $("kpiFindings").textContent = `${(report.summary?.total_regions ?? report.new_damage?.length ?? 0)}`;

    const vm = report.view_matching || {};

    $("kpiAlign").textContent = vm.success ? `${Math.round((vm.quality_score || 0) * 100)}%` : "Failed";

    const seg = report.equipment_segmentation || {};

    $("kpiOverlap").textContent = seg.success ? `${Math.round((seg.overlap_ratio || 0) * 100)}%` : "—";

    $("kpiRuntime").textContent = report.processing_time_ms ? `${(report.processing_time_ms / 1000).toFixed(1)}s` : "—";



    // Diagnostics footer

    $("ftTransform").textContent = vm.transform_type || "—";

    $("ftInliers").textContent = vm.total_good_matches ? `${vm.inlier_matches}/${vm.total_good_matches}` : `${vm.inlier_matches || 0}`;

    $("ftReproj").textContent = vm.reproj_error_px != null ? `${vm.reproj_error_px} px` : "—";

    $("ftSsim").textContent = m.masked_ssim != null ? m.masked_ssim.toFixed(3) : "—";

    $("ftDino").textContent = m.global_dino_similarity != null ? m.global_dino_similarity.toFixed(3) : "—";

    $("ftEdge").textContent = vm.edge_f1 != null ? vm.edge_f1.toFixed(3) : "—";



    // Export links

    const urls = report.artifact_urls || {};

    const dlReport = $("btnDownloadReport");

    dlReport.href = urls.visual_report || urls.annotated_after || "#";



    // Limitations

    const limUl = $("limitationsList");

    limUl.innerHTML = "";

    (report.limitations || []).forEach((txt) => {

      const li = document.createElement("li");

      li.textContent = txt;

      limUl.appendChild(li);

    });



    // Experimental YOLO hints

    const yoloBox = $("yoloBox");

    const yoloList = $("yoloList");

    const yDets = [...(report.crack_detections || []), ...(report.experimental_yolo_detections || [])];

    if (yDets.length > 0) {

      yoloBox.hidden = false;

      yoloList.innerHTML = yDets

        .map((d) => `<div>• ${d.class} (${d.confidence == null ? "structural cue, unverified" : Math.round(d.confidence * 100) + "% model score"}) ${d.is_new_vs_before ? "<strong>[NEW]</strong>" : "[pre-existing]"}</div>`)

        .join("");

    } else {

      yoloBox.hidden = true;

    }



    updateViewer();

    renderFindings();

    renderZoomCard();

  }



  // Update viewer images & SVG overlay

  function updateViewer() {

    if (!state.report) return;

    const urls = state.report.artifact_urls || {};

    const isSplit = state.viewMode === "split";



    splitAfterLayer.hidden = !isSplit;

    splitHandle.hidden = !isSplit;

    splitLabelL.hidden = !isSplit;

    splitLabelR.hidden = !isSplit;



    if (isSplit) {

      imgBase.src = urls.before || "";

      imgSplitAfter.src = urls.aligned_after || urls.after || "";

      setSplitPosition(state.splitPct);

    } else if (state.viewMode === "annotated") {

      imgBase.src = urls.aligned_after || urls.annotated_after || "";

    } else if (state.viewMode === "cracks") {

      imgBase.src = urls.crack_candidates || urls.aligned_after || "";

    } else if (state.viewMode === "heatmap") {

      imgBase.src = urls.heatmap_overlay || urls.aligned_after || "";

    } else if (state.viewMode === "mask") {

      imgBase.src = urls.equipment_mask_overlay || urls.common_equipment_mask || "";

    } else if (state.viewMode === "edges") {

      imgBase.src = urls.edge_alignment || urls.alignment_overlay || "";

    } else if (state.viewMode === "side") {

      imgBase.src = urls.visual_report || urls.annotated_after || "";

    }



    renderBboxOverlay();

  }



  function renderBboxOverlay() {

    bboxOverlay.innerHTML = "";

    const report = state.report;

    if (!report || !state.showBoxes || state.viewMode === "side" || state.viewMode === "edges" || state.viewMode === "cracks") return;



    const size = report.image_size || { width: 800, height: 600 };

    bboxOverlay.setAttribute("viewBox", `0 0 ${size.width} ${size.height}`);



    const ns = "http://www.w3.org/2000/svg";

    (report.new_damage || []).forEach((item) => {

      if (!state.showDirt && item.category === "wear_or_dirt") return;



      const r = item.region;

      const color = regionColor(item);

      const isSelected = item.id === state.selectedRegionId;



      const rect = document.createElementNS(ns, "rect");

      rect.setAttribute("x", r.x);

      rect.setAttribute("y", r.y);

      rect.setAttribute("width", r.width);

      rect.setAttribute("height", r.height);

      rect.setAttribute("fill", color);

      rect.setAttribute("fill-opacity", isSelected ? "0.20" : "0.06");

      rect.setAttribute("stroke", color);

      rect.setAttribute("stroke-width", isSelected ? "3.5" : "2.2");

      rect.setAttribute("rx", "2");

      rect.classList.add("region-rect");

      if (isSelected) rect.classList.add("selected");

      rect.addEventListener("click", (e) => {

        e.stopPropagation();

        selectRegion(item.id);

      });

      bboxOverlay.appendChild(rect);



      // Pill label

      const labelTxt = `#${item.id}`;

      const pillW = Math.max(24, labelTxt.length * 8 + 10);

      const pillH = 18;

      const py = Math.max(2, r.y - pillH - 2);

      const pill = document.createElementNS(ns, "rect");

      pill.setAttribute("x", r.x);

      pill.setAttribute("y", py);

      pill.setAttribute("width", pillW);

      pill.setAttribute("height", pillH);

      pill.setAttribute("rx", "3");

      pill.setAttribute("fill", color);

      pill.style.cursor = "pointer";

      pill.addEventListener("click", (e) => {

        e.stopPropagation();

        selectRegion(item.id);

      });

      bboxOverlay.appendChild(pill);



      const text = document.createElementNS(ns, "text");

      text.setAttribute("x", r.x + pillW / 2);

      text.setAttribute("y", py + 12.5);

      text.setAttribute("fill", "#ffffff");

      text.setAttribute("font-size", "11");

      text.setAttribute("font-weight", "700");

      text.setAttribute("font-family", "ui-monospace, monospace");

      text.setAttribute("text-anchor", "middle");

      text.style.pointerEvents = "none";

      text.textContent = labelTxt;

      bboxOverlay.appendChild(text);

    });

  }



  function setSplitPosition(pct) {

    const clamped = Math.max(0, Math.min(100, pct));

    state.splitPct = clamped;

    splitAfterLayer.style.clipPath = `inset(0 0 0 ${clamped}%)`;

    splitHandle.style.left = `${clamped}%`;

    splitHandle.setAttribute("aria-valuenow", Math.round(clamped));

  }



  // Drag handler for split slider

  let draggingSplit = false;

  function updateSplitFromPointer(clientX) {

    const rect = $("imageFrame").getBoundingClientRect();

    if (rect.width <= 0) return;

    setSplitPosition(((clientX - rect.left) / rect.width) * 100);

  }

  splitHandle.addEventListener("pointerdown", (e) => {

    draggingSplit = true;

    splitHandle.setPointerCapture(e.pointerId);

    updateSplitFromPointer(e.clientX);

  });

  window.addEventListener("pointermove", (e) => {

    if (draggingSplit) updateSplitFromPointer(e.clientX);

  });

  window.addEventListener("pointerup", () => { draggingSplit = false; });

  splitHandle.addEventListener("keydown", (e) => {

    if (e.key === "ArrowLeft") setSplitPosition(state.splitPct - 4);

    if (e.key === "ArrowRight") setSplitPosition(state.splitPct + 4);

  });



  // View mode tabs

  $("viewTabs").querySelectorAll("button").forEach((btn) => {

    btn.addEventListener("click", () => {

      $("viewTabs").querySelectorAll("button").forEach((b) => b.classList.remove("active"));

      btn.classList.add("active");

      state.viewMode = btn.dataset.mode;

      updateViewer();

    });

  });



  $("chkBoxes").addEventListener("change", (e) => {

    state.showBoxes = e.target.checked;

    renderBboxOverlay();

  });

  $("chkDirt").addEventListener("change", (e) => {

    state.showDirt = e.target.checked;

    renderBboxOverlay();

    renderFindings();

  });



  // Findings Filter Tabs

  $("filterTabs").querySelectorAll("button").forEach((btn) => {

    btn.addEventListener("click", () => {

      $("filterTabs").querySelectorAll("button").forEach((b) => b.classList.remove("active"));

      btn.classList.add("active");

      state.filter = btn.dataset.filter;

      renderFindings();

    });

  });



  function selectRegion(regionId) {

    state.selectedRegionId = regionId;

    renderBboxOverlay();

    renderFindings();

    renderZoomCard();

  }



  function renderFindings() {

    findingsList.innerHTML = "";

    const all = state.report?.new_damage || [];

    const items = all.filter((item) => {

      if (!state.showDirt && item.category === "wear_or_dirt") return false;

      if (state.filter === "all") return true;
      if (state.filter === "cracks") return ["structural_line_cue", "yolo_crack"].includes(item.source);

      if (state.filter === "damage") return item.category === "damage" || item.category === "visual_change";

      return item.category === state.filter;

    });



    if (items.length === 0) {

      findingsList.innerHTML = `<div class="empty-findings">No regions match this filter.</div>`;

      return;

    }



    items.forEach((item) => {

      const card = document.createElement("div");

      card.className = "finding-card" + (item.id === state.selectedRegionId ? " selected" : "");

      const color = regionColor(item);

      const pct = item.confidence == null ? "cue" : Math.round(item.confidence * 100);



      let reviewHtml = "";

      if (item.human_review) {

        const revMap = {

          confirmed_damage: ["CONFIRMED DAMAGE", "v-damage"],

          false_positive: ["FALSE POSITIVE", "v-ok"],

          needs_check: ["NEEDS CHECK", "v-possible"],

        };

        const [txt, cls] = revMap[item.human_review] || ["REVIEWED", "v-possible"];

        reviewHtml = `<span class="fc-review-pill ${cls}">${txt}</span>`;

      }



      card.innerHTML = `

        <div class="fc-top">

          <div class="fc-title">

            <span class="fc-id cat-${item.category}">#${item.id}</span>

            <span>${item.label || "Visual Change"}</span>

          </div>

          <span class="fc-conf">${item.confidence == null ? "Structural cue" : item.source === "appearance_change" ? "Change score " + pct : pct + "%"}</span>

        </div>

        <div class="fc-bar">

          <div class="fc-bar-fill" style="width:${item.confidence == null ? 0 : pct}%; background:${color}"></div>

        </div>

        <div class="fc-meta">

          <span>${(item.severity || "low").toUpperCase()} SEVERITY</span>

          <span>${item.region.area_pct ?? 0}% area · ${item.region.width}×${item.region.height}px</span>

        </div>

        ${reviewHtml}

      `;

      card.addEventListener("click", () => selectRegion(item.id));

      findingsList.appendChild(card);

    });

  }



  function renderZoomCard() {

    const items = state.report?.new_damage || [];

    const item = items.find((x) => x.id === state.selectedRegionId);

    if (!item) {

      zoomCard.hidden = true;

      return;

    }

    zoomCard.hidden = false;



    $("zoomTitle").textContent = `#${item.id} · ${item.label}`;

    const zb = $("zoomBadge");

    zb.textContent = (item.severity || "low").toUpperCase();

    zb.className = "zoom-badge " + (item.category === "wear_or_dirt" ? "v-dirt" : item.severity === "high" ? "v-damage" : "v-possible");



    const crops = item.crop_urls || {};

    $("zoomBefore").src = crops.before || "";

    $("zoomAfter").src = crops.after || "";

    $("zoomHeat").src = crops.heatmap || "";

    $("zoomReason").textContent = item.reason || "";



    const m = item.metrics || {};

    $("zoomMetrics").innerHTML = `

      <div class="zm-cell">DINOv2 Diff<strong>${m.dino_peak != null ? m.dino_peak.toFixed(2) : "—"}</strong></div>

      <div class="zm-cell">Peak ΔE<strong>${m.color_peak_de != null ? m.color_peak_de.toFixed(1) : "—"}</strong></div>

      <div class="zm-cell">Edge Δ<strong>${m.edge_delta != null ? m.edge_delta.toFixed(1) : "—"}</strong></div>

      <div class="zm-cell">Sat Δ<strong>${m.saturation_delta != null ? (m.saturation_delta > 0 ? "+" : "") + m.saturation_delta.toFixed(2) : "—"}</strong></div>

      <div class="zm-cell">Earthy %<strong>${m.earthy_ratio != null ? Math.round(m.earthy_ratio * 100) + "%" : "—"}</strong></div>

      <div class="zm-cell">Light Δ<strong>${m.lightness_delta != null ? (m.lightness_delta > 0 ? "+" : "") + m.lightness_delta.toFixed(1) : "—"}</strong></div>

    `;



    $("reviewActions").querySelectorAll("button").forEach((btn) => {

      btn.classList.toggle("active", btn.dataset.decision === item.human_review);

    });

  }



  // Review buttons

  $("reviewActions").querySelectorAll("button").forEach((btn) => {

    btn.addEventListener("click", async () => {

      if (!state.report || !state.selectedRegionId) return;

      const item = (state.report.new_damage || []).find((x) => x.id === state.selectedRegionId);

      const nextDecision = item && item.human_review === btn.dataset.decision ? "clear" : btn.dataset.decision;



      try {

        const resp = await fetch(`/api/inspections/${state.report.run_id}/review`, {

          method: "POST",

          headers: { "Content-Type": "application/json" },

          body: JSON.stringify({ region_id: state.selectedRegionId, decision: nextDecision }),

        });

        const data = await resp.json();

        if (resp.ok && data.report) {

          state.report = data.report;

          renderFindings();

          renderZoomCard();

        }

      } catch (err) {

        showError("Could not save review decision.");

      }

    });

  });



  // Download JSON

  $("btnDownloadJson").addEventListener("click", () => {

    if (!state.report) return;

    const blob = new Blob([JSON.stringify(state.report, null, 2)], { type: "application/json" });

    const a = document.createElement("a");

    a.href = URL.createObjectURL(blob);

    a.download = `agrivision_${state.report.run_id || "report"}.json`;

    a.click();

    URL.revokeObjectURL(a.href);

  });



  // History drawer

  function toggleHistory(open) {

    historyDrawer.classList.toggle("open", open);

    drawerBackdrop.hidden = !open;

  }

  $("btnHistoryToggle").addEventListener("click", () => { fetchHistory(); toggleHistory(true); });

  $("btnCloseHistory").addEventListener("click", () => toggleHistory(false));

  drawerBackdrop.addEventListener("click", () => toggleHistory(false));



  async function fetchHistory() {

    try {

      const resp = await fetch("/api/history");

      const data = await resp.json();

      const list = data.history || [];

      $("historyCount").textContent = list.length;



      const container = $("historyList");

      if (list.length === 0) {

        container.innerHTML = `<div class="empty-findings">No past inspections yet.</div>`;

        return;

      }

      container.innerHTML = "";

      list.forEach((h) => {

        const el = document.createElement("div");

        el.className = "history-item";

        el.innerHTML = `

          <img src="${h.thumb_url}" alt="Thumbnail" loading="lazy" />

          <div style="min-width:0">

            <div class="hi-status ${statusClass(h.inspection_status)}">${formatStatusLabel(h.inspection_status)}</div>

            <div class="hi-names">${h.before_label} → ${h.after_label}</div>

            <div class="hi-meta">${(h.change_percentage ?? 0).toFixed(2)}% chg · ${h.summary?.total_regions ?? 0} reg</div>

          </div>

        `;

        el.addEventListener("click", async () => {

          toggleHistory(false);

          try {

            const r = await fetch(`/api/inspections/${h.run_id}`);

            const rep = await r.json();

            if (r.ok) renderReport(rep);

          } catch (e) {

            showError("Failed to open inspection.");

          }

        });

        container.appendChild(el);

      });

    } catch (_) {}

  }



  // Engine status polling (lightweight until loaded)

  async function fetchStatus() {

    try {

      const resp = await fetch("/api/status");

      const data = await resp.json();

      const dino = data.engine?.dinov2 || {};

      const pCuda = $("pillCuda");

      const pDino = $("pillDino");

      const pSeg = $("pillSeg");



      if (dino.cuda_available) {

        pCuda.textContent = "GPU: CUDA";

        pCuda.className = "pill pill-ok";

      } else {

        pCuda.textContent = "GPU: CPU";

        pCuda.className = "pill pill-warn";

      }



      if (dino.cached_locally || dino.loaded) {

        pDino.textContent = "DINOv2 ViT-S/14";

        pDino.className = "pill pill-ok";

      } else {

        pDino.textContent = "DINOv2: unavailable";

        pDino.className = "pill pill-warn";

      }



      pSeg.className = "pill pill-ok";

      const crack = data.engine?.crack_detector || {};

      $("pillCrack").textContent = crack.available ? "Cracks: ready" : "Cracks: unavailable";

      $("pillCrack").className = crack.available ? "pill pill-ok" : "pill pill-warn";

      const zero = data.engine?.zero_dce || {};

      $("pillZeroDce").textContent = zero.available ? "Zero-DCE: ready" : "Zero-DCE: unavailable";

      $("pillZeroDce").className = zero.available ? "pill pill-ok" : "pill pill-warn";

    } catch (_) {

      setTimeout(fetchStatus, 2500);

    }

  }



  // Auto-load latest CLI inspection if available so the app isn't empty on first visit

  async function boot() {

    fetchStatus();

    await fetchHistory();

    try {

      const resp = await fetch("/api/history");

      const data = await resp.json();

      const list = data.history || [];

      if (list.length > 0) {

        const r = await fetch(`/api/inspections/${list[0].run_id}`);

        if (r.ok) {

          const rep = await r.json();

          if (rep.artifact_urls && rep.artifact_urls.before) {

            renderReport(rep);

          }

        }

      }

    } catch (_) {}

  }



  boot();

})();
