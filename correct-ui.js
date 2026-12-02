"use strict";
(() => {
  const byId = id => document.getElementById(id);
  const timingFile = byId("jyTiming"), lyricFile = byId("sunoLyrics");
  const skip = byId("sunoSkip"), run = byId("correctRun"), save = byId("correctSave");
  const list = byId("correctRows"), status = byId("correctStatus");
  let revision = 0;
  let results = [];
  const invalidate = () => {
    revision++;
    results = [];
    list.replaceChildren();
    status.textContent = "";
    save.disabled = true;
    run.disabled = false;
  };
  for (const input of [timingFile, lyricFile, skip]) input.addEventListener("input", invalidate);

  function element(tag, value) {
    const item = document.createElement(tag);
    if (value != null) item.textContent = value;
    return item;
  }

  run.addEventListener("click", async () => {
    invalidate();
    const attempt = revision;
    run.disabled = true;
    try {
      if (!timingFile.files[0] || !lyricFile.files[0]) throw new Error("請選擇兩份字幕檔。");
      const [timingText, lyricText] = await Promise.all([timingFile.files[0].text(), lyricFile.files[0].text()]);
      if (attempt !== revision) return;
      const timing = parseSrt(timingText), lyrics = parseAny(lyricText);
      if (!timing.length || !lyrics.length) throw new Error("讀不到字幕。請確認剪映是 SRT，Suno 是 SRT 或 LRC。");
      if (timing.some((row, i) => row.end <= row.start || (i > 0 && row.start < timing[i - 1].start))) {
        throw new Error("剪映字幕含無效時間或順序錯亂。");
      }
      const excluded = new Set(skip.value.trim() ? skip.value.trim().split(/[、,，\s]+/).map(Number) : []);
      if ([...excluded].some(i => !Number.isInteger(i) || i < 1 || i > lyrics.length)) {
        throw new Error("略過序號請填 Suno 檔依出現順序的段落編號。");
      }
      results = correctLyrics(timing, lyrics.filter((_, i) => !excluded.has(i + 1)));
      const requireReview = results.filter(row => row.review).length;
      status.textContent = "已校正 " + results.length + " 段，" + requireReview + " 段需要確認。";
      for (const [i, row] of results.entries()) {
        if (row.original === row.text && !row.review) continue;
        const item = element("li");
        item.append(element("p", (i + 1) + "｜" + srtTime(row.start) + " → " + srtTime(row.end)),
                    element("p", "剪映原文：" + row.original));
        const edit = element("input");
        edit.type = "text";
        edit.value = row.text;
        edit.setAttribute("aria-label", "第 " + (i + 1) + " 段校正文字");
        edit.addEventListener("input", () => { row.text = edit.value; });
        item.append(edit);
        if (row.review) {
          const label = element("label");
          const confirmed = element("input");
          confirmed.type = "checkbox";
          confirmed.addEventListener("change", () => { row.confirmed = confirmed.checked; });
          label.append(confirmed, " 已確認文字和分句（留空時略過此段）");
          item.append(label);
        }
        list.append(item);
      }
      save.disabled = false;
    } catch (error) {
      if (attempt === revision) status.textContent = error.message;
    } finally {
      if (attempt === revision) run.disabled = false;
    }
  });

  save.addEventListener("click", () => {
    if (results.some(row => row.review && !row.confirmed)) {
      status.textContent = "請先勾選需確認的段落。";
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
    link.download = timingFile.files[0].name.replace(/\.srt$/i, "") + "_Suno校正版.srt";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    status.textContent = "已輸出 " + nonEmpty.length + " 段 SRT。";
  });
})();
