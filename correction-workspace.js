"use strict";
(() => {
  const byId = id => document.getElementById(id);
  const timingFile = byId("jyTiming"), lyricFile = byId("sunoLyrics");
  const run = byId("correctRun"), save = byId("correctSave"), status = byId("correctStatus");
  const list = byId("correctRows"), showAll = byId("correctFilter");
  const review = byId("correctReview"), bar = byId("correctBar"), error = byId("correctError");
  const duplicateBox = byId("duplicateBox"), duplicateRows = byId("duplicateRows");
  const showCorrection = byId("showCorrection"), showManual = byId("showManual");
  let timing = [], lyrics = [], results = [], fileName = "";
  let includeAll = false;
  const skipped = new Set();

  function element(tag, text) {
    const item = document.createElement(tag);
    if (text != null) item.textContent = text;
    return item;
  }

  const showKtv = byId("showKtv");
  function setMode(mode) {
    byId("correctionPanel").hidden = mode !== "correction";
    byId("manualPanel").hidden = mode === "correction";

    byId("manualPanel").classList.toggle("ktv-mode", mode === "ktv");
    for (const [button, value] of [[showCorrection,"correction"],[showManual,"manual"],[showKtv,"ktv"]]) {
      button.setAttribute("aria-pressed", String(mode === value));
    }
    byId("ktvSetupHint").hidden = mode !== "ktv";
    if (mode === "ktv") document.dispatchEvent(new Event("ktv-mode-open"));
    if (mode === "manual") document.dispatchEvent(new Event("manual-mode-open"));
  }
  showCorrection.addEventListener("click", () => setMode("correction"));
  showManual.addEventListener("click", () => setMode("manual"));
  showKtv.addEventListener("click", () => setMode("ktv"));

  function resetResults() {
    results = [];
    list.replaceChildren();
    review.hidden = true;
    bar.hidden = true;
    error.hidden = true;
  }

  function reportError(message) {
    error.textContent = message;
    error.hidden = false;
  }

  function showDuplicates() {
    skipped.clear();
    duplicateRows.replaceChildren();
    const keys = lyrics.map(line => lyricTokens([line]).map(token => token.key).join(""));
    let count = 0;
    for (let i = 0; i < lyrics.length - 1;) {
      const step = keys[i] && keys[i + 1] && keys[i] === keys[i + 2] &&
        keys[i + 1] === keys[i + 3] ? 2 : keys[i] && keys[i] === keys[i + 1] ? 1 : 0;
      if (!step) { i++; continue; }
      const ids = Array.from({length: step}, (_, j) => i + step + j);
      const group = element("fieldset");
      const words = lyrics.slice(i, i + step).map(line => line.text).join("／");
      const times = srtTime(lyrics[i].start) + "、" + srtTime(lyrics[i + step].start);
      group.append(element("legend", words), element("p", times));
      for (const [drop, title] of [[false, "保留兩次"], [true, "略過第二次"]]) {
        const label = element("label");
        const choice = element("input");
        choice.type = "radio";
        choice.name = "suno-duplicate-" + count;
        choice.checked = !drop;
        choice.addEventListener("change", () => {
          if (!choice.checked) return;
          for (const id of ids) {
            if (drop) skipped.add(id);
            else skipped.delete(id);
          }
          resetResults();
        });
        label.append(choice, title);
        group.append(label);
      }
      duplicateRows.append(group);
      count++;
      i += 2 * step;
    }
    byId("duplicateCount").textContent = count ? "（" + count + " 組）" : "";
    duplicateBox.hidden = count === 0;
    duplicateBox.open = false;
  }

  async function readFile(input, meta, isTiming) {
    const file = input.files[0];
    if (isTiming) timing = [];
    else { lyrics = []; showDuplicates(); }
    resetResults();
    run.disabled = true;
    meta.textContent = file ? "正在讀取…" : "尚未選擇";
    if (!file) return;
    try {
      const text = await file.text();
      if (input.files[0] !== file) return;
      const rows = isTiming ? parseSrt(text) : parseAny(text);
      if (!rows.length) throw new Error("讀不到字幕段落，請檢查檔案格式。");
      if (isTiming && rows.some((row, i) => row.end <= row.start ||
          (i > 0 && row.start < rows[i - 1].start))) {
        throw new Error("剪映字幕含無效時間或順序錯亂。");
      }
      if (isTiming) { timing = rows; fileName = file.name; }
      else { lyrics = rows; showDuplicates(); }
      meta.textContent = file.name + " · " + rows.length + " 段";
    } catch (failure) {
      if (input.files[0] !== file) return;
      meta.textContent = file.name + " · 讀取失敗";
      reportError(failure.message);
    } finally {
      run.disabled = !timing.length || !lyrics.length;
    }
  }

  timingFile.addEventListener("change", () => readFile(timingFile, byId("jyMeta"), true));
  lyricFile.addEventListener("change", () => readFile(lyricFile, byId("sunoMeta"), false));

  function filterRows() {
    for (const [i, node] of Array.from(list.children).entries()) {
      node.hidden = !includeAll && !results[i].review;
    }
    byId("correctEmpty").hidden = includeAll || results.some(row => row.review);
    showAll.textContent = includeAll ? "只看需確認" : "查看全部";
    showAll.setAttribute("aria-pressed", String(includeAll));
  }

  function updateStatus() {
    const pending = results.filter(row => row.review && !row.confirmed).length;
    status.textContent = pending ? "還有 " + pending + " 段待確認" : "已校正 " + results.length + " 段";
  }

  showAll.addEventListener("click", () => { includeAll = !includeAll; filterRows(); });

  run.addEventListener("click", () => {
    resetResults();
    try {
      results = correctLyrics(timing, lyrics.filter((_, i) => !skipped.has(i)));
      includeAll = false;
      for (const [i, row] of results.entries()) {
        const item = element("li");
        item.append(element("p", (i + 1) + "｜" + srtTime(row.start) + " → " + srtTime(row.end)),
                    element("p", "剪映原文：" + row.original));
        const edit = element("input");
        const editLabel = element("label", "校正後");
        edit.type = "text";
        edit.id = "corrected-line-" + i;
        edit.value = row.text;
        editLabel.htmlFor = edit.id;
        edit.setAttribute("aria-label", "第 " + (i + 1) + " 段校正文字");
        item.append(editLabel, edit);
        if (row.review) {
          const label = element("label");
          const confirmed = element("input");
          confirmed.type = "checkbox";
          confirmed.addEventListener("change", () => { row.confirmed = confirmed.checked; updateStatus(); });
          edit.addEventListener("input", () => {
            row.confirmed = false;
            confirmed.checked = false;
            updateStatus();
          });
          label.append(confirmed, " 已確認（留空會略過此段）");
          item.append(label);
          item.confirmation = confirmed;
        }
        edit.addEventListener("input", () => { row.text = edit.value; });
        list.append(item);
      }
      filterRows();
      updateStatus();
      review.hidden = false;
      bar.hidden = false;
      review.scrollIntoView({ block: "start" });
    } catch (failure) {
      reportError(failure.message);
    }
  });

  save.addEventListener("click", () => {
    const pending = results.findIndex(row => row.review && !row.confirmed);
    if (pending >= 0) {
      const item = list.children[pending];
      item.scrollIntoView({ block: "start" });
      item.confirmation.focus({ preventScroll: true });
      return;
    }
    const nonEmpty = results.filter(row => row.text.trim());
    if (!nonEmpty.length) {
      status.textContent = "沒有可匯出的字幕。";
      return;
    }
    const srt = nonEmpty.map((row, i) => (i + 1) + "\r\n" + srtTime(row.start) + " --> " +
      srtTime(row.end) + "\r\n" + row.text.trim()).join("\r\n\r\n") + "\r\n";
    const link = element("a");
    link.href = URL.createObjectURL(new Blob(["\uFEFF", srt], { type: "text/plain;charset=utf-8" }));
    link.download = fileName.replace(/\.srt$/i, "") + "_Suno校正版.srt";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    status.textContent = "已輸出 " + nonEmpty.length + " 段 SRT。";
  });
})();
